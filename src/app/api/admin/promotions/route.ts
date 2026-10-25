import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin/auth";
import { listPromotions, mapPromotion, promotionDbBody, validatePromotion } from "@/lib/orders/promotions";
import { supabaseRest } from "@/lib/supabase/rest";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!session.isOwner) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  try { return NextResponse.json({ success: true, data: await listPromotions() }); }
  catch { return NextResponse.json({ success: false, message: "โหลดโปรโมชันไม่สำเร็จ" }, { status: 500 }); }
}

export async function POST(request: Request) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!session.isOwner) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const body = await request.json() as Record<string, unknown>;
  const error = validatePromotion(body);
  if (error) return NextResponse.json({ success: false, message: error }, { status: 400 });
  try {
    const rows = await supabaseRest<Parameters<typeof mapPromotion>[0][]>("promotion_codes?select=*", {
      method: "POST", serviceRole: true, headers: { Prefer: "return=representation" },
      body: JSON.stringify(promotionDbBody(body)),
    });
    return NextResponse.json({ success: true, data: mapPromotion(rows[0]) }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("promotion_codes_code_key") ? "โค้ดนี้มีอยู่แล้ว" : "บันทึกโปรโมชันไม่สำเร็จ";
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
