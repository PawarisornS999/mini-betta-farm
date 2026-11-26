import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

function compiled(path) {
  return ts.transpileModule(readFileSync(join(process.cwd(), path), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
}

const ownership = await import(`data:text/javascript,${encodeURIComponent(compiled("src/lib/admin/product-ownership.ts"))}`);
const fixture = {
  session: null,
  owners: new Map(),
  calls: [],
  rpcForbidden: false,
};
globalThis.__productOwnerTest = { fixture, ownership };

const mocks = {
  "next/server": `export const NextResponse = { json: (payload, options = {}) => ({ status: options.status ?? 200, payload }) };`,
  "@/lib/admin/auth": `export const getAdminSession = async () => globalThis.__productOwnerTest.fixture.session;
    export const hasPermission = (session, key) => !!session && (session.isOwner || session.permissions.includes(key));`,
  "@/lib/admin/products": `export const getAdminProducts = async () => [];
    export const logAdminActivity = async () => {};
    export const mapAdminProduct = (row) => row;
    export const canWriteProduct = async (id, actor) => {
      const { fixture, ownership } = globalThis.__productOwnerTest;
      const owner = fixture.owners.get(id);
      return owner === undefined ? "missing" : ownership.canManageProduct(actor, owner) ? "allowed" : "forbidden";
    };`,
  "@/lib/admin/product-ownership": `export const productWriteFilter = globalThis.__productOwnerTest.ownership.productWriteFilter;`,
  "@/lib/supabase/mappers": `export const mapProduct = (row) => row;
    export const mapCategory = (row) => row;`,
  "@/lib/supabase/rest": `export const supabaseRest = async (path, options = {}) => {
    const fixture = globalThis.__productOwnerTest.fixture;
    fixture.calls.push({ path, options });
    if (path.startsWith("categories?") && path.includes("select=slug")) return [{ slug: "old-category" }];
    if (path.startsWith("categories?") && options.method === "PATCH") return [{ id: "p1", ...JSON.parse(options.body) }];
    if (path === "rpc/admin_adjust_inventory" && fixture.rpcForbidden) throw new Error("Product access forbidden");
    if (options.method === "POST" && path.startsWith("products?")) return [JSON.parse(options.body)];
    if ((options.method === "PATCH" || options.method === "DELETE") && path.startsWith("products?")) return [{ id: "p1" }];
    return [];
  };`,
  "@/lib/inventory": `export const inventoryDelta = (operation, quantity) => operation === "increase" ? quantity : -quantity;`,
};

async function loadRoute(path) {
  let source = compiled(path);
  for (const [specifier, code] of Object.entries(mocks)) {
    const url = `data:text/javascript,${encodeURIComponent(code)}`;
    source = source.replaceAll(`"${specifier}"`, JSON.stringify(url));
  }
  return import(`data:text/javascript,${encodeURIComponent(source)}`);
}

const products = await loadRoute("src/app/api/admin/products/route.ts");
const product = await loadRoute("src/app/api/admin/products/[id]/route.ts");
const inventory = await loadRoute("src/app/api/admin/inventory/route.ts");
const category = await loadRoute("src/app/api/admin/categories/[id]/route.ts");

const alice = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", isOwner: false, permissions: ["products.view", "products.create", "products.edit", "products.delete", "inventory.adjust", "categories.manage"] };
const bob = { ...alice, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
const owner = { ...alice, id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", isOwner: true };
const params = { params: Promise.resolve({ id: "p1" }) };
const request = (method, body = {}) => new Request("http://localhost/test", { method, body: method === "DELETE" ? undefined : JSON.stringify(body) });

test("owner and creator access decisions include unassigned legacy products", () => {
  assert.equal(ownership.canManageProduct(alice, alice.id), true);
  assert.equal(ownership.canManageProduct(alice, bob.id), false);
  assert.equal(ownership.canManageProduct(alice, null), false);
  assert.equal(ownership.canManageProduct(owner, bob.id), true);
  assert.equal(ownership.canManageProduct(owner, null), true);
  assert.match(ownership.productWriteFilter("p1", alice), /created_by_admin_id=eq/);
  assert.doesNotMatch(ownership.productWriteFilter("p1", owner), /created_by_admin_id/);
});

test("create stamps the authenticated admin even when the client supplies a different owner", async () => {
  fixture.session = alice;
  fixture.calls = [];
  const response = await products.POST(request("POST", { name: "Fish", sku: "F1", price: 100, stockQty: 1, created_by_admin_id: bob.id }));
  assert.equal(response.status, 201);
  assert.equal(JSON.parse(fixture.calls.find((call) => call.options.method === "POST").options.body).created_by_admin_id, alice.id);
});

test("edit and delete require both Role permission and product ownership", async () => {
  fixture.owners.set("p1", alice.id);
  fixture.session = bob;
  fixture.calls = [];
  assert.equal((await product.PATCH(request("PATCH", { price: 100 }), params)).status, 403);
  assert.equal((await product.DELETE(request("DELETE"), params)).status, 403);
  assert.equal(fixture.calls.length, 0);

  fixture.session = { ...alice, permissions: ["products.view"] };
  assert.equal((await product.PATCH(request("PATCH", { price: 100 }), params)).status, 403);
  assert.equal((await product.DELETE(request("DELETE"), params)).status, 403);

  fixture.session = alice;
  assert.equal((await product.PATCH(request("PATCH", { price: 100 }), params)).status, 200);
  assert.equal((await product.DELETE(request("DELETE"), params)).status, 200);
  assert.ok(fixture.calls.filter((call) => call.options.method === "PATCH" || call.options.method === "DELETE").every((call) => call.path.includes(`created_by_admin_id=eq.${alice.id}`)));

  fixture.owners.set("p1", null);
  assert.equal((await product.DELETE(request("DELETE"), params)).status, 403);
  fixture.session = owner;
  assert.equal((await product.DELETE(request("DELETE"), params)).status, 200);
});

test("stock adjustment sends actor ID and reports database ownership refusal", async () => {
  fixture.session = alice;
  fixture.calls = [];
  fixture.rpcForbidden = false;
  assert.equal((await inventory.POST(request("POST", { productId: "p1", operation: "increase", quantity: 1 }))).status, 200);
  assert.equal(JSON.parse(fixture.calls.at(-1).options.body).p_admin_id, alice.id);
  fixture.rpcForbidden = true;
  assert.equal((await inventory.POST(request("POST", { productId: "p1", operation: "increase", quantity: 1 }))).status, 403);
  fixture.rpcForbidden = false;
  fixture.session = { ...alice, permissions: ["products.view"] };
  fixture.calls = [];
  assert.equal((await inventory.POST(request("POST", { productId: "p1", operation: "increase", quantity: 1 }))).status, 403);
  assert.equal(fixture.calls.length, 0);
});

test("only Owner may rename an existing category slug", async () => {
  fixture.session = alice;
  fixture.calls = [];
  assert.equal((await category.PATCH(request("PATCH", { name: "Fish", slug: "new-category" }), params)).status, 403);
  assert.equal(fixture.calls.filter((call) => call.options.method === "PATCH").length, 0);
  assert.equal((await category.PATCH(request("PATCH", { name: "Renamed display", slug: "old-category" }), params)).status, 200);
  fixture.session = owner;
  assert.equal((await category.PATCH(request("PATCH", { name: "Fish", slug: "new-category" }), params)).status, 200);
});
