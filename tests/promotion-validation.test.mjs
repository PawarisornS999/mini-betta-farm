import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const source = readFileSync(join(process.cwd(), "src/lib/orders/promotion-validation.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { validatePromotion, promotionDbBody } = await import(`data:text/javascript,${encodeURIComponent(compiled)}`);

const valid = {
  code: "SALE25", title: "October sale", discountType: "percent", discountValue: 25,
  maxDiscount: 200, minSubtotal: 300, startsAt: "2026-10-25T00:00:00+07:00",
  endsAt: "2026-10-31T23:59:00+07:00", totalLimit: 100,
  perCustomerLimit: 1, isActive: true,
};

test("promotion form accepts scheduled percent and fixed discounts", () => {
  assert.equal(validatePromotion(valid), null);
  assert.equal(validatePromotion({ ...valid, discountType: "fixed", discountValue: 150, maxDiscount: null }), null);
  const stored = promotionDbBody({ ...valid, code: " sale25 " });
  assert.equal(stored.code, "SALE25");
  assert.equal(stored.starts_at, "2026-10-24T17:00:00.000Z");
  assert.equal(stored.min_subtotal, 300);
});

test("promotion form rejects reserved codes, invalid limits and reversed dates", () => {
  for (const change of [
    { code: "BETTA50" }, { code: "BAD CODE" }, { discountValue: 101 },
    { minSubtotal: -1 }, { totalLimit: 0 }, { perCustomerLimit: 0 },
    { endsAt: valid.startsAt },
  ]) assert.notEqual(validatePromotion({ ...valid, ...change }), null);
});
