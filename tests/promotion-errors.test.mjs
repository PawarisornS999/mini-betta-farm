import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const source = readFileSync(join(process.cwd(), "src/lib/orders/promotion-errors.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { promotionErrorMessage } = await import(`data:text/javascript,${encodeURIComponent(compiled)}`);

test("unknown promotion returned by PostgREST becomes customer text", () => {
  const error = new Error(JSON.stringify({ code: "P0001", message: "Promotion code is unavailable", details: null }));
  assert.deepEqual(promotionErrorMessage(error), {
    code: "PROMOTION_UNAVAILABLE",
    message: "ไม่พบโค้ดส่วนลดนี้ หรือไม่สามารถใช้งานได้",
  });
});

test("promotion limits and minimum have distinct messages", () => {
  assert.match(promotionErrorMessage(new Error("Minimum order amount not met")).message, /ยอดสินค้า/);
  assert.match(promotionErrorMessage(new Error("Promotion code limit reached")).message, /ครบจำนวน/);
  assert.match(promotionErrorMessage(new Error("Promotion code customer limit reached")).message, /คุณใช้/);
  assert.equal(promotionErrorMessage(new Error("Product unavailable")), null);
});
