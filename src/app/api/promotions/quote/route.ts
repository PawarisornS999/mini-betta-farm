import { NextResponse } from "next/server";
import { getLineSession } from "@/lib/line/login";
import { supabaseRest } from "@/lib/supabase/rest";
import { promotionErrorMessage } from "@/lib/orders/promotion-errors";

type Quote = {
  subtotal: number;
  shippingFee: number;
  codes: Array<{
    code: string; title: string; discountType: "percent" | "fixed";
    discountValue: number; maxDiscount: number | null; minSubtotal: number;
    startsAt: string; endsAt: string; eligible: boolean; discount: number;
  }>;
  selected: Quote["codes"][number] | null;
};

export async function POST(request: Request) {
  const session = await getLineSession();
  if (!session) return NextResponse.json({ success: false, message: "กรุณาเข้าสู่ระบบ LINE" }, { status: 401 });
  try {
    const body = await request.json() as { items?: Array<{ productId: string; quantity: number }>; code?: string };
    if (!Array.isArray(body.items) || !body.items.length || body.items.length > 100 ||
        body.items.some((item) => !item.productId || !Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 10000)) {
      return NextResponse.json({ success: false, message: "สินค้าในตะกร้าไม่ถูกต้อง" }, { status: 400 });
    }
    const code = body.code?.trim().toUpperCase() || null;
    if (code && !/^[A-Z0-9_-]{3,32}$/.test(code)) {
      return NextResponse.json({ success: false, message: "รหัสส่วนลดไม่ถูกต้อง" }, { status: 400 });
    }
    const data = await supabaseRest<Quote>("rpc/quote_promotions", {
      method: "POST", serviceRole: true, cache: "no-store",
      body: JSON.stringify({ p_items: body.items, p_line_user_id: session.userId, p_code: code }),
    });
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const promotionError = promotionErrorMessage(error);
    return NextResponse.json({ success: false, message: promotionError?.message ?? "ตรวจสอบโค้ดส่วนลดไม่สำเร็จ กรุณาลองใหม่", code: promotionError?.code ?? "PROMOTION_CHECK_FAILED" }, { status: 400 });
  }
}
