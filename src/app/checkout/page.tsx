"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import Header from "@/sections/Header";
import Footer from "@/sections/Footer";
import { useCartStore } from "@/store/cart";
import { formatPrice } from "@/lib/utils";
import { useLangStore } from "@/store/lang";
import { getT } from "@/lib/i18n";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faLine } from "@fortawesome/free-brands-svg-icons";
import { apiClient } from "@/lib/api-client/browser";
import { orderTotal, SHIPPING_FEE } from "@/lib/orders/workflow";
import BaseDropdown from "@/components/BaseDropdown";
import { searchAddressByProvince } from "thai-address-database";
import type { CheckoutPayload, CustomerProfile } from "@/types";
import { faBoxOpen, faArrowLeft, faCartShopping, faSpinner } from "@fortawesome/free-solid-svg-icons";
import { effectiveProductPrice } from "@/lib/utils/product";
import { welcomeCouponDiscount } from "@/lib/orders/welcome-coupon";
import { getLineOrderUrl } from "@/lib/utils/line";

const thaiAddresses = searchAddressByProvince(".", 10000);

type LineState =
  | { status: "loading" }
  | { status: "required" }
  | { status: "connected"; displayName: string };

type WelcomeCoupon = {
  code: string;
  discountPercent: number;
  maxDiscount: number;
  available: boolean;
};
type PromotionChoice = {
  code: string; title: string; discountType: "percent" | "fixed";
  discountValue: number; maxDiscount: number | null; minSubtotal: number;
  startsAt: string; endsAt: string; eligible: boolean; discount: number;
};
type PromotionQuote = { subtotal: number; shippingFee: number; codes: PromotionChoice[]; selected: PromotionChoice | null };

function uniqueValues(values: string[]) {
  return Array.from(new Set(values)).sort((first, second) =>
    first.localeCompare(second, "th"),
  );
}

