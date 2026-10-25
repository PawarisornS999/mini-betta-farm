import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin/auth";
import { mapPromotion, promotionDbBody, validatePromotion } from "@/lib/orders/promotions";
import { supabaseRest } from "@/lib/supabase/rest";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  if (!session.isOwner) return NextResponse.json({ message: "Forbidden" }, { status: 403 });
  const { id } = await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) return NextResponse.json({ message: "Invalid ID" }, { status: 400 });
  const body = await request.json() as Record<string, unknown>;
  const error = validatePromotion(body);
  if (error) return NextResponse.json({ success: false, message: error }, { status: 400 });
  try {
    const rows = await supabaseRest<Parameters<typeof mapPromotion>[0][]>(`promotion_codes?id=eq.${encodeURIComponent(id)}&select=*`, {
      method: "PATCH", serviceRole: true, headers: { Prefer: "return=representation" },
      body: JSON.stringify({ ...promotionDbBody(body), updated_at: new Date().toISOString() }),
    });
    if (!rows[0]) return NextResponse.json({ success: false, message: "ไม่พบโปรโมชัน" }, { status: 404 });
    return NextResponse.json({ success: true, data: mapPromotion(rows[0]) });
  } catch (error) {
    const message = error instanceof Error && error.message.includes("promotion_codes_code_key") ? "โค้ดนี้มีอยู่แล้ว" : "บันทึกโปรโมชันไม่สำเร็จ";
    return NextResponse.json({ success: false, message }, { status: 400 });
  }
}
