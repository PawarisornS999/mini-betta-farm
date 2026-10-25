import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase/rest";
import type { CheckoutPayload, Order } from "@/types";
import { customerOrderFlexMessage, formatOrderNotification, orderFlexMessage, pushLineFlex, pushLineMessage } from "@/lib/line/messaging";
import { getLineFriendship, getLineSession, LINE_SESSION_COOKIE } from "@/lib/line/login";
import { saveCustomerProfile } from "@/lib/customer/profile";
import { validateCustomerProfile } from "@/lib/customer/profile-validation";
import { promotionErrorMessage } from "@/lib/orders/promotion-errors";

export async function POST(request: Request) {
  try {
    const lineSession = await getLineSession();
    if (!lineSession) {
      return NextResponse.json(
        { success: false, message: "กรุณาเข้าสู่ระบบด้วย LINE ก่อนยืนยันออเดอร์", code: "LINE_LOGIN_REQUIRED" },
        { status: 401 },
      );
    }
    if (!(await getLineFriendship(lineSession.accessToken))) {
      const response = NextResponse.json(
        { success: false, message: "กรุณาเพิ่ม LINE Official Account เป็นเพื่อนก่อนยืนยันออเดอร์", code: "LINE_FRIEND_REQUIRED" },
        { status: 403 },
      );
      response.cookies.delete(LINE_SESSION_COOKIE);
      return response;
    }

    const body = (await request.json()) as CheckoutPayload;
    if (!body.customerName?.trim() || !body.customerPhone?.trim()) {
      return NextResponse.json(
        { success: false, message: "Name and phone are required", code: "INVALID_CUSTOMER" },
        { status: 400 },
      );
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { success: false, message: "Cart is empty", code: "EMPTY_CART" },
        { status: 400 },
      );
    }
    if (body.items.some((item) => !item.productId || !Number.isInteger(item.quantity) || item.quantity <= 0)) {
      return NextResponse.json(
        { success: false, message: "Invalid order items", code: "INVALID_ITEMS" },
        { status: 400 },
      );
    }
    if (body.promotionCode && (typeof body.promotionCode !== "string" || !/^[A-Za-z0-9_-]{3,32}$/.test(body.promotionCode.trim()))) {
      return NextResponse.json({ success: false, message: "รหัสส่วนลดไม่ถูกต้อง" }, { status: 400 });
    }
    if (body.useWelcomeCoupon && body.promotionCode) {
      return NextResponse.json({ success: false, message: "เลือกส่วนลดได้เพียงหนึ่งรายการ" }, { status: 400 });
    }

    const order = await supabaseRest<Order>("rpc/place_order", {
      method: "POST",
      body: JSON.stringify({
        p_customer_name: body.customerName,
        p_customer_phone: body.customerPhone,
        p_customer_address: body.customerAddress ?? "",
        p_notes: body.notes ?? "",
        p_items: body.items,
        p_line_user_id: lineSession.userId,
        p_use_welcome_coupon: body.useWelcomeCoupon === true,
        p_promotion_code: body.promotionCode?.trim().toUpperCase() || null,
      }),
      serviceRole: true,
    });

    if (body.rememberProfile && body.profile) {
      try {
        const validationError = validateCustomerProfile(body.profile);
        if (validationError) throw new Error(validationError);
        await saveCustomerProfile(
          lineSession.userId,
          lineSession.displayName,
          lineSession.pictureUrl,
          body.profile,
        );
      } catch (profileError) {
        // An order must remain successful even if saving this optional convenience data fails.
        console.error("Customer profile save after checkout failed", profileError);
      }
    }

    if (process.env.LINE_CHANNEL_ACCESS_TOKEN && order.customerToken) {
      try {
        // Link directly to the order page. The page can use the existing LINE
        // session or offer login if the LINE in-app browser does not have it.
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || new URL(request.url).origin;
        const paymentUrl = new URL(
          `/orders/${encodeURIComponent(order.id)}`,
          siteUrl,
        ).toString();
        await pushLineFlex(lineSession.userId, customerOrderFlexMessage(order, paymentUrl));
      } catch (lineError) {
        console.error("LINE customer order notification failed", lineError);
      }
    }

    const lineRecipient = process.env.LINE_SUMMARY_TO;
    if (lineRecipient && process.env.LINE_CHANNEL_ACCESS_TOKEN) {
      try {
        const adminUrl = `${process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "http://localhost:3000"}/admin/orders`;
        await pushLineFlex(lineRecipient, orderFlexMessage(order, adminUrl));
      } catch (lineError) {
        console.error("LINE order notification failed", lineError);
        try { await pushLineMessage(lineRecipient, formatOrderNotification(order)); } catch (fallbackError) { console.error("LINE fallback failed", fallbackError); }
      }
    }

    return NextResponse.json({ success: true, data: order });
  } catch (error) {
    console.error("Checkout failed", error);
    let message = error instanceof Error ? error.message : "Checkout failed";
    try {
      const parsed = JSON.parse(message) as { message?: string };
      if (parsed.message) message = parsed.message;
    } catch { /* Keep the plain database message. */ }
    const promotionError = promotionErrorMessage(error);
    const unavailable = /Product unavailable|Insufficient stock/i.test(message);
    return NextResponse.json(
      {
        success: false,
        message: promotionError?.message ?? (unavailable ? "ปลาที่เลือกถูกจองหรือขายไปแล้ว กรุณาเลือกปลาตัวอื่น" : message),
        code: promotionError?.code ?? (unavailable ? "PRODUCT_UNAVAILABLE" : "CHECKOUT_FAILED"),
      },
      { status: unavailable ? 409 : 400 },
    );
  }
}
