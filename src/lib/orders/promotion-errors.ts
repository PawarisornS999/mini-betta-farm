/** Convert PostgREST's JSON error (or a plain PostgreSQL message) into checkout copy. */
export function promotionErrorMessage(error: unknown): { message: string; code: string } | null {
  let message = error instanceof Error ? error.message : String(error ?? "");
  try {
    const parsed = JSON.parse(message) as { message?: unknown };
    if (typeof parsed.message === "string") message = parsed.message;
  } catch { /* PostgreSQL messages may already be plain text. */ }

  if (/^Promotion code is unavailable$/i.test(message)) {
    return { code: "PROMOTION_UNAVAILABLE", message: "ไม่พบโค้ดส่วนลดนี้ หรือไม่สามารถใช้งานได้" };
  }
  if (/^Minimum order amount not met$/i.test(message)) {
    return { code: "PROMOTION_MINIMUM", message: "ยอดสินค้ายังไม่ถึงขั้นต่ำสำหรับโค้ดส่วนลดนี้" };
  }
  if (/^Promotion code limit reached$/i.test(message)) {
    return { code: "PROMOTION_LIMIT", message: "โค้ดส่วนลดนี้ถูกใช้ครบจำนวนแล้ว" };
  }
  if (/^Promotion code customer limit reached$/i.test(message)) {
    return { code: "PROMOTION_CUSTOMER_LIMIT", message: "คุณใช้โค้ดส่วนลดนี้ครบจำนวนสิทธิ์แล้ว" };
  }
  if (/^Choose one discount$/i.test(message)) {
    return { code: "PROMOTION_CONFLICT", message: "เลือกใช้คูปองต้อนรับหรือโค้ดโปรโมชันอย่างใดอย่างหนึ่ง" };
  }
  return null;
}
