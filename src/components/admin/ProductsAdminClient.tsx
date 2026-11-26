/* eslint-disable @next/next/no-img-element */
"use client";

import { FormEvent, useMemo, useState } from "react";
import type { Category, Product } from "@/types";
import type { AdminProduct } from "@/lib/admin/products";
import { canManageProduct, type ProductActor } from "@/lib/admin/product-ownership";
import { maximumStockDecrease } from "@/lib/inventory";
import { adminText, useAdminLanguage } from "./LanguageProvider";
import BaseDropdown from "../BaseDropdown";
import Modal from "../Modal";
import { useAdminPermission } from "./AdminPermissions";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSearch } from "@fortawesome/free-solid-svg-icons";

type FormState = {
  id?: string;
  name: string;
  sku: string;
  slug: string;
  price: string;
  salePrice: string;
  saleStartDate: string;
  saleEndDate: string;
  cost: string;
  category: string;
  gender: "male" | "female" | "unsexed";
  tailType: string;
  ageMonths: string;
  sizeInches: string;
  stockQty: string;
  adminStatus: "draft" | "available" | "reserved" | "sold" | "hidden";
  description: string;
  images: string;
  badge: string;
  featured: boolean;
};

const emptyForm: FormState = {
  name: "",
  sku: "",
  slug: "",
  price: "",
  salePrice: "",
  saleStartDate: "",
  saleEndDate: "",
  cost: "",
  category: "",
  gender: "male",
  tailType: "",
  ageMonths: "",
  sizeInches: "",
  stockQty: "1",
  adminStatus: "available",
  description: "",
  images: "",
  badge: "",
  featured: false,
};
const statuses = [
  "all",
  "available",
  "reserved",
  "sold",
  "draft",
  "hidden",
] as const;

function formatDateDMY(value?: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : (value ?? "");
}

function statusClass(status?: string) {
  return status === "available"
    ? "bg-emerald-50 text-emerald-700 ring-emerald-600/15"
    : status === "reserved"
      ? "bg-amber-50 text-amber-700 ring-amber-600/15"
      : status === "sold"
        ? "bg-slate-100 text-slate-600 ring-slate-500/15"
        : status === "hidden"
          ? "bg-red-50 text-red-600 ring-red-500/15"
          : "bg-violet-50 text-violet-700 ring-violet-500/15";
}

function productToForm(product: Product): FormState {
  const sku = product.sku ?? "";
  return {
    id: product.id,
    name: product.name,
    sku,
    slug: sku
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, ""),
    price: String(product.basePrice ?? product.price),
    salePrice: product.salePrice == null ? "" : String(product.salePrice),
    saleStartDate: product.saleStartDate ?? "",
    saleEndDate: product.saleEndDate ?? "",
    cost: String(product.cost ?? 0),
    category: product.category ?? "betta-fish",
    gender: product.gender ?? "unsexed",
    tailType: product.tailType ?? "",
    ageMonths: product.ageMonths ? String(product.ageMonths) : "",
    sizeInches: product.sizeInches ? String(product.sizeInches) : "",
    stockQty: String(product.stockQty ?? 0),
    adminStatus: product.adminStatus ?? "available",
    description: product.description,
    images: product.images.join("\n"),
    badge: product.badge ?? "",
    featured: Boolean(product.featured),
  };
}

