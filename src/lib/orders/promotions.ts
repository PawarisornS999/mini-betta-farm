import { supabaseRest } from "@/lib/supabase/rest";

export type Promotion = {
  id: string;
  code: string;
  title: string;
  discountType: "percent" | "fixed";
  discountValue: number;
  maxDiscount: number | null;
  minSubtotal: number;
  startsAt: string;
  endsAt: string;
  totalLimit: number | null;
  perCustomerLimit: number;
  isActive: boolean;
  usedCount: number;
};

type Row = {
  id: string; code: string; title: string; discount_type: "percent" | "fixed";
  discount_value: number | string; max_discount: number | string | null;
  min_subtotal: number | string; starts_at: string; ends_at: string;
  total_limit: number | null; per_customer_limit: number; is_active: boolean;
  used_count?: number;
};

export function mapPromotion(row: Row): Promotion {
  return {
    id: row.id, code: row.code, title: row.title, discountType: row.discount_type,
    discountValue: Number(row.discount_value), maxDiscount: row.max_discount == null ? null : Number(row.max_discount),
    minSubtotal: Number(row.min_subtotal), startsAt: row.starts_at, endsAt: row.ends_at,
    totalLimit: row.total_limit, perCustomerLimit: row.per_customer_limit,
    isActive: row.is_active, usedCount: row.used_count ?? 0,
  };
}

export async function listPromotions(): Promise<Promotion[]> {
  const rows = await supabaseRest<Row[]>("promotion_codes_admin?select=*&order=starts_at.desc", { serviceRole: true, cache: "no-store" });
  return rows.map(mapPromotion);
}

export { validatePromotion, promotionDbBody } from "./promotion-validation";
