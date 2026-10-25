"use client";

import { useState } from "react";
import { format } from "date-fns";
import type { Promotion } from "@/lib/orders/promotions";
import { formatPrice } from "@/lib/utils";
import BaseDropdown from "@/components/BaseDropdown";
import { Badge, Button, Card, DatePicker, EmptyState, Input } from "@/lib/ui";

type Form = Omit<Promotion, "id" | "usedCount" | "startsAt" | "endsAt"> & {
  startsAt: string;
  endsAt: string;
};
const blank: Form = {
  code: "",
  title: "",
  discountType: "percent",
  discountValue: 10,
  maxDiscount: null,
  minSubtotal: 0,
  startsAt: "",
  endsAt: "",
  totalLimit: null,
  perCustomerLimit: 1,
  isActive: true,
};
function localTime(value: string) {
  return new Date(new Date(value).getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 16);
}
function selectedDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : undefined;
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Bangkok",
  }).format(new Date(value));
}
function fromPromotion(value: Promotion): Form {
  const { id: _id, usedCount: _usedCount, ...rest } = value;
  void _id;
  void _usedCount;
  return {
    ...rest,
    startsAt: localTime(value.startsAt),
    endsAt: localTime(value.endsAt),
  };
}

export default function PromotionsAdminClient({
  initialPromotions,
  canManage,
}: {
  initialPromotions: Promotion[];
  canManage: boolean;
}) {
  const [promotions, setPromotions] = useState(initialPromotions);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const setCalendarDate = (key: "startsAt" | "endsAt", date: Date | undefined) =>
    setForm((current) => ({
      ...current,
      [key]: date ? `${format(date, "yyyy-MM-dd")}T${current[key].split("T")[1] || "00:00"}` : "",
    }));
  const setClockTime = (key: "startsAt" | "endsAt", time: string) =>
    setForm((current) => ({
      ...current,
      [key]: `${current[key].split("T")[0]}T${time}`,
    }));

  async function reload() {
    const response = await fetch("/api/admin/promotions", {
      cache: "no-store",
    });
    const result = await response.json();
    if (response.ok) setPromotions(result.data);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const completeDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if (!completeDateTime.test(form.startsAt) || !completeDateTime.test(form.endsAt)) {
      setError("กรุณาเลือกวันที่และเวลาเริ่มต้นกับสิ้นสุด");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(
        editingId
          ? `/api/admin/promotions/${editingId}`
          : "/api/admin/promotions",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...form,
            startsAt: new Date(`${form.startsAt}:00+07:00`).toISOString(),
            endsAt: new Date(`${form.endsAt}:00+07:00`).toISOString(),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "บันทึกไม่สำเร็จ");
      await reload();
      setShowForm(false);
      setEditingId(null);
      setForm(blank);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }
  async function toggle(promotion: Promotion) {
    setError("");
    const response = await fetch(`/api/admin/promotions/${promotion.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...promotion, isActive: !promotion.isActive }),
    });
    if (!response.ok) {
      const result = await response.json();
      setError(result.message || "เปลี่ยนสถานะไม่สำเร็จ");
      return;
    }
    await reload();
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">โค้ดส่วนลด</h2>
          <p className="text-sm text-gray-500">
            กำหนดโปรโมชันและโควตา เวลาทั้งหมดเป็นเวลาไทย
          </p>
        </div>
        {canManage && (
          <Button
            size="sm"
            onClick={() => {
              setForm(blank);
              setEditingId(null);
              setShowForm(true);
              setError("");
            }}
          >
            สร้างโค้ด
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">
          {error}
        </p>
      )}
      {showForm && (
        <form
          onSubmit={save}
          className="grid gap-4 rounded-2xl bg-white p-5 shadow-sm sm:grid-cols-2"
        >
          <h3 className="sm:col-span-2 text-lg font-bold">
            {editingId ? "แก้ไขโค้ด" : "สร้างโค้ดใหม่"}
          </h3>
          <label className="text-sm">
            โค้ด
            <Input
              required
              maxLength={32}
              value={form.code}
              onChange={(e) => set("code", e.target.value.toUpperCase())}
              className="mt-1 uppercase"
            />
          </label>
          <label className="text-sm">
            ชื่อโปรโมชัน
            <Input
              required
              maxLength={100}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              className="mt-1"
            />
          </label>
          <BaseDropdown
            label="ประเภทส่วนลด"
            value={form.discountType}
            onChange={(value) => set("discountType", value)}
            options={[
              { value: "percent", label: "เปอร์เซ็นต์" },
              { value: "fixed", label: "จำนวนเงิน (บาท)" },
            ]}
          />
          <label className="text-sm">
            มูลค่าส่วนลด
            <Input
              type="number"
              required
              min="0.01"
              max={form.discountType === "percent" ? 100 : undefined}
              step="0.01"
              value={form.discountValue}
              onChange={(e) => set("discountValue", Number(e.target.value))}
              className="mt-1"
            />
          </label>
          <label className="text-sm">
            ลดสูงสุด (บาท, เว้นว่าง = ไม่จำกัด)
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={form.maxDiscount ?? ""}
              onChange={(e) =>
                set(
                  "maxDiscount",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
              className="mt-1"
            />
          </label>
          <label className="text-sm">
            ยอดสินค้าขั้นต่ำ (บาท)
            <Input
              type="number"
              min="0"
              step="0.01"
              value={form.minSubtotal}
              onChange={(e) => set("minSubtotal", Number(e.target.value))}
              className="mt-1"
            />
          </label>
          <div className="space-y-1 text-sm">
            <p>เริ่ม (เวลาไทย)</p>
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <DatePicker
                value={selectedDate(form.startsAt)}
                onChange={(date) => setCalendarDate("startsAt", date)}
                aria-label="วันที่เริ่มโปรโมชัน"
              />
              <Input
                type="time"
                required
                aria-label="เวลาเริ่มโปรโมชัน"
                value={form.startsAt.split("T")[1] ?? ""}
                onChange={(event) => setClockTime("startsAt", event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1 text-sm">
            <p>สิ้นสุด (เวลาไทย)</p>
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <DatePicker
                value={selectedDate(form.endsAt)}
                onChange={(date) => setCalendarDate("endsAt", date)}
                aria-label="วันที่สิ้นสุดโปรโมชัน"
              />
              <Input
                type="time"
                required
                aria-label="เวลาสิ้นสุดโปรโมชัน"
                value={form.endsAt.split("T")[1] ?? ""}
                onChange={(event) => setClockTime("endsAt", event.target.value)}
              />
            </div>
          </div>
          <label className="text-sm">
            โควตารวม (เว้นว่าง = ไม่จำกัด)
            <Input
              type="number"
              min="1"
              step="1"
              value={form.totalLimit ?? ""}
              onChange={(e) =>
                set(
                  "totalLimit",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
              className="mt-1"
            />
          </label>
          <label className="text-sm">
            จำนวนครั้งต่อบัญชี LINE
            <Input
              type="number"
              required
              min="1"
              step="1"
              value={form.perCustomerLimit}
              onChange={(e) => set("perCustomerLimit", Number(e.target.value))}
              className="mt-1"
            />
          </label>
          <label className="sm:col-span-2 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => set("isActive", e.target.checked)}
            />
            เปิดใช้โค้ด
          </label>
          <div className="sm:col-span-2 flex gap-2">
            <Button type="submit" size="sm" loading={saving}>
              บันทึก
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowForm(false)}
            >
              ยกเลิก
            </Button>
          </div>
        </form>
      )}
      <div className="grid gap-3">
        {promotions.length === 0 && (
          <Card hover={false}>
            <EmptyState icon="🏷️" title="ยังไม่มีโค้ดส่วนลด" />
          </Card>
        )}
        {promotions.map((promotion) => (
          <Card key={promotion.id} hover={false} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-2 font-mono text-lg font-bold">
                  {promotion.code}{" "}
                  <Badge variant={promotion.isActive ? "success" : "warning"}>
                    {promotion.isActive ? "เปิดใช้" : "ปิดใช้"}
                  </Badge>
                </p>
                <p>{promotion.title}</p>
              </div>
              {canManage && (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setForm(fromPromotion(promotion));
                      setEditingId(promotion.id);
                      setShowForm(true);
                      setError("");
                    }}
                  >
                    แก้ไข
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void toggle(promotion)}
                  >
                    {promotion.isActive ? "ปิดใช้" : "เปิดใช้"}
                  </Button>
                </div>
              )}
            </div>
            <p className="mt-2 text-sm text-gray-600">
              ลด{" "}
              {promotion.discountType === "percent"
                ? `${promotion.discountValue}%`
                : formatPrice(promotion.discountValue)}
              {promotion.maxDiscount
                ? ` สูงสุด ${formatPrice(promotion.maxDiscount)}`
                : ""}{" "}
              · ขั้นต่ำ {formatPrice(promotion.minSubtotal)}
            </p>
            <p className="mt-1 text-sm text-gray-600">
              {dateLabel(promotion.startsAt)} – {dateLabel(promotion.endsAt)} ·
              ใช้แล้ว {promotion.usedCount}/{promotion.totalLimit ?? "ไม่จำกัด"}{" "}
              · ต่อคน {promotion.perCustomerLimit}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