export default function CheckoutPage() {
  const items = useCartStore((s) => s.items);
  const totalPrice = useCartStore((s) => s.totalPrice);
  const clearCart = useCartStore((s) => s.clearCart);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [subdistrict, setSubdistrict] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [addressDetails, setAddressDetails] = useState("");
  const [rememberProfile, setRememberProfile] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitErrorCode, setSubmitErrorCode] = useState<string | null>(null);
  const [lineState, setLineState] = useState<LineState>({ status: "loading" });
  const [welcomeCoupon, setWelcomeCoupon] = useState<WelcomeCoupon | null>(null);
  const [promotionQuote, setPromotionQuote] = useState<PromotionQuote | null>(null);
  const [quotedCartKey, setQuotedCartKey] = useState("");
  const [selectedPromotion, setSelectedPromotion] = useState<string | null>(null);
  const [useWelcome, setUseWelcome] = useState(true);
  const [enteredCode, setEnteredCode] = useState("");
  const [promotionError, setPromotionError] = useState("");
  const [loadingPromotions, setLoadingPromotions] = useState(false);
  const lang = useLangStore((s) => s.lang);
  const t = getT(lang).checkout;
  const provinces = useMemo(
    () => uniqueValues(thaiAddresses.map((item) => item.province)),
    [],
  );
  const districts = useMemo(
    () =>
      uniqueValues(
        thaiAddresses
          .filter((item) => item.province === province)
          .map((item) => item.amphoe),
      ),
    [province],
  );
  const subdistricts = useMemo(
    () =>
      uniqueValues(
        thaiAddresses
          .filter(
            (item) => item.province === province && item.amphoe === district,
          )
          .map((item) => item.district),
      ),
    [province, district],
  );
  const address = [
    addressDetails.trim(),
    subdistrict.trim(),
    district.trim(),
    province.trim(),
    postalCode.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const quoteItems = useMemo(() => items.map((item) => ({ productId: item.product.id, quantity: item.quantity })), [items]);
  const quoteKey = JSON.stringify(quoteItems);
  const activeQuote = quotedCartKey === quoteKey ? promotionQuote : null;

  useEffect(() => {
    if (lineState.status !== "connected" || !quoteItems.length) return;
    const controller = new AbortController();
    fetch("/api/promotions/quote", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: quoteItems }), signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "โหลดโค้ดส่วนลดไม่สำเร็จ");
        setPromotionQuote(result.data);
        setQuotedCartKey(quoteKey);
        setSelectedPromotion((current) => current && result.data.codes.some((code: PromotionChoice) => code.code === current && code.eligible) ? current : null);
        setPromotionError("");
      })
      .catch((error) => { if (!controller.signal.aborted) { setPromotionQuote(null); setQuotedCartKey(""); setSelectedPromotion(null); setPromotionError(error instanceof Error ? error.message : "โหลดโค้ดส่วนลดไม่สำเร็จ"); } })
      .finally(() => { if (!controller.signal.aborted) setLoadingPromotions(false); });
    return () => controller.abort();
  // quoteKey represents the cart's product IDs and quantities.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineState.status, quoteKey]);

  async function applyEnteredCode() {
    const code = enteredCode.trim().toUpperCase();
    if (!code) return;
    setPromotionError(""); setLoadingPromotions(true);
    try {
      const response = await fetch("/api/promotions/quote", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: quoteItems, code }), cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "ใช้โค้ดไม่ได้");
      setPromotionQuote(result.data);
      setQuotedCartKey(quoteKey);
      if (!result.data.selected?.eligible) {
        throw new Error(result.data.subtotal < result.data.selected.minSubtotal
          ? `ยอดสินค้าต้องถึง ${formatPrice(result.data.selected.minSubtotal)} จึงใช้โค้ดนี้ได้`
          : "คุณใช้โค้ดส่วนลดนี้ครบจำนวนสิทธิ์แล้ว");
      }
      setSelectedPromotion(code); setUseWelcome(false); setEnteredCode("");
    } catch (error) { setPromotionError(error instanceof Error ? error.message : "ใช้โค้ดไม่ได้"); }
    finally { setLoadingPromotions(false); }
  }

  const completeCheckout = useCallback(async (payload: CheckoutPayload) => {
    setSubmitting(true);
    setSubmitError(null);
    setSubmitErrorCode(null);

    try {
      const response = await apiClient.orders.checkout(payload);

      const order = response.data;

      if (!order.id) throw new Error("ไม่พบรหัสออเดอร์ กรุณาติดต่อร้าน");
      clearCart();
      window.location.assign(`/orders/${order.id}`);
    } catch (error) {
      const message =
        typeof error === "object" && error && "message" in error
          ? String(error.message)
          : "ไม่สามารถสร้างคำสั่งซื้อได้ กรุณาลองใหม่";
      if (
        typeof error === "object" &&
        error &&
        "code" in error &&
        (error.code === "LINE_LOGIN_REQUIRED" || error.code === "LINE_FRIEND_REQUIRED")
      ) {
        setLineState({ status: "required" });
      }
      if (typeof error === "object" && error && "code" in error) {
        setSubmitErrorCode(String(error.code));
      }
      setSubmitError(message);
    } finally {
      setSubmitting(false);
    }
  }, [clearCart]);

  useEffect(() => {
    let active = true;
    fetch("/api/line/session", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as {
          data: { authenticated: boolean; displayName?: string };
        };
        if (!active) return;
        const params = new URLSearchParams(window.location.search);
        const lineResult = params.get("line");
        if (lineResult === "friend-required") {
          setSubmitError("กรุณาเพิ่ม LINE Official Account เป็นเพื่อน แล้วกดเข้าสู่ระบบ LINE อีกครั้ง");
        } else if (lineResult === "access-denied") {
          setSubmitError("คุณยกเลิกการเข้าสู่ระบบ LINE กรุณาเข้าสู่ระบบอีกครั้งเพื่อยืนยันออเดอร์");
        } else if (lineResult === "invalid-state" || lineResult === "login-failed") {
          setSubmitError("เข้าสู่ระบบ LINE ไม่สำเร็จหรือหมดเวลา กรุณาลองใหม่");
        } else if (lineResult === "config-error") {
          setSubmitError("ระบบ LINE Login ยังตั้งค่าไม่สมบูรณ์ กรุณาติดต่อร้าน");
        }
        if (!result.data.authenticated) {
          setLineState({ status: "required" });
          return;
        }
        try {
          const couponResponse = await fetch("/api/customer/welcome-coupon", {
            cache: "no-store",
          });
          if (couponResponse.ok) {
            const couponResult = await couponResponse.json() as {
              data: WelcomeCoupon | null;
            };
            if (active) setWelcomeCoupon(couponResult.data);
          }
        } catch (couponError) {
          console.error("Welcome coupon preload failed", couponError);
        }

        if (active) {
          setLineState({
            status: "connected",
            displayName: result.data.displayName || "LINE user",
          });
        }

        try {
          const profileResponse = await fetch("/api/customer/profile", { cache: "no-store" });
          if (profileResponse.ok) {
            const profileResult = await profileResponse.json() as { data: CustomerProfile };
            const profile = profileResult.data;
            setName((current) => current || profile.customerName);
            setPhone((current) => current || profile.customerPhone);
            setAddressDetails((current) => current || profile.addressDetails);
            setProvince((current) => current || profile.province);
            setDistrict((current) => current || profile.district);
            setSubdistrict((current) => current || profile.subdistrict);
            setPostalCode((current) => current || profile.postalCode);
          }
        } catch (profileError) {
          console.error("Customer profile preload failed", profileError);
        }

      })
      .catch((error) => {
        if (!active) return;
        setLineState({ status: "required" });
        setSubmitError(error instanceof Error ? error.message : "ตรวจสอบ LINE Login ไม่สำเร็จ");
      });
    return () => { active = false; };
  }, [completeCheckout]);

  const handlePlaceOrder = async () => {
    if (
      !name.trim() ||
      !phone.trim() ||
      !province.trim() ||
      !district.trim() ||
      !subdistrict.trim() ||
      postalCode.trim().length !== 5 ||
      submitting ||
      (selectedPromotion !== null && !activeQuote) ||
      lineState.status === "loading"
    ) return;

    const payload: CheckoutPayload = {
      customerName: name,
      customerPhone: phone,
      customerAddress: address,
      items: items.map((item) => ({
        productId: item.product.id,
        quantity: item.quantity,
      })),
      useWelcomeCoupon: welcomeCoupon?.available === true && useWelcome && !selectedPromotion,
      promotionCode: selectedPromotion || undefined,
      rememberProfile,
      profile: {
        customerName: name,
        customerPhone: phone,
        addressDetails,
        province,
        district,
        subdistrict,
        postalCode,
      },
    };

    await completeCheckout(payload);
  };

  const subtotal = activeQuote?.subtotal ?? totalPrice();
  const shippingFee = activeQuote?.shippingFee ?? SHIPPING_FEE;
  const missedItemNames = items.map((item) => `${item.product.name} × ${item.quantity}`).join(", ");
  const welcomeDiscount = welcomeCouponDiscount(
    subtotal,
    welcomeCoupon?.available === true && useWelcome && !selectedPromotion,
  );
  const promotionDiscount = activeQuote?.codes.find((code) => code.code === selectedPromotion)?.discount ?? 0;
  const appliedDiscount = selectedPromotion ? promotionDiscount : welcomeDiscount;

  if (items.length === 0) {
    return (
      <>
        <Header />
        <main className="flex min-h-[70vh] items-center justify-center bg-slate-50 px-4 pb-16 pt-28">
          <section className="w-full max-w-md rounded-3xl bg-white px-6 py-12 text-center shadow-sm ring-1 ring-black/5 sm:px-10">
            <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-accent/10 text-accent">
              <FontAwesomeIcon icon={faCartShopping} className="h-9 w-9" />
            </div>
            <h1 className="mt-6 text-2xl font-bold text-foreground">
            {lang === "en" ? "No items to checkout" : "ไม่มีสินค้าในตะกร้า"}
            </h1>
            <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-muted">
              {lang === "en" ? "Choose your favorite betta fish and add it to your cart to continue." : "เลือกปลากัดที่ชอบแล้วเพิ่มลงตะกร้า เพื่อดำเนินการสั่งซื้อต่อ"}
            </p>
            <Link href="/shop" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-accent-dark">
              <FontAwesomeIcon icon={faArrowLeft} className="h-3.5 w-3.5" />
              {lang === "en" ? "Browse betta fish" : "เลือกดูปลากัด"}
            </Link>
          </section>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="pt-10 pb-16">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h1 className="text-3xl font-bold text-foreground mb-8">{t.title}</h1>

          <div className="grid md:grid-cols-5 gap-8">
            {/* Customer Info */}
            <div className="md:col-span-3 space-y-6">
              {lineState.status === "connected" ? <>
              <div className="bg-white rounded-2xl shadow-sm p-6">
                <h2 className="text-lg font-bold text-foreground mb-4">
                  {t.customerInfo}
                </h2>
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-foreground block mb-1.5">
                      {t.fullName} *
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-accent focus:outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-sm font-medium text-foreground block mb-1.5">
                      {t.phone} *
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="08X-XXX-XXXX"
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-accent focus:outline-none text-sm"
                    />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground mb-3">
                      {t.address} *
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-sm text-muted block mb-1.5">
                          {t.province} *
                        </label>
                        <BaseDropdown
                          value={province}
                          onChange={(e) => {
                            setProvince(e);
                            setDistrict("");
                            setSubdistrict("");
                            setPostalCode("");
                          }}
                          placeholder={t.province}
                          options={provinces.map((option) => ({
                            value: option,
                            label: option,
                          }))}
                        />
                      </div>
                      <div>
                        <label className="text-sm text-muted block mb-1.5">
                          {t.district} *
                        </label>
                        <BaseDropdown
                          value={district}
                          disabled={!province}
                          onChange={(e) => {
                            setDistrict(e);
                            setSubdistrict("");
                            setPostalCode("");
                          }}
                          placeholder={t.district}
                          options={districts.map((option) => ({
                            value: option,
                            label: option,
                          }))}
                        />
                      </div>
                      <div>
                        <label className="text-sm text-muted block mb-1.5">
                          {t.subdistrict} *
                        </label>
                        <BaseDropdown
                          value={subdistrict}
                          disabled={!district}
                          onChange={(e) => {
                            const selectedSubdistrict = e;
                            setSubdistrict(selectedSubdistrict);
                            setPostalCode(
                              thaiAddresses.find(
                                (item) =>
                                  item.province === province &&
                                  item.amphoe === district &&
                                  item.district === selectedSubdistrict,
                              )?.zipcode ?? "",
                            );
                          }}
                          placeholder={t.subdistrict}
                          options={subdistricts.map((option) => ({
                            value: option,
                            label: option,
                          }))}
                        />
                      </div>
                      <div>
                        <label className="text-sm text-muted block mb-1.5">
                          {t.postalCode} *
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={5}
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, ""))}
                          placeholder="10110"
                          className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-accent focus:outline-none text-sm"
                        />
                      </div>
                    </div>
                    <label className="text-sm text-muted block mt-4 mb-1.5">
                      {t.addressDetails}
                    </label>
                    <textarea
                      value={addressDetails}
                      onChange={(e) => setAddressDetails(e.target.value)}
                      placeholder={t.addressDetailsPlaceholder}
                      rows={2}
                      className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-accent focus:outline-none text-sm resize-none"
                    />
                    {lineState.status === "connected" && (
                      <label className="mt-4 flex cursor-pointer items-center gap-3 rounded-xl bg-green-50 p-3 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={rememberProfile}
                          onChange={(event) => setRememberProfile(event.target.checked)}
                          className="h-5 w-5 accent-green-600"
                        />
                        <span>{lang === "en" ? "Remember my contact and shipping address" : "จดจำชื่อ เบอร์โทร และที่อยู่สำหรับครั้งถัดไป"}</span>
                      </label>
                    )}
                  </div>
                </div>
              </div>

              <div className="bg-blue-100 rounded-2xl p-5">
                <h3 className="flex items-center font-bold text-foreground mb-2">
                  <FontAwesomeIcon icon={faBoxOpen} className="mr-2" />
                  {t.liveArrivalGuarantee}
                </h3>
                <p className="text-sm text-muted whitespace-pre-line">
                  {t.descriptionLiveArrivalGuarantee}
                </p>
              </div>
              </> : null}

              <div className={`${lineState.status === "connected" ?'hidden':''} rounded-2xl border border-green-200 bg-white p-5 shadow-sm`}>
                <div className="flex items-start gap-3">
                  <FontAwesomeIcon icon={faLine} className="mt-0.5 h-6 w-6 text-green-600" />
                  <div>
                    <h3 className="font-bold text-foreground">กรุณาเข้าสู่ระบบ LINE ก่อนสั่งซื้อ</h3>
                    {lineState.status === "loading" && <p className="mt-1 text-sm text-muted">กำลังตรวจสอบการเชื่อมต่อ LINE...</p>}
                    {lineState.status === "required" && <>
                      <p className="mt-1 text-sm text-muted">เข้าสู่ระบบ LINE และเพิ่มร้านเป็นเพื่อนก่อนสร้างออเดอร์</p>
                      <button
                        type="button"
                        onClick={() => window.location.assign("/api/line/login?returnTo=/checkout")}
                        className="mt-3 inline-flex items-center gap-2 rounded-xl bg-green-500 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-green-600"
                      >
                        <FontAwesomeIcon icon={faLine} className="h-5 w-5" />
                        Login with LINE
                      </button>
                    </>}
                  </div>
                </div>
              </div>
            </div>

            {/* Order Summary */}
            <div className="md:col-span-2">
              <div className="bg-white rounded-2xl shadow-sm p-6 sticky top-24">
                <h2 className="text-lg font-bold text-foreground mb-4">
                  {t.orderSummary}
                </h2>
                <div className="space-y-3 mb-4">
                  {items.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex items-center gap-3"
                    >
                      <div className="relative w-12 h-12 rounded-lg overflow-hidden flex-shrink-0">
                        <Image
                          src={item.product.images[0]}
                          alt={item.product.name}
                          fill
                          className="object-cover"
                          sizes="48px"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {item.product.name}
                        </p>
                        <p className="text-xs text-muted">x{item.quantity}</p>
                      </div>
                      <span className="text-sm font-semibold">
                        {formatPrice(effectiveProductPrice(item.product) * item.quantity)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mb-4 rounded-xl border border-gray-200 p-4">
                  <h3 className="font-semibold">{lang === "en" ? "Discount code" : "โค้ดส่วนลด"}</h3>
                  {welcomeCoupon?.available && <label className="mt-3 flex cursor-pointer gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">
                    <input type="radio" name="discount" checked={useWelcome && !selectedPromotion} onChange={() => { setUseWelcome(true); setSelectedPromotion(null); }} />
                    <span><strong>{welcomeCoupon.code}</strong> · {lang === "en" ? "Welcome discount 50%, up to ฿200" : "คูปองต้อนรับ ลด 50% สูงสุด ฿200"}</span>
                  </label>}
                  {loadingPromotions && <p className="mt-2 text-xs text-gray-500">กำลังตรวจสอบโค้ด...</p>}
                  {activeQuote?.codes.map((code) => <label key={code.code} className={`mt-2 flex gap-2 rounded-lg border p-3 text-sm ${code.eligible ? "cursor-pointer border-gray-200" : "border-gray-100 bg-gray-50 text-gray-500"}`}>
                    <input type="radio" name="discount" disabled={!code.eligible || loadingPromotions} checked={selectedPromotion === code.code} onChange={() => { setSelectedPromotion(code.code); setUseWelcome(false); setPromotionError(""); }} />
                    <span><strong>{code.code}</strong> · {code.title}<br />
                      <span className="text-xs">ลด {code.discountType === "percent" ? `${code.discountValue}%` : formatPrice(code.discountValue)}{code.maxDiscount ? ` สูงสุด ${formatPrice(code.maxDiscount)}` : ""} · ขั้นต่ำ {formatPrice(code.minSubtotal)}{code.eligible ? ` · ลดได้ ${formatPrice(code.discount)}` : activeQuote.subtotal < code.minSubtotal ? " · ยอดยังไม่ถึงขั้นต่ำ" : " · ใช้ครบสิทธิ์แล้ว"}</span>
                    </span>
                  </label>)}
                  {!loadingPromotions && activeQuote?.codes.length === 0 && <p className="mt-2 text-xs text-gray-500">ยังไม่มีโค้ดโปรโมชันที่ใช้ได้ในขณะนี้</p>}
                  <div className="mt-3 flex gap-2"><input aria-label="กรอกโค้ดส่วนลด" placeholder="กรอกโค้ดส่วนลด" value={enteredCode} onChange={(event) => setEnteredCode(event.target.value.toUpperCase())} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void applyEnteredCode(); } }} className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm uppercase" /><button type="button" disabled={!enteredCode.trim() || loadingPromotions || lineState.status !== "connected"} onClick={() => void applyEnteredCode()} className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">ใช้โค้ด</button></div>
                  {selectedPromotion && <button type="button" className="mt-2 text-xs text-red-600 underline" onClick={() => { setSelectedPromotion(null); setUseWelcome(false); }}>นำโค้ดออก</button>}
                  {promotionError && <p role="alert" className="mt-2 text-xs text-red-600">{promotionError}</p>}
                </div>
                <hr className="my-4" />
                {appliedDiscount > 0 && (
                  <div className="mb-2 flex justify-between text-sm text-emerald-700">
                    <span>{selectedPromotion ? `ส่วนลด ${selectedPromotion}` : (lang === "en" ? "Welcome discount" : "ส่วนลดคูปองต้อนรับ")}</span>
                    <span>−{formatPrice(appliedDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between mb-6">
                  <span className="font-bold text-foreground">{t.total}</span>
                  <span className="text-xl font-bold text-accent">{formatPrice(orderTotal(subtotal, shippingFee, appliedDiscount))}</span>
                </div>
                <p className="text-xs text-muted text-right -mt-4 mb-5">รวมค่าส่ง {formatPrice(shippingFee)} แล้ว</p>

                <button
                  onClick={() => {
                    if (lineState.status !== "connected") {
                      window.location.assign("/api/line/login?returnTo=/checkout");
                      return;
                    }
                    void handlePlaceOrder();
                  }}
                  disabled={
                    lineState.status === "loading" ||
                    (lineState.status === "connected" && (!name.trim() ||
                    !phone.trim() ||
                    !province.trim() ||
                    !district.trim() ||
                    !subdistrict.trim() ||
                    postalCode.trim().length !== 5)) ||
                    submitting || loadingPromotions || (selectedPromotion !== null && !activeQuote)
                  }
                  className="w-full bg-green-500 text-white py-4 rounded-2xl font-semibold hover:bg-green-600 transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <FontAwesomeIcon icon={faLine} className="w-5 h-5" />
                  {/*
                    <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314" />
                  */}
                  {lineState.status !== "connected"
                    ? "เข้าสู่ระบบด้วย LINE"
                    : submitting
                    ? "กำลังสร้างคำสั่งซื้อ..."
                    : "ยืนยันคำสั่งซื้อ"}
                </button>
                {submitError && (
                  <p className="text-sm text-red-600 text-center mt-3">
                    {submitError}
                  </p>
                )}
                {submitErrorCode === "PRODUCT_UNAVAILABLE" && (
                  <div role="alert" className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    <p className="font-bold">{lang === "en" ? "This fish has already been reserved" : "ปลาตัวนี้มีลูกค้าจองไปแล้ว"}</p>
                    <p className="mt-1">{lang === "en" ? "Your order was not created. If you already transferred money, contact the shop and submit a refund request." : "ระบบไม่ได้สร้างออเดอร์นี้ หากคุณโอนเงินไปแล้ว กรุณาติดต่อร้านและแจ้งขอคืนเงิน"}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <a href={getLineOrderUrl(lang === "en" ? `I transferred money but could not order: ${missedItemNames}. Please help me with a refund.` : `สวัสดีค่ะ/ครับ ฉันโอนเงินแล้วแต่สั่งปลาไม่ทัน: ${missedItemNames} ขอให้ช่วยตรวจสอบและคืนเงิน`)} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-green-600 px-3 py-2 text-xs font-semibold text-white">{lang === "en" ? "Contact admin on LINE" : "ติดต่อแอดมินใน LINE"}</a>
                      <Link href="/refunds?new=1" className="rounded-xl border border-amber-400 px-3 py-2 text-xs font-semibold">{lang === "en" ? "Track a refund request" : "แจ้งขอคืนเงินและติดตามสถานะ"}</Link>
                    </div>
                  </div>
                )}
                
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
      {submitting && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 px-4 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex w-full max-w-sm flex-col items-center rounded-3xl bg-white px-8 py-10 text-center shadow-xl">
            <FontAwesomeIcon icon={faSpinner} className="h-10 w-10 animate-spin text-green-500" />
            <p className="mt-5 text-lg font-bold text-foreground">กำลังสร้างคำสั่งซื้อ...</p>
            <p className="mt-2 text-sm text-muted">กรุณารอสักครู่ ระบบกำลังเตรียมหน้าชำระเงิน</p>
          </div>
        </div>
      )}
    </>
  );
}
