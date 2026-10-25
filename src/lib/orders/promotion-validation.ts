export function validatePromotion(input: unknown) {
  if (!input || typeof input !== "object") return "ข้อมูลโปรโมชันไม่ถูกต้อง";
  const value = input as Record<string, unknown>;
  const code = String(value.code ?? "").trim().toUpperCase();
  const title = String(value.title ?? "").trim();
  const type = value.discountType;
  const amount = Number(value.discountValue);
  const max = value.maxDiscount == null || value.maxDiscount === "" ? null : Number(value.maxDiscount);
  const min = Number(value.minSubtotal ?? 0);
  const total = value.totalLimit == null || value.totalLimit === "" ? null : Number(value.totalLimit);
  const per = Number(value.perCustomerLimit ?? 1);
  const start = new Date(String(value.startsAt ?? ""));
  const end = new Date(String(value.endsAt ?? ""));
  if (!/^[A-Z0-9_-]{3,32}$/.test(code) || code === "BETTA50") return "โค้ดต้องเป็นอักษรอังกฤษ ตัวเลข _ หรือ - ยาว 3–32 ตัว และห้ามใช้ BETTA50";
  if (!title || title.length > 100) return "ชื่อโปรโมชันต้องยาว 1–100 ตัวอักษร";
  if (type !== "percent" && type !== "fixed") return "ประเภทส่วนลดไม่ถูกต้อง";
  if (!Number.isFinite(amount) || amount <= 0 || (type === "percent" && amount > 100)) return "มูลค่าส่วนลดไม่ถูกต้อง";
  if (max !== null && (!Number.isFinite(max) || max <= 0)) return "เพดานส่วนลดไม่ถูกต้อง";
  if (!Number.isFinite(min) || min < 0) return "ยอดขั้นต่ำไม่ถูกต้อง";
  if (total !== null && (!Number.isInteger(total) || total <= 0)) return "โควตารวมไม่ถูกต้อง";
  if (!Number.isInteger(per) || per <= 0) return "โควตาต่อคนไม่ถูกต้อง";
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) return "ช่วงเวลาโปรโมชันไม่ถูกต้อง";
  return null;
}

export function promotionDbBody(input: Record<string, unknown>) {
  return {
    code: String(input.code).trim().toUpperCase(), title: String(input.title).trim(),
    discount_type: input.discountType, discount_value: Number(input.discountValue),
    max_discount: input.maxDiscount == null || input.maxDiscount === "" ? null : Number(input.maxDiscount),
    min_subtotal: Number(input.minSubtotal ?? 0), starts_at: new Date(String(input.startsAt)).toISOString(),
    ends_at: new Date(String(input.endsAt)).toISOString(),
    total_limit: input.totalLimit == null || input.totalLimit === "" ? null : Number(input.totalLimit),
    per_customer_limit: Number(input.perCustomerLimit ?? 1), is_active: input.isActive !== false,
  };
}
