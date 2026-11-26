alter table public.products
  add column if not exists created_by_admin_id uuid
  references public.admin_users(id) on delete set null;

create index if not exists products_created_by_admin_id_idx
  on public.products (created_by_admin_id);

-- Existing products remain unassigned and can only be managed by an Owner.
drop function if exists public.admin_adjust_inventory(text, integer, text, text);

create or replace function public.admin_adjust_inventory(
  p_product_id text,
  p_delta integer,
  p_reason text,
  p_admin_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product public.products%rowtype;
  v_new_stock integer;
  v_admin_name text;
  v_is_owner boolean;
begin
  select username, is_owner into v_admin_name, v_is_owner
  from public.admin_users
  where id = p_admin_id and is_active;
  if not found then raise exception 'Product access forbidden'; end if;

  if p_delta = 0 then raise exception 'Adjustment cannot be zero'; end if;
  select * into v_product from public.products where id = p_product_id for update;
  if not found then raise exception 'Product not found'; end if;
  if not v_is_owner and v_product.created_by_admin_id is distinct from p_admin_id then
    raise exception 'Product access forbidden';
  end if;

  v_new_stock := v_product.stock_qty + p_delta;
  if v_new_stock < 0 then raise exception 'Stock cannot be negative'; end if;
  if v_new_stock < v_product.reserved_qty then raise exception 'Stock cannot be below reserved quantity'; end if;

  update public.products
  set stock_qty = v_new_stock,
      stock_status = case
        when v_new_stock = 0 then 'out_of_stock'
        when v_new_stock <= 3 then 'low_stock'
        else 'in_stock'
      end,
      admin_status = case
        when admin_status in ('hidden', 'draft') then admin_status
        when v_new_stock = 0 then 'sold'
        when reserved_qty = v_new_stock and v_new_stock > 0 then 'reserved'
        else 'available'
      end,
      published = case
        when admin_status in ('hidden', 'draft') then false
        when v_new_stock = 0 then false
        else true
      end
  where id = p_product_id
  returning * into v_product;

  insert into public.inventory_logs (product_id, change_qty, reason)
  values (p_product_id, p_delta, coalesce(nullif(trim(p_reason), ''), 'admin_adjustment'));

  insert into public.activity_logs (admin_name, action, resource_type, resource_id, details)
  values (v_admin_name, 'inventory.adjust', 'product', p_product_id,
    jsonb_build_object('delta', p_delta, 'reason', p_reason, 'newStock', v_new_stock));

  return jsonb_build_object(
    'id', v_product.id,
    'stockQty', v_product.stock_qty,
    'stockStatus', v_product.stock_status,
    'adminStatus', v_product.admin_status
  );
end;
$$;

revoke all on function public.admin_adjust_inventory(text, integer, text, uuid) from public;
grant execute on function public.admin_adjust_inventory(text, integer, text, uuid) to service_role;
notify pgrst, 'reload schema';
