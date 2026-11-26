-- Keep the existing RPC name for deployed clients, but only read issued coupons.
create or replace function public.grant_welcome_coupon(p_line_user_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_coupon public.customer_welcome_coupons%rowtype;
begin
  if nullif(trim(p_line_user_id), '') is null then
    raise exception 'LINE user is required';
  end if;

  select * into v_coupon
  from public.customer_welcome_coupons
  where line_user_id = trim(p_line_user_id);
  if not found then return null; end if;

  return jsonb_build_object(
    'code', v_coupon.code,
    'discountPercent', v_coupon.discount_percent,
    'maxDiscount', v_coupon.max_discount,
    'available', v_coupon.used_at is null,
    'usedAt', v_coupon.used_at
  );
end; $$;
