-- Public promotion rules are stored separately from the existing welcome coupon.
create table public.promotion_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$' and code <> 'BETTA50'),
  title text not null check (char_length(trim(title)) between 1 and 100),
  discount_type text not null check (discount_type in ('percent', 'fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  max_discount numeric(12,2) check (max_discount > 0),
  min_subtotal numeric(12,2) not null default 0 check (min_subtotal >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  total_limit integer check (total_limit > 0),
  per_customer_limit integer not null default 1 check (per_customer_limit > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotion_dates_check check (ends_at > starts_at),
  constraint promotion_percent_check check (discount_type <> 'percent' or discount_value <= 100)
);
create index promotion_codes_active_dates_idx on public.promotion_codes(is_active, starts_at, ends_at);

alter table public.orders add column promotion_code text;
create table public.promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotion_codes(id) on delete restrict,
  order_id uuid not null unique references public.orders(id) on delete restrict,
  line_user_id text not null,
  redeemed_at timestamptz not null default now(),
  released_at timestamptz
);
create index promotion_redemptions_limit_idx on public.promotion_redemptions(promotion_id, line_user_id) where released_at is null;
alter table public.promotion_codes enable row level security;
alter table public.promotion_redemptions enable row level security;
revoke all on public.promotion_codes, public.promotion_redemptions from public, anon, authenticated;
grant select, insert, update on public.promotion_codes, public.promotion_redemptions to service_role;
create view public.promotion_codes_admin as
select p.*, count(r.id)::integer as used_count
from public.promotion_codes p
left join public.promotion_redemptions r on r.promotion_id = p.id and r.released_at is null
group by p.id;
revoke all on public.promotion_codes_admin from public, anon, authenticated;
grant select on public.promotion_codes_admin to service_role;

-- Accept product IDs only; never trust browser prices. A quote is advisory and checkout rechecks everything.
create or replace function public.quote_promotions(p_items jsonb, p_line_user_id text, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_line record;
  v_product public.products%rowtype;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_subtotal numeric(12,2) := 0;
  v_shipping numeric(12,2) := 80;
  v_code text := nullif(upper(trim(p_code)), '');
  v_codes jsonb;
  v_selected jsonb;
begin
  if nullif(trim(p_line_user_id), '') is null then raise exception 'LINE user is required'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;
  if exists (select 1 from jsonb_array_elements(p_items) as entry(item)
    where jsonb_typeof(item) <> 'object' or item->>'productId' is null
      or coalesce(item->>'quantity', '') !~ '^[1-9][0-9]*$') then
    raise exception 'Invalid order items';
  end if;
  for v_line in select item->>'productId' as product_id,
    sum((item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) as entry(item) group by item->>'productId'
  loop
    select * into v_product from public.products where id = v_line.product_id
      and published = true and admin_status = 'available';
    if not found or v_product.stock_qty < v_line.quantity then
      raise exception 'Product unavailable: %', v_line.product_id;
    end if;
    v_subtotal := v_subtotal + (case when v_product.sale_price is not null
      and v_product.sale_start_date <= v_today and v_product.sale_end_date >= v_today
      then v_product.sale_price else v_product.price end) * v_line.quantity;
  end loop;
  select coalesce(jsonb_agg(entry order by entry->>'startsAt', entry->>'code'), '[]'::jsonb)
  into v_codes from (
    select jsonb_build_object(
      'code', p.code, 'title', p.title, 'discountType', p.discount_type,
      'discountValue', p.discount_value, 'maxDiscount', p.max_discount,
      'minSubtotal', p.min_subtotal, 'startsAt', p.starts_at, 'endsAt', p.ends_at,
      'eligible', v_subtotal >= p.min_subtotal and
        (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id
          and r.line_user_id = trim(p_line_user_id) and r.released_at is null) < p.per_customer_limit,
      'discount', case when v_subtotal >= p.min_subtotal and
        (select count(*) from public.promotion_redemptions r where r.promotion_id = p.id
          and r.line_user_id = trim(p_line_user_id) and r.released_at is null) < p.per_customer_limit
        then least(case when p.discount_type = 'percent'
          then round(v_subtotal * p.discount_value / 100, 2) else p.discount_value end,
          coalesce(p.max_discount, v_subtotal), v_subtotal) else 0 end
    ) as entry
    from public.promotion_codes p
    where p.is_active and now() >= p.starts_at and now() < p.ends_at
      and (p.total_limit is null or (select count(*) from public.promotion_redemptions r
        where r.promotion_id = p.id and r.released_at is null) < p.total_limit)
  ) listed;
  if v_code is not null then
    select value into v_selected from jsonb_array_elements(v_codes) value where value->>'code' = v_code;
    if v_selected is null then raise exception 'Promotion code is unavailable'; end if;
  end if;
  select shipping_fee into v_shipping from public.store_settings where id = 'default';
  return jsonb_build_object('subtotal', v_subtotal, 'shippingFee', coalesce(v_shipping, 80), 'codes', v_codes, 'selected', v_selected);
end; $$;
revoke all on function public.quote_promotions(jsonb,text,text) from public, anon, authenticated;
grant execute on function public.quote_promotions(jsonb,text,text) to service_role;

-- A row lock on promotion_codes in place_order serializes quota checks and redemption.
drop function if exists public.place_order(text,text,text,text,jsonb,text,boolean);

create or replace function public.place_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_notes text,
  p_items jsonb,
  p_line_user_id text,
  p_use_welcome_coupon boolean,
  p_promotion_code text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_line record;
  v_product public.products%rowtype;
  v_item_price numeric(12,2);
  v_total numeric(12,2) := 0;
  v_discount numeric(12,2) := 0;
  v_shipping numeric(12,2) := 80;
  v_today date := (now() at time zone 'Asia/Bangkok')::date;
  v_coupon public.customer_welcome_coupons%rowtype;
  v_promotion public.promotion_codes%rowtype;
  v_code text := nullif(upper(trim(p_promotion_code)), '');
begin
  if nullif(trim(p_customer_name), '') is null or nullif(trim(p_customer_phone), '') is null then
    raise exception 'Customer name and phone are required';
  end if;
  if nullif(trim(p_line_user_id), '') is null then
    raise exception 'LINE user is required';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) as entry(item)
    where jsonb_typeof(item) <> 'object'
      or item->>'productId' is null
      or coalesce(item->>'quantity', '') !~ '^[1-9][0-9]*$'
  ) then raise exception 'Invalid order items'; end if;

  for v_line in
    select item->>'productId' as product_id,
      sum((item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) as entry(item)
    group by item->>'productId' order by item->>'productId'
  loop
    select * into v_product from public.products
    where id = v_line.product_id and published = true and admin_status = 'available'
    for update;
    if not found then raise exception 'Product unavailable: %', v_line.product_id; end if;
    if v_product.stock_qty < v_line.quantity then
      raise exception 'Insufficient stock for %', v_product.name;
    end if;
    v_item_price := case
      when v_product.sale_price is not null
        and v_product.sale_start_date <= v_today
        and v_product.sale_end_date >= v_today
      then v_product.sale_price else v_product.price end;
    v_total := v_total + v_item_price * v_line.quantity;
  end loop;

  if v_code is not null and coalesce(p_use_welcome_coupon, false) then
    raise exception 'Choose one discount';
  end if;
  if v_code is not null then
    select * into v_promotion from public.promotion_codes where code = v_code for update;
    if not found or not v_promotion.is_active or now() < v_promotion.starts_at
       or now() >= v_promotion.ends_at then raise exception 'Promotion code is unavailable'; end if;
    if v_total < v_promotion.min_subtotal then raise exception 'Minimum order amount not met'; end if;
    if v_promotion.total_limit is not null and
       (select count(*) from public.promotion_redemptions
        where promotion_id = v_promotion.id and released_at is null) >= v_promotion.total_limit
    then raise exception 'Promotion code limit reached'; end if;
    if (select count(*) from public.promotion_redemptions
        where promotion_id = v_promotion.id and line_user_id = trim(p_line_user_id)
          and released_at is null) >= v_promotion.per_customer_limit
    then raise exception 'Promotion code customer limit reached'; end if;
    v_discount := least(
      case when v_promotion.discount_type = 'percent'
        then round(v_total * v_promotion.discount_value / 100, 2)
        else v_promotion.discount_value end,
      coalesce(v_promotion.max_discount, v_total), v_total
    );
  end if;

  if coalesce(p_use_welcome_coupon, false) then
    select * into v_coupon from public.customer_welcome_coupons
    where line_user_id = trim(p_line_user_id) and used_at is null
    for update;
    if not found then raise exception 'Welcome coupon is unavailable'; end if;
    v_discount := least(
      round(v_total * v_coupon.discount_percent / 100, 2),
      v_coupon.max_discount
    );
  end if;

  select shipping_fee into v_shipping
  from public.store_settings where id = 'default';
  v_shipping := coalesce(v_shipping, 80);

  insert into public.orders
    (customer_name, customer_phone, customer_address, notes, subtotal, shipping_fee,
     discount, shipping_quoted, total_price, payment_status, reservation_expires_at, line_user_id, promotion_code)
  values
    (trim(p_customer_name), trim(p_customer_phone), nullif(trim(p_customer_address), ''),
     nullif(trim(p_notes), ''), v_total, v_shipping, v_discount, true,
     v_total + v_shipping - v_discount, 'awaiting_slip', now() + interval '24 hours',
     trim(p_line_user_id), v_code)
  returning * into v_order;

  for v_line in
    select item->>'productId' as product_id,
      sum((item->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(p_items) as entry(item)
    group by item->>'productId' order by item->>'productId'
  loop
    select * into v_product from public.products where id = v_line.product_id;
    v_item_price := case
      when v_product.sale_price is not null
        and v_product.sale_start_date <= v_today
        and v_product.sale_end_date >= v_today
      then v_product.sale_price else v_product.price end;
    insert into public.order_items (order_id, product_id, product_name, price, quantity)
    values (v_order.id, v_product.id, v_product.name, v_item_price, v_line.quantity);
    update public.products set
      stock_qty = stock_qty - v_line.quantity,
      stock_status = case when stock_qty - v_line.quantity = 0 then 'out_of_stock'
                          when stock_qty - v_line.quantity <= 3 then 'low_stock' else 'in_stock' end,
      admin_status = case when stock_qty - v_line.quantity = 0 then 'reserved' else admin_status end,
      published = case when stock_qty - v_line.quantity = 0 then false else published end
    where id = v_product.id;
    insert into public.inventory_logs (product_id, order_id, change_qty, reason)
    values (v_product.id, v_order.id, -v_line.quantity, 'order_reserved');
  end loop;

  if v_code is not null then
    insert into public.promotion_redemptions(promotion_id, order_id, line_user_id)
    values (v_promotion.id, v_order.id, trim(p_line_user_id));
  end if;

  if coalesce(p_use_welcome_coupon, false) and v_discount > 0 then
    update public.customer_welcome_coupons
    set used_at = now(), order_id = v_order.id
    where line_user_id = trim(p_line_user_id);
  end if;

  return jsonb_build_object(
    'id', v_order.id,
    'customerToken', v_order.customer_token,
    'customerName', v_order.customer_name,
    'customerPhone', v_order.customer_phone,
    'customerAddress', v_order.customer_address,
    'notes', v_order.notes,
    'subtotal', v_total,
    'shippingFee', v_shipping,
    'discount', v_discount,
    'promotionCode', v_code,
    'shippingQuoted', true,
    'totalPrice', v_order.total_price,
    'paymentStatus', 'awaiting_slip',
    'status', v_order.status,
    'createdAt', v_order.created_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', oi.id,
        'productId', oi.product_id,
        'productName', oi.product_name,
        'price', oi.price,
        'quantity', oi.quantity,
        'product', jsonb_build_object(
          'id', oi.product_id,
          'name', oi.product_name,
          'price', oi.price,
          'images', coalesce(p.images, '{}')
        )
      )), '[]'::jsonb)
      from public.order_items oi
      left join public.products p on p.id = oi.product_id
      where oi.order_id = v_order.id
    )
  );
end; $$;


revoke all on function public.place_order(text,text,text,text,jsonb,text,boolean,text) from public, anon, authenticated;
grant execute on function public.place_order(text,text,text,text,jsonb,text,boolean,text) to service_role;

-- Cancellation paths (customer, admin, expiry) all pass through an order status update.
create or replace function public.release_cancelled_promotion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
    and old.payment_status not in ('paid', 'refunded') then
    update public.promotion_redemptions set released_at = now()
    where order_id = new.id and released_at is null;
  end if;
  return new;
end; $$;
create trigger orders_release_cancelled_promotion after update of status on public.orders
for each row execute function public.release_cancelled_promotion();

notify pgrst, 'reload schema';