export default function ProductsAdminClient({
  initialProducts,
  categories,
  actor,
}: {
  initialProducts: AdminProduct[];
  categories: Category[];
  actor: ProductActor;
}) {
  const { language } = useAdminLanguage();
  const canCreate = useAdminPermission("products.create");
  const canEdit = useAdminPermission("products.edit");
  const canDelete = useAdminPermission("products.delete");
  const canAdjustStock = useAdminPermission("inventory.adjust");
  const canUpload = useAdminPermission("media.upload");
  const text = (th: string, en: string) => adminText(language, th, en);
  const [products, setProducts] = useState(initialProducts);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("all");
  const [form, setForm] = useState<FormState | null>(null);
  const [invalidFields, setInvalidFields] = useState<string[]>([]);
  const [showRequiredModal, setShowRequiredModal] = useState(false);
  const [requiredModalMessage, setRequiredModalMessage] = useState("");
  const [stockProduct, setStockProduct] = useState<AdminProduct | null>(null);
  const [deleteProductTarget, setDeleteProductTarget] =
    useState<AdminProduct | null>(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [delta, setDelta] = useState("1");
  const [stockOperation, setStockOperation] = useState<"increase" | "decrease">(
    "increase",
  );
  const [reason, setReason] = useState("manual_adjustment");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const mayEdit = (product: AdminProduct) =>
    canEdit && canManageProduct(actor, product.createdByAdminId);
  const mayDelete = (product: AdminProduct) =>
    canDelete && canManageProduct(actor, product.createdByAdminId);
  const mayAdjustStock = (product: AdminProduct) =>
    canAdjustStock && canManageProduct(actor, product.createdByAdminId);

  const filtered = useMemo(
    () =>
      products.filter((product) => {
        const query = search.toLowerCase();
        const matchesSearch =
          !query ||
          product.name.toLowerCase().includes(query) ||
          product.sku?.toLowerCase().includes(query) ||
          product.species.toLowerCase().includes(query);
        return (
          matchesSearch && (status === "all" || product.adminStatus === status)
        );
      }),
    [products, search, status],
  );
  const selectableProducts = filtered.filter(mayDelete);

  const counts = useMemo(
    () => ({
      total: products.length,
      available: products.filter((p) => p.adminStatus === "available").length,
      reserved: products.filter((p) => p.adminStatus === "reserved").length,
      sold: products.filter((p) => p.adminStatus === "sold").length,
    }),
    [products],
  );
  const currentStock = stockProduct?.stockQty ?? 0;
  const reservedStock = stockProduct?.reservedQty ?? 0;
  const adjustmentQuantity = Number(delta);
  const maxDecrease = maximumStockDecrease(currentStock, reservedStock);
  const adjustmentInvalid =
    !Number.isInteger(adjustmentQuantity) ||
    adjustmentQuantity <= 0 ||
    (stockOperation === "decrease" && adjustmentQuantity > maxDecrease);
  const projectedStock =
    stockOperation === "decrease"
      ? currentStock -
        (Number.isFinite(adjustmentQuantity) ? adjustmentQuantity : 0)
      : currentStock +
        (Number.isFinite(adjustmentQuantity) ? adjustmentQuantity : 0);
  const formImageUrls =
    form?.images
      .split("\n")
      .map((url) => url.trim())
      .filter(Boolean) ?? [];

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }
  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setInvalidFields((current) => current.filter((field) => field !== key));
    setForm((current) => {
      if (!current) return current;
      if (key === "sku") {
        const sku = String(value).toUpperCase();
        const slug = sku
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        return { ...current, sku, slug };
      }
      return { ...current, [key]: value };
    });
  }

  async function uploadImages(files: File[]) {
    if (!files.length) return;
    if (
      files.some(
        (file) =>
          !["image/jpeg", "image/png", "image/webp"].includes(file.type),
      )
    ) {
      setError(
        text(
          "รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP",
          "Only JPG, PNG, or WebP files are supported",
        ),
      );
      return;
    }
    if (files.some((file) => file.size > 10 * 1024 * 1024)) {
      setError(
        text(
          "รูปภาพแต่ละไฟล์ต้องมีขนาดไม่เกิน 10 MB",
          "Each image must be 10 MB or less",
        ),
      );
      return;
    }

    setUploading(true);
    setError("");
    try {
      const uploadedUrls: string[] = [];
      for (const file of files) {
        const data = new FormData();
        data.append("file", file);
        const response = await fetch("/api/admin/media", {
          method: "POST",
          body: data,
        });
        const body = (await response.json().catch(() => null)) as {
          message?: string;
          data?: { url?: string };
        } | null;
        if (!response.ok || !body?.data?.url) {
          throw new Error(
            body?.message ??
              text(
                `อัปโหลดรูปไม่สำเร็จ (${response.status})`,
                `Image upload failed (${response.status})`,
              ),
          );
        }
        uploadedUrls.push(body.data.url);
      }
      setForm((current) =>
        current
          ? {
              ...current,
              images: [
                ...new Set([
                  ...current.images
                    .split("\n")
                    .map((url) => url.trim())
                    .filter(Boolean),
                  ...uploadedUrls,
                ]),
              ].join("\n"),
            }
          : current,
      );
      setInvalidFields((current) =>
        current.filter((field) => field !== "images"),
      );
      showToast(
        text(
          `อัปโหลดรูปสินค้า ${uploadedUrls.length} รูปแล้ว`,
          `Uploaded ${uploadedUrls.length} product image(s)`,
        ),
      );
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : text(
              "อัปโหลดรูปไม่สำเร็จ กรุณาลองอีกครั้ง",
              "Image upload failed. Please try again",
            ),
      );
    } finally {
      setUploading(false);
    }
  }

  async function saveProduct(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    setError("");
    const requiredFields = [
      "name",
      "sku",
      "slug",
      "category",
      "price",
      "stockQty",
    ] as const;
    const missingFields = requiredFields.filter(
      (field) => !String(form[field] ?? "").trim(),
    );
    const hasSale = Boolean(
      form.salePrice || form.saleStartDate || form.saleEndDate,
    );
    const saleDatesValid =
      !hasSale ||
      Boolean(
        form.salePrice &&
        form.saleStartDate &&
        form.saleEndDate &&
        form.saleEndDate >= form.saleStartDate,
      );
    const salePriceValid =
      !hasSale ||
      (Number.isFinite(Number(form.salePrice)) &&
        Number(form.salePrice) >= 0 &&
        Number(form.salePrice) < Number(form.price));
    const imageUrls = form.images
      .split("\n")
      .map((url) => url.trim())
      .filter(Boolean);
    const hasInvalidImageUrl = imageUrls.some((value) => {
      try {
        const url = new URL(value);
        return url.protocol !== "http:" && url.protocol !== "https:";
      } catch {
        return true;
      }
    });
    if (
      missingFields.length ||
      imageUrls.length === 0 ||
      hasInvalidImageUrl ||
      !saleDatesValid ||
      !salePriceValid
    ) {
      setInvalidFields([
        ...missingFields,
        ...(imageUrls.length === 0 || hasInvalidImageUrl ? ["images"] : []),
        ...(!saleDatesValid ? ["saleStartDate", "saleEndDate"] : []),
        ...(!salePriceValid ? ["salePrice"] : []),
      ]);
      setRequiredModalMessage(
        imageUrls.length === 0
          ? text(
              "กรุณาเพิ่มรูปสินค้าอย่างน้อย 1 รูปก่อนบันทึก",
              "Add at least one product image before saving.",
            )
          : hasInvalidImageUrl
            ? text(
                "URL รูปสินค้าต้องเป็นลิงก์ HTTP หรือ HTTPS ที่ถูกต้อง",
                "Product image URLs must be valid HTTP or HTTPS links.",
              )
            : !salePriceValid
              ? text(
                  "ราคาส่วนลดต้องต่ำกว่าราคาปกติ",
                  "Sale price must be lower than the regular price.",
                )
              : !saleDatesValid
                ? text(
                    "กรุณากรอกวันเริ่มและวันสิ้นสุด โดยวันสิ้นสุดต้องไม่ก่อนวันเริ่ม",
                    "Enter valid sale dates; the end date must not be before the start date.",
                  )
                : text(
                    "ช่องที่ยังไม่ได้กรอกถูกไฮไลต์ด้วยกรอบสีแดงแล้ว",
                    "The missing fields are highlighted in red.",
                  ),
      );
      setShowRequiredModal(true);
      return;
    }
    setInvalidFields([]);
    setSaving(true);
    const payload = {
      ...form,
      price: Number(form.price),
      salePrice: form.salePrice ? Number(form.salePrice) : null,
      saleStartDate: form.salePrice ? form.saleStartDate : null,
      saleEndDate: form.salePrice ? form.saleEndDate : null,
      cost: Number(form.cost || 0),
      ageMonths: form.ageMonths ? Number(form.ageMonths) : undefined,
      sizeInches: form.sizeInches ? Number(form.sizeInches) : undefined,
      stockQty: Number(form.stockQty),
      images: form.images
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean),
    };
    const response = await fetch(
      form.id ? `/api/admin/products/${form.id}` : "/api/admin/products",
      {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const body = await response.json();
    if (!response.ok) {
      setError(
        body.message ?? text("บันทึกสินค้าไม่สำเร็จ", "Unable to save product"),
      );
      setSaving(false);
      return;
    }
    setProducts((current) =>
      form.id
        ? current.map((item) => (item.id === form.id ? body.data : item))
        : [body.data, ...current],
    );
    setForm(null);
    setSaving(false);
    showToast(
      form.id
        ? text("อัปเดตสินค้าแล้ว", "Product updated")
        : text("เพิ่มสินค้าแล้ว", "Product created"),
    );
  }

  async function hideProduct(product: Product) {
    const response = await fetch(`/api/admin/products/${product.id}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setError(
        body?.message ?? text("ซ่อนสินค้าไม่สำเร็จ", "Unable to hide product"),
      );
      return;
    }
    setProducts((current) => current.filter((item) => item.id !== product.id));
    setDeleteProductTarget(null);
    setSelectedProductIds((current) =>
      current.filter((id) => id !== product.id),
    );
  }

  async function hideSelectedProducts() {
    if (!selectedProductIds.length || saving) return;
    setSaving(true);
    setError("");
    try {
      const responses = await Promise.all(
        selectedProductIds.map((productId) =>
          fetch(`/api/admin/products/${productId}`, { method: "DELETE" }),
        ),
      );
      const failed = responses.find((response) => !response.ok);
      if (failed)
        throw new Error(
          text(
            "ซ่อนสินค้าบางรายการไม่สำเร็จ",
            "Some products could not be hidden",
          ),
        );
      setProducts((current) =>
        current.filter((item) => !selectedProductIds.includes(item.id)),
      );
      setSelectedProductIds([]);
      setConfirmBulkDelete(false);
      showToast(text("ซ่อนสินค้าเรียบร้อยแล้ว", "Selected products hidden"));
    } catch (cause) {
      const refreshed = await fetch("/api/admin/products", { cache: "no-store" })
        .then((response) => response.ok ? response.json() : null)
        .catch(() => null);
      if (refreshed?.data) setProducts(refreshed.data);
      setSelectedProductIds([]);
      setConfirmBulkDelete(false);
      setError(
        cause instanceof Error
          ? cause.message
          : text("ซ่อนสินค้าไม่สำเร็จ", "Unable to hide products"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function adjustStock(event: FormEvent) {
    event.preventDefault();
    if (!stockProduct) return;
    setSaving(true);
    setError("");
    const response = await fetch("/api/admin/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: stockProduct.id,
        operation: stockOperation,
        quantity: Number(delta),
        reason,
        language,
      }),
    });
    const body = await response.json();
    if (!response.ok) {
      setError(
        body.message ?? text("ปรับสต็อกไม่สำเร็จ", "Unable to adjust stock"),
      );
      setSaving(false);
      return;
    }
    setProducts((current) =>
      current.map((item) =>
        item.id === stockProduct.id
          ? {
              ...item,
              stockQty: body.data.stockQty,
              stockStatus: body.data.stockStatus,
              adminStatus: body.data.adminStatus,
            }
          : item,
      ),
    );
    setStockProduct(null);
    setSaving(false);
    setDelta("1");
    showToast(text("ปรับสต็อกเรียบร้อยแล้ว", "Stock adjusted successfully"));
  }

  return (
    <div className="mx-auto max-w-[1500px]">
      {toast && (
        <div className="fixed right-5 top-24 z-[80] rounded-xl bg-[#20201e] px-5 py-3 text-sm font-semibold text-white shadow-2xl">
          ✓ {toast}
        </div>
      )}
      <div className="mb-2 text-right text-[10px] font-semibold uppercase tracking-widest text-[#a16522]">
        {text("โหมดภาษาไทย", "English mode")}
      </div>
      <div className="mb-7 flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
        <div>
          <p className="text-sm text-[#7d7d75]">
            {text(
              "จัดการปลากัดแบบรายตัว ราคา สถานะ และสต็อก",
              "Manage individual fish, pricing, status, and stock",
            )}
          </p>
          <h2 className="mt-1 text-3xl font-bold tracking-tight">
            {text("จัดการสินค้าและสต็อก", "Product and inventory management")}
          </h2>
        </div>
        <div className="flex gap-3">
          {canCreate && <button
            onClick={() => {
              setError("");
              setInvalidFields([]);
              setForm({ ...emptyForm });
            }}
            className="rounded-xl bg-gradient-to-r from-[#d79639] to-[#ba6c22] px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-900/15"
          >
            ＋ {text("เพิ่มสินค้า", "Add product")}
          </button>}
        </div>
      </div>
      <div
        id="group-summary-product"
        className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        {[
          [text("สินค้าทั้งหมด", "All products"), counts.total, "#222"],
          [text("พร้อมขาย", "Available"), counts.available, "#18825e"],
          [text("จองแล้ว", "Reserved"), counts.reserved, "#b06e14"],
          [text("ขายแล้ว", "Sold"), counts.sold, "#667085"],
        ].map(([label, value, color]) => (
          <div
            key={String(label)}
            className="rounded-2xl border border-black/6 bg-white p-5"
          >
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-[#92928a]">
              {label}
            </p>
            <p
              className="mt-2 text-3xl font-bold"
              style={{ color: String(color) }}
            >
              {value}
            </p>
          </div>
        ))}
      </div>
      <section className="overflow-hidden rounded-2xl border border-black/6 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-black/6 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[#99998f]">
              <FontAwesomeIcon icon={faSearch} className="w-4 h-4" />
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={text(
                "ค้นหาชื่อสินค้า, SKU หรือสายพันธุ์...",
                "Search name, SKU, or strain...",
              )}
              className="w-full rounded-xl border border-black/8 bg-[#fafaf8] py-3 pl-11 pr-4 text-sm outline-none focus:border-[#d28a31]"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <BaseDropdown
              value={status}
              onChange={setStatus}
              options={statuses.map((item) => ({
                value: item,
                label: (
                  {
                    all: text("ทั้งหมด", "All"),
                    available: text("พร้อมขาย", "Available"),
                    reserved: text("จองแล้ว", "Reserved"),
                    sold: text("ขายแล้ว", "Sold"),
                    draft: text("ฉบับร่าง", "Draft"),
                    hidden: text("ซ่อนแล้ว", "Hidden"),
                  } as Record<string, string>
                )[item],
              }))}
              className="min-w-36"
            />
            {canDelete && selectedProductIds.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmBulkDelete(true)}
                disabled={saving}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving
                  ? text("กำลังลบ...", "Deleting...")
                  : text(
                      `ลบที่เลือก (${selectedProductIds.length})`,
                      `Delete selected (${selectedProductIds.length})`,
                    )}
              </button>
            )}
          </div>
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1050px] text-left">
            <thead>
              <tr className="border-b border-black/6 bg-[#fafaf8] text-[11px] uppercase tracking-[.12em] text-[#8a8a82]">
                {canDelete && <th className="w-12 px-5 py-4">
                  <input
                    type="checkbox"
                    aria-label={text(
                      "เลือกสินค้าทั้งหมด",
                      "Select all products",
                    )}
                    checked={
                      selectableProducts.length > 0 &&
                      selectableProducts.every((item) =>
                        selectedProductIds.includes(item.id),
                      )
                    }
                    disabled={selectableProducts.length === 0}
                    onChange={(event) =>
                      setSelectedProductIds(
                        event.target.checked
                          ? selectableProducts.map((item) => item.id)
                          : [],
                      )
                    }
                  />
                </th>}
                <th className="px-5 py-4">{text("สินค้า", "Product")}</th>
                <th className="px-5 py-4">
                  {text("SKU / สายพันธุ์", "SKU / Strain")}
                </th>
                <th className="px-5 py-4">{text("เพศ", "Gender")}</th>
                <th className="px-5 py-4">{text("ราคา", "Price")}</th>
                <th className="px-5 py-4">{text("สต็อก", "Stock")}</th>
                <th className="px-5 py-4">{text("สถานะ", "Status")}</th>
                <th className="px-5 py-4 text-right">
                  {text("การจัดการ", "Actions")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5">
              {filtered.map((product) => (
                <tr key={product.id} className="group hover:bg-[#fcfbf8]">
                  {canDelete && <td className="px-5 py-4">
                    {mayDelete(product) && (
                      <input
                        type="checkbox"
                        aria-label={`${text("เลือก", "Select")} ${product.name}`}
                        checked={selectedProductIds.includes(product.id)}
                        onChange={(event) =>
                          setSelectedProductIds((current) =>
                            event.target.checked
                              ? [...current, product.id]
                              : current.filter((id) => id !== product.id),
                          )
                        }
                      />
                    )}
                  </td>}
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div className="h-14 w-14 overflow-hidden rounded-xl bg-[#eee9df]">
                        {product.images[0] ? (
                          <img
                            src={product.images[0]}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span className="grid h-full place-items-center text-xl">
                            🐟
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="font-semibold">
                          {product.name}
                          {product.salePrice != null && (
                            <p className="mt-1 break-words text-[10px] font-medium leading-snug text-red-600">
                              {text("โปร", "Sale")}: ฿
                              {product.salePrice.toLocaleString()} ·{" "}
                              {formatDateDMY(product.saleStartDate)}–
                              {formatDateDMY(product.saleEndDate)}
                            </p>
                          )}
                        </div>
                        <p className="mt-1 max-w-[260px] truncate text-xs text-[#96968d]">
                          {product.color}
                          {product.pattern ? ` · ${product.pattern}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-mono text-xs font-bold text-[#9d6123]">
                      {product.sku}
                    </p>
                    <p className="mt-1 text-sm text-[#6d6d66]">
                      {product.species}
                    </p>
                  </td>
                  <td className="px-5 py-4 text-sm capitalize">
                    {product.gender === "male"
                      ? text("เพศผู้", "Male")
                      : product.gender === "female"
                        ? text("เพศเมีย", "Female")
                        : product.gender === "unsexed"
                          ? text("ไม่ระบุ", "Unsexed")
                          : "—"}
                  </td>
                  <td className="px-5 py-4 font-semibold">
                    <div>
                      ฿{(product.basePrice ?? product.price).toLocaleString()}
                    </div>
                  </td>
                  <td className="px-5 py-4">
                    {mayAdjustStock(product) ? <button
                      onClick={() => {
                        setError("");
                        setStockProduct(product);
                        setDelta("1");
                        setStockOperation("increase");
                      }}
                      className="rounded-lg bg-[#f4f1eb] px-3 py-2 font-bold hover:bg-[#eee6da]"
                    >
                      {product.stockQty ?? 0}{" "}
                      <span className="ml-1 text-xs font-normal text-[#8b8174]">
                        {text("ปรับ", "adjust")}
                      </span>
                    </button> : <span className="font-bold">{product.stockQty ?? 0}</span>}
                  </td>
                  <td className="px-5 py-4">
                    <span
                      className={`inline-flex rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset ${statusClass(product.adminStatus)}`}
                    >
                      {(
                        {
                          available: text("พร้อมขาย", "Available"),
                          reserved: text("จองแล้ว", "Reserved"),
                          sold: text("ขายแล้ว", "Sold"),
                          draft: text("ฉบับร่าง", "Draft"),
                          hidden: text("ซ่อนแล้ว", "Hidden"),
                        } as Record<string, string>
                      )[product.adminStatus ?? ""] ?? product.adminStatus}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2 opacity-80 group-hover:opacity-100">
                      {mayEdit(product) && <button
                        onClick={() => {
                          setError("");
                          setInvalidFields([]);
                          setForm(productToForm(product));
                        }}
                        className="rounded-lg border border-black/8 px-3 py-2 text-xs font-semibold hover:border-[#d28a31] hover:text-[#a86524]"
                      >
                        {text("แก้ไข", "Edit")}
                      </button>}
                      {mayDelete(product) && <button
                        onClick={() => setDeleteProductTarget(product)}
                        className="rounded-lg border border-black/8 px-3 py-2 text-xs font-semibold text-red-600 hover:border-red-200 hover:bg-red-50"
                      >
                        {text("ลบ", "Delete")}
                      </button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="divide-y divide-black/6 md:hidden">
          {filtered.map((product) => (
            <div key={product.id} className="p-4">
              {mayDelete(product) && <label className="mb-3 flex items-center gap-2 text-xs font-semibold text-[#77776f]">
                <input
                  type="checkbox"
                  checked={selectedProductIds.includes(product.id)}
                  onChange={(event) =>
                    setSelectedProductIds((current) =>
                      event.target.checked
                        ? [...current, product.id]
                        : current.filter((id) => id !== product.id),
                    )
                  }
                />
                {text("เลือกสินค้า", "Select product")}
              </label>}
              <div className="flex gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[#eee9df]">
                  {product.images[0] ? (
                    <img
                      src={product.images[0]}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="grid h-full place-items-center">🐟</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="truncate font-semibold">{product.name}</p>
                      <p className="text-xs text-[#9a642d]">{product.sku}</p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase ring-1 ring-inset ${statusClass(product.adminStatus)}`}
                    >
                      {(
                        {
                          available: text("พร้อมขาย", "Available"),
                          reserved: text("จองแล้ว", "Reserved"),
                          sold: text("ขายแล้ว", "Sold"),
                          draft: text("ฉบับร่าง", "Draft"),
                          hidden: text("ซ่อนแล้ว", "Hidden"),
                        } as Record<string, string>
                      )[product.adminStatus ?? ""] ?? product.adminStatus}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <p className="font-bold">
                      ฿{(product.basePrice ?? product.price).toLocaleString()}
                      {product.salePrice != null && (
                        <span className="ml-2 break-words text-[11px] leading-snug text-red-600 sm:text-xs">
                          โปร ฿{product.salePrice.toLocaleString()}
                        </span>
                      )}
                    </p>
                    <p className="text-sm">
                      {text("สต็อก", "Stock")} <b>{product.stockQty ?? 0}</b>
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                {mayEdit(product) && <button
                  onClick={() => {
                    setInvalidFields([]);
                    setForm(productToForm(product));
                  }}
                  className="flex-1 rounded-lg bg-[#20201e] py-2 text-xs font-semibold text-white"
                >
                  {text("แก้ไข", "Edit")}
                </button>}
                {mayAdjustStock(product) && <button
                  onClick={() => {
                    setError("");
                    setDelta("1");
                    setStockOperation("increase");
                    setStockProduct(product);
                  }}
                  className="flex-1 rounded-lg bg-[#f0ece4] py-2 text-xs font-semibold"
                >
                  {text("ปรับสต็อก", "Adjust stock")}
                </button>}
                {mayDelete(product) && <button
                  onClick={() => setDeleteProductTarget(product)}
                  className="flex-1 rounded-lg border border-red-200 py-2 text-xs font-semibold text-red-600"
                >
                  {text("ลบ", "Delete")}
                </button>}
              </div>
            </div>
          ))}
        </div>
        {!filtered.length && (
          <div className="py-20 text-center">
            <p className="text-4xl">🐟</p>
            <p className="mt-3 font-semibold">
              {text("ไม่พบสินค้า", "No products found")}
            </p>
            <p className="mt-1 text-sm text-[#92928a]">
              {text(
                "ลองเปลี่ยนคำค้นหาหรือตัวกรอง",
                "Try changing the search or filter",
              )}
            </p>
          </div>
        )}
        <div className="flex items-center justify-between border-t border-black/6 px-5 py-4 text-xs text-[#83837b]">
          <span>
            {text(
              `แสดง ${filtered.length} จาก ${products.length} รายการ`,
              `Showing ${filtered.length} of ${products.length} products`,
            )}
          </span>
          <span>{text("หน้า 1 จาก 1", "Page 1 of 1")}</span>
        </div>
      </section>

      {form && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-6">
          <form
            onSubmit={saveProduct}
            noValidate
            className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-black/6 bg-white/95 px-6 py-5 backdrop-blur">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#b1742c]">
                  {text("แก้ไขข้อมูลสินค้า", "Product editor")}
                </p>
                <h3 className="text-xl font-bold">
                  {form.id
                    ? text("แก้ไขสินค้า", "Edit product")
                    : text("เพิ่มปลาใหม่", "Add new fish")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setForm(null)}
                className="grid h-10 w-10 place-items-center rounded-xl bg-[#f2f2ef] text-xl"
              >
                ×
              </button>
            </div>
            <div className="grid gap-7 p-6 lg:grid-cols-[1.4fr_1fr]">
              <div className="space-y-6">
                <FormSection
                  title={text("ข้อมูลสินค้า", "Product information")}
                >
                  <Field label={text("ชื่อสินค้า *", "Product name *")}>
                    <input
                      value={form.name}
                      onChange={(e) => setField("name", e.target.value)}
                      className={`input-admin ${invalidFields.includes("name") ? "!border-red-500 focus:!border-red-500 focus:!ring-red-500/20" : ""}`}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="SKU *">
                      <input
                        value={form.sku}
                        onChange={(e) => setField("sku", e.target.value)}
                        className={`input-admin font-mono ${invalidFields.includes("sku") ? "!border-red-500 focus:!border-red-500 focus:!ring-red-500/20" : ""}`}
                      />
                      <span className="text-[8px] text-[#8b8174] whitespace-nowrap">{`รหัสตัวอย่าง : [ตัวย่อสายพันธุ์][เพศ][ตัวเลข] เช่น DBM01`}</span>
                    </Field>
                    <Field label={text("ชื่อ URL *", "URL slug *")}>
                      <input
                        value={form.slug}
                        onChange={(e) => setField("slug", e.target.value)}
                        className={`input-admin ${invalidFields.includes("slug") ? "!border-red-500" : ""}`}
                      />
                      <span className="text-[8px] text-[#8b8174] whitespace-nowrap">
                        {text(
                          "สร้างจาก SKU อัตโนมัติ และแก้ไขได้",
                          "Generated from SKU and can be edited",
                        )}
                      </span>
                    </Field>
                  </div>
                  <div className="flex flex-col gap-4">
                    <Field label={text("หมวดหมู่ *", "Category *")}>
                      <BaseDropdown
                        className={
                          invalidFields.includes("category")
                            ? "[&_button]:!border-red-500"
                            : ""
                        }
                        value={form.category}
                        onChange={(value) => setField("category", value)}
                        options={categories
                          .filter((category) => category.isActive !== false)
                          .map((category) => ({
                            value: category.slug,
                            label: category.name,
                          }))}
                      />
                    </Field>
                    <Field label={text("เพศ", "Gender")}>
                      <BaseDropdown
                        value={form.gender}
                        onChange={(value) =>
                          setField("gender", value as FormState["gender"])
                        }
                        options={[
                          { value: "male", label: text("เพศผู้", "Male") },
                          { value: "female", label: text("เพศเมีย", "Female") },
                          {
                            value: "unsexed",
                            label: text("ไม่ระบุเพศ", "Unsexed"),
                          },
                        ]}
                      />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={text("ประเภทหาง", "Tail type")}>
                      <input
                        value={form.tailType}
                        onChange={(e) => setField("tailType", e.target.value)}
                        placeholder={text(
                          "เช่น หางพระจันทร์ครึ่งดวง",
                          "e.g. Halfmoon",
                        )}
                        className="input-admin"
                      />
                    </Field>
                  </div>
                  <Field label={text("รายละเอียด", "Description")}>
                    <textarea
                      rows={5}
                      value={form.description}
                      onChange={(e) => setField("description", e.target.value)}
                      className="input-admin resize-none"
                    />
                  </Field>
                </FormSection>
                <FormSection title={text("รูปสินค้า", "Product images")}>
                  {canUpload && <label
                    className={`flex cursor-pointer items-center justify-center rounded-xl border border-dashed border-[#d7b17d] bg-[#fffaf2] px-4 py-4 text-sm font-bold text-[#9c6226] ${uploading ? "pointer-events-none opacity-60" : ""}`}
                  >
                    <span>
                      {uploading
                        ? text("กำลังอัปโหลด...", "Uploading...")
                        : text(
                            "↑ อัปโหลด JPG, PNG หรือ WebP",
                            "↑ Upload JPG, PNG, or WebP",
                          )}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="sr-only"
                      disabled={uploading}
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? []);
                        if (files.length) void uploadImages(files);
                        e.target.value = "";
                      }}
                    />
                  </label>}
                  {canUpload && <p className="text-xs text-[#8a8a82]">
                    {text(
                      "เลือกได้หลายรูป · JPG, PNG หรือ WebP · รูปละไม่เกิน 10 MB",
                      "Select multiple images · JPG, PNG, or WebP · up to 10 MB each",
                    )}
                  </p>}
                  <Field
                    label={text(
                      "URL รูปสินค้า * (หนึ่งรายการต่อบรรทัด)",
                      "Product image URLs * (one per line)",
                    )}
                  >
                    <textarea
                      rows={4}
                      value={form.images}
                      onChange={(e) => setField("images", e.target.value)}
                      placeholder="https://.../betta.webp"
                      className={`input-admin resize-none font-mono text-xs ${invalidFields.includes("images") ? "!border-red-500 focus:!border-red-500 focus:!ring-red-500/20" : ""}`}
                    />
                  </Field>
                  {formImageUrls.length > 0 && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {formImageUrls.map((url, index) => (
                        <div
                          key={`${url}-${index}`}
                          className="relative overflow-hidden rounded-xl bg-[#f1eee8]"
                        >
                          <img
                            src={url}
                            alt={`${text("ตัวอย่างรูปสินค้า", "Product image preview")} ${index + 1}`}
                            className="h-36 w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setField(
                                "images",
                                formImageUrls
                                  .filter(
                                    (_, imageIndex) => imageIndex !== index,
                                  )
                                  .join("\n"),
                              )
                            }
                            aria-label={text(
                              `ลบรูปที่ ${index + 1}`,
                              `Remove image ${index + 1}`,
                            )}
                            className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-black/65 text-sm font-bold text-white hover:bg-red-600"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </FormSection>
              </div>
              <div className="space-y-6">
                <FormSection
                  title={text("ราคาและสต็อก", "Pricing & inventory")}
                >
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                    <Field label={text("ราคา (บาท) *", "Price (THB) *")}>
                      <input
                        min="0"
                        type="number"
                        value={form.price}
                        onChange={(e) => setField("price", e.target.value)}
                        className={`input-admin ${invalidFields.includes("price") ? "!border-red-500 focus:!border-red-500 focus:!ring-red-500/20" : ""}`}
                      />
                    </Field>
                    <Field label={text("ราคาขายโปร", "Sale price")}>
                      <input
                        min="0"
                        step="0.01"
                        type="number"
                        value={form.salePrice}
                        onChange={(e) => setField("salePrice", e.target.value)}
                        className={`input-admin ${invalidFields.includes("salePrice") ? "!border-red-500" : ""}`}
                      />
                      <span className="mt-1 block text-[11px] leading-snug text-[#8b8174] sm:text-xs">
                        {text(
                          "เว้นว่างเพื่อปิดโปร",
                          "Leave blank to disable the promotion",
                        )}
                      </span>
                    </Field>
                    <Field label={text("วันเริ่มโปร", "Sale start date")}>
                      <input
                        type="date"
                        value={form.saleStartDate}
                        onChange={(e) =>
                          setField("saleStartDate", e.target.value)
                        }
                        className={`input-admin ${invalidFields.includes("saleStartDate") ? "!border-red-500" : ""}`}
                      />
                      <span className="mt-1 block text-[11px] leading-snug text-[#8b8174] sm:text-xs">
                        {text(
                          "เริ่มเวลา 00:00 น. ตามเวลาไทย",
                          "Starts at 00:00 Thailand time",
                        )}
                      </span>
                    </Field>
                    <Field label={text("วันสิ้นสุดโปร", "Sale end date")}>
                      <input
                        type="date"
                        value={form.saleEndDate}
                        onChange={(e) =>
                          setField("saleEndDate", e.target.value)
                        }
                        className={`input-admin ${invalidFields.includes("saleEndDate") ? "!border-red-500" : ""}`}
                      />
                      <span className="mt-1 block text-[11px] leading-snug text-[#8b8174] sm:text-xs">
                        {text(
                          "รวมทั้งวันจนถึง 23:59 น. ตามเวลาไทย",
                          "Valid through 23:59 Thailand time",
                        )}
                      </span>
                    </Field>
                    <Field label={text("ต้นทุน (บาท)", "Cost (THB)")}>
                      <input
                        min="0"
                        step="0.1"
                        type="number"
                        value={form.cost}
                        onChange={(e) => setField("cost", e.target.value)}
                        className="input-admin"
                      />
                    </Field>
                    <Field label={text("สต็อก *", "Stock *")}>
                      <input
                        min="0"
                        step="1"
                        type="number"
                        value={form.stockQty}
                        onChange={(e) => setField("stockQty", e.target.value)}
                        className={`input-admin ${invalidFields.includes("stockQty") ? "!border-red-500 focus:!border-red-500 focus:!ring-red-500/20" : ""}`}
                        disabled={Boolean(form.id)}
                      />
                      {canAdjustStock && form.id && (
                        <button
                          type="button"
                          onClick={() => {
                            const product = products.find(
                              (item) => item.id === form.id,
                            );
                            if (!product) return;
                            setForm(null);
                            setError("");
                            setDelta("1");
                            setStockOperation("decrease");
                            setStockProduct(product);
                          }}
                          className="mt-2 text-left text-xs font-bold text-[#a16522] hover:underline"
                        >
                          {text(
                            "ปรับเพิ่มหรือลดสต็อก →",
                            "Increase or decrease stock →",
                          )}
                        </button>
                      )}
                    </Field>
                    <Field label={text("สถานะ", "Status")}>
                      <BaseDropdown
                        value={form.adminStatus}
                        onChange={(value) =>
                          setField(
                            "adminStatus",
                            value as FormState["adminStatus"],
                          )
                        }
                        options={[
                          "available",
                          "reserved",
                          "sold",
                          "draft",
                          "hidden",
                        ].map((value) => ({
                          value,
                          label: (
                            {
                              available: text("พร้อมขาย", "Available"),
                              reserved: text("จองแล้ว", "Reserved"),
                              sold: text("ขายแล้ว", "Sold"),
                              draft: text("ฉบับร่าง", "Draft"),
                              hidden: text("ซ่อนแล้ว", "Hidden"),
                            } as Record<string, string>
                          )[value],
                        }))}
                      />
                    </Field>
                    <Field label={text("อายุ (เดือน)", "Age (months)")}>
                      <input
                        min="0"
                        step="any"
                        type="number"
                        value={form.ageMonths}
                        onChange={(e) => setField("ageMonths", e.target.value)}
                        className="input-admin"
                      />
                    </Field>
                    <Field label={text("ขนาด (นิ้ว.)", "Size (inches)")}>
                      <input
                        min="0"
                        step="any"
                        type="number"
                        value={form.sizeInches}
                        onChange={(e) => setField("sizeInches", e.target.value)}
                        className="input-admin"
                      />
                    </Field>
                  </div>
                </FormSection>
                <FormSection title={text("การนำเสนอสินค้า", "Merchandising")}>
                  <Field label={text("ป้ายสินค้า", "Badge")}>
                    <BaseDropdown
                      value={form.badge}
                      onChange={(value) => setField("badge", value)}
                      placeholder={text("ไม่ติดป้าย", "No badge")}
                      options={[
                        {
                          value: "Best Seller",
                          label: text("สินค้าขายดี", "Best Seller"),
                        },
                        {
                          value: "VIP",
                          label: text("พรีเมียม - VIP", "Premium - VIP"),
                        },
                        {
                          value: "VVIP",
                          label: text("พรีเมียม - VVIP", "Premium - VVIP"),
                        },
                        { value: "Rare", label: text("หายาก", "Rare") },
                        { value: "New", label: text("มาใหม่", "New") },
                        {
                          value: "For Breed",
                          label: text("พ่อแม่พันธุ์", "For Breed"),
                        },
                      ]}
                    />
                  </Field>
                  <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[#f6f3ed] p-4">
                    <div>
                      <p className="text-sm font-semibold">
                        {text("สินค้าแนะนำ", "Featured product")}
                      </p>
                      <p className="text-xs text-[#878077]">
                        {text(
                          "แสดงสินค้าในส่วนแนะนำ",
                          "Show this product in featured sections",
                        )}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.featured}
                      onChange={(e) => setField("featured", e.target.checked)}
                      className="h-5 w-5 accent-[#c98029]"
                    />
                  </label>
                </FormSection>
              </div>
            </div>
            <div className="sticky bottom-0 flex justify-end gap-3 border-t border-black/6 bg-white/95 px-6 py-4 backdrop-blur">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-xl border border-black/10 px-5 py-3 text-sm font-semibold"
              >
                {text("ยกเลิก", "Cancel")}
              </button>
              <button
                disabled={saving || uploading}
                className="rounded-xl bg-[#20201e] px-6 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving
                  ? text("กำลังบันทึก...", "Saving...")
                  : form.id
                    ? text("บันทึกการแก้ไข", "Save changes")
                    : text("สร้างสินค้า", "Create product")}
              </button>
            </div>
          </form>
        </div>
      )}

      {stockProduct && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/55 p-5 backdrop-blur-sm">
          <form
            onSubmit={adjustStock}
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#b1742c]">
                  {text("ปรับสต็อก", "Inventory adjustment")}
                </p>
                <h3 className="mt-1 text-xl font-bold">{stockProduct.name}</h3>
                <p className="mt-1 text-sm text-[#85857d]">
                  {text("สต็อกปัจจุบัน", "Current stock")}:{" "}
                  <b>{currentStock}</b>
                  {reservedStock > 0 && (
                    <>
                      {" "}
                      · {text("จองแล้ว", "Reserved")}: <b>{reservedStock}</b>
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStockProduct(null)}
                className="grid h-9 w-9 place-items-center rounded-xl bg-[#f2f2ef] text-xl"
              >
                ×
              </button>
            </div>
            <div className="mt-6 space-y-4">
              <Field label={text("ประเภทการปรับ", "Adjustment type")}>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f2f2ef] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setStockOperation("increase");
                      setError("");
                    }}
                    className={`rounded-lg px-4 py-2.5 text-sm font-bold transition ${stockOperation === "increase" ? "bg-emerald-600 text-white shadow-sm" : "text-[#66665f]"}`}
                  >
                    ＋ {text("เพิ่มสต็อก", "Increase")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStockOperation("decrease");
                      setError("");
                    }}
                    className={`rounded-lg px-4 py-2.5 text-sm font-bold transition ${stockOperation === "decrease" ? "bg-red-600 text-white shadow-sm" : "text-[#66665f]"}`}
                  >
                    − {text("ลดสต็อก", "Decrease")}
                  </button>
                </div>
              </Field>
              <Field label={text("จำนวน", "Quantity")}>
                <input
                  autoFocus
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  className="input-admin text-lg font-bold"
                />
                <p className="mt-1 text-xs text-[#8a8a82]">
                  {stockOperation === "decrease"
                    ? text(
                        `ลดได้สูงสุด ${maxDecrease} ตัว (ไม่นับ ${reservedStock} ตัวที่จองไว้)`,
                        `You can remove up to ${maxDecrease} (${reservedStock} reserved)`,
                      )
                    : text(
                        "ระบุจำนวนที่รับเข้าสต็อก",
                        "Enter the quantity being added",
                      )}
                </p>
              </Field>
              <div
                className={`flex items-center justify-between rounded-xl p-4 ${adjustmentInvalid ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"}`}
              >
                <span className="text-sm">
                  {text("สต็อกหลังปรับ", "Stock after adjustment")}
                </span>
                <strong className="text-xl">
                  {adjustmentInvalid ? "—" : projectedStock}
                </strong>
              </div>
              <Field label={text("เหตุผล", "Reason")}>
                <BaseDropdown
                  value={reason}
                  onChange={setReason}
                  options={[
                    {
                      value: "new_stock",
                      label: text("รับสินค้าเข้า", "New stock"),
                    },
                    {
                      value: "manual_adjustment",
                      label: text("ปรับยอดด้วยตนเอง", "Manual adjustment"),
                    },
                    {
                      value: "damaged",
                      label: text("ปลาเสียหาย/ตาย", "Damaged fish"),
                    },
                    {
                      value: "reservation_release",
                      label: text("คืนจากการจอง", "Reservation release"),
                    },
                  ]}
                />
              </Field>
            </div>
            <div className="mt-7 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setStockProduct(null)}
                className="rounded-xl border border-black/10 px-4 py-3 text-sm font-semibold"
              >
                {text("ยกเลิก", "Cancel")}
              </button>
              <button
                disabled={saving || adjustmentInvalid}
                className="rounded-xl bg-[#20201e] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {saving
                  ? text("กำลังปรับสต็อก...", "Adjusting...")
                  : text("ยืนยันการปรับสต็อก", "Confirm adjustment")}
              </button>
            </div>
          </form>
        </div>
      )}
      <Modal
        isOpen={showRequiredModal}
        onClose={() => setShowRequiredModal(false)}
        title={text(
          "กรุณากรอกข้อมูลให้ครบ",
          "Please complete the required fields",
        )}
        description={
          requiredModalMessage ||
          text(
            "ช่องที่ยังไม่ได้กรอกถูกไฮไลต์ด้วยกรอบสีแดงแล้ว",
            "The missing fields are highlighted in red.",
          )
        }
        variant="warning"
        cancelText={text("รับทราบ", "Got it")}
      />
      <Modal
        isOpen={Boolean(error)}
        onClose={() => setError("")}
        title={text("เกิดข้อผิดพลาด", "Something went wrong")}
        description={error || undefined}
        variant="error"
        confirmText={text("ปิด", "Close")}
        cancelText={text("ปิด", "Close")}
      />
      <Modal
        isOpen={Boolean(deleteProductTarget)}
        onClose={() => setDeleteProductTarget(null)}
        onConfirm={() =>
          deleteProductTarget && void hideProduct(deleteProductTarget)
        }
        title={text("ลบสินค้าใช่ไหม?", "Delete this product?")}
        description={
          deleteProductTarget
            ? text(
                "ข้อมูลจะถูกลบถาวรและกู้คืนไม่ได้",
                "This data will be permanently deleted and cannot be recovered.",
              )
            : undefined
        }
        variant="warning"
        confirmText={text("ลบสินค้า", "Delete product")}
        cancelText={text("ยกเลิก", "Cancel")}
      />
      <Modal
        isOpen={confirmBulkDelete}
        onClose={() => !saving && setConfirmBulkDelete(false)}
        onConfirm={() => void hideSelectedProducts()}
        title={text(
          `ลบสินค้า ${selectedProductIds.length} รายการ?`,
          `Delete ${selectedProductIds.length} products?`,
        )}
        description={text(
          "ข้อมูลจะถูกลบถาวรและกู้คืนไม่ได้",
          "These products will be permanently deleted and cannot be recovered.",
        )}
        variant="warning"
        confirmText={
          saving
            ? text("กำลังลบ...", "Deleting...")
            : text("ลบสินค้า", "Delete products")
        }
        cancelText={text("ยกเลิก", "Cancel")}
      />
    </div>
  );
}

function FormSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-black/7 p-5">
      <h4 className="mb-4 font-bold">{title}</h4>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const isRequired = label.trim().endsWith("*");
  const labelText = isRequired ? label.trim().slice(0, -1).trim() : label;

  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-[#6f6f68]">
        {labelText}
        {isRequired && (
          <span className="ml-1 text-red-500" aria-hidden="true">
            *
          </span>
        )}
      </span>
      {children}
    </label>
  );
}
