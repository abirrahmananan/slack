alter table public.products
  add column if not exists size_options jsonb not null default '[]'::jsonb;
alter table public.products
  add column if not exists option_groups jsonb not null default '[]'::jsonb;
update public.products
  set size_options = '["S", "M", "L", "XL", "XXL"]'::jsonb
  where type = 'shirt' and size_options = '[]'::jsonb;

alter table public.orders
  add column if not exists selected_options jsonb not null default '{}'::jsonb;
grant update (selected_options) on public.orders to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_size_options_array_check'
  ) then
    alter table public.products
      add constraint products_size_options_array_check check (jsonb_typeof(size_options) = 'array');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_option_groups_array_check'
  ) then
    alter table public.products
      add constraint products_option_groups_array_check check (jsonb_typeof(option_groups) = 'array');
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_selected_options_object_check'
  ) then
    alter table public.orders
      add constraint orders_selected_options_object_check check (jsonb_typeof(selected_options) = 'object');
  end if;
end;
$$;

drop function if exists public.edit_order(text, text, text, text, uuid, integer, text, numeric, numeric, text);
create or replace function public.edit_order(
  p_order_id text,
  p_customer_name text,
  p_phone text,
  p_address text,
  p_product_id uuid,
  p_quantity integer,
  p_size text,
  p_selected_options jsonb,
  p_unit_price numeric,
  p_delivery_charge numeric,
  p_status text
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  current_order public.orders%rowtype;
  selected_product public.products%rowtype;
  normalized_size text := nullif(trim(p_size), '');
  normalized_options jsonb := coalesce(p_selected_options, '{}'::jsonb);
  requested_option record;
  option_value text;
  next_product_name text;
  next_product_image text;
begin
  if not exists (select 1 from public.store_admins where user_id = auth.uid()) then
    raise exception 'Store admin access is required.';
  end if;

  if p_customer_name is null or length(trim(p_customer_name)) < 2 or length(p_customer_name) > 100
    or p_phone is null or length(trim(p_phone)) < 5 or length(p_phone) > 40
    or p_address is null or length(trim(p_address)) < 5 or length(p_address) > 500 then
    raise exception 'Enter a valid customer name, phone number, and address.';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000
    or p_unit_price is null or p_unit_price <= 0 or p_unit_price > 99999999
    or p_delivery_charge is null or p_delivery_charge < 0 or p_delivery_charge > 99999999
    or round(p_unit_price * p_quantity + p_delivery_charge, 2) > 99999999.99 then
    raise exception 'Enter a valid quantity, unit price, and delivery charge.';
  end if;
  if p_status is null or p_status not in ('Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled') then
    raise exception 'Order status is invalid.';
  end if;

  select *
    into current_order
    from public.orders
    where id = p_order_id
    for update;
  if not found then
    raise exception 'Order was not found.';
  end if;
  if current_order.product_id is not null and p_product_id is null then
    raise exception 'A linked product cannot be removed from an order.';
  end if;

  if p_product_id is not null then
    select *
      into selected_product
      from public.products
      where id = p_product_id;
    if not found then
      raise exception 'Selected product was not found.';
    end if;
    if jsonb_array_length(selected_product.size_options) > 0
      and (normalized_size is null or not (selected_product.size_options @> jsonb_build_array(normalized_size))) then
      raise exception 'Select a valid size for this product.';
    end if;
    if jsonb_array_length(selected_product.size_options) = 0 and normalized_size is not null then
      raise exception 'This product does not use a size.';
    end if;
    if jsonb_typeof(normalized_options) <> 'object'
      or jsonb_object_length(normalized_options) <> jsonb_array_length(selected_product.option_groups) then
      raise exception 'Select all valid choices for this product.';
    end if;
    for requested_option in
      select group_value->>'name' as option_name, group_value->'values' as option_values
      from jsonb_array_elements(selected_product.option_groups) as groups(group_value)
    loop
      option_value := normalized_options->>requested_option.option_name;
      if option_value is null
        or not (requested_option.option_values @> jsonb_build_array(option_value)) then
        raise exception 'Select all valid choices for this product.';
      end if;
    end loop;
    next_product_name := selected_product.name;
    next_product_image := selected_product.image;
  else
    if normalized_size is not null and length(normalized_size) > 80 then
      raise exception 'Order size is invalid.';
    end if;
    next_product_name := current_order.product_name;
    next_product_image := current_order.product_image;
  end if;

  update public.orders
    set customer_name = trim(p_customer_name),
      phone = trim(p_phone),
      address = trim(p_address),
      product_id = p_product_id,
      product_name = next_product_name,
      product_image = next_product_image,
      quantity = p_quantity,
      size = normalized_size,
      selected_options = normalized_options,
      unit_price = round(p_unit_price, 2),
      delivery_charge = round(p_delivery_charge, 2),
      total = round(p_unit_price * p_quantity + p_delivery_charge, 2),
      status = p_status
    where id = p_order_id;
end;
$$;

revoke all on function public.edit_order(text, text, text, text, uuid, integer, text, jsonb, numeric, numeric, text) from public, anon;
grant execute on function public.edit_order(text, text, text, text, uuid, integer, text, jsonb, numeric, numeric, text) to authenticated;

create or replace function public.approve_order_submission(p_submission_id uuid)
returns table (
  submission_id uuid,
  order_ids text[],
  fbp text,
  fbc text,
  client_user_agent text,
  event_source_url text
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  submission public.order_submissions%rowtype;
  created_order_ids text[];
  requested_product record;
begin
  if not exists (select 1 from public.store_admins where user_id = auth.uid()) then
    raise exception 'Store admin access is required.';
  end if;

  select *
    into submission
    from public.order_submissions
    where id = p_submission_id and status = 'pending_review'
    for update;

  if not found then
    raise exception 'Order request was not found or has already been reviewed.';
  end if;

  for requested_product in
    select
      (line.value->>'product_id')::uuid as product_id,
      sum((line.value->>'quantity')::integer)::integer as quantity
    from jsonb_array_elements(submission.items) as line(value)
    group by (line.value->>'product_id')::uuid
    order by (line.value->>'product_id')::uuid
  loop
    update public.products
      set stock = stock - requested_product.quantity
      where id = requested_product.product_id
        and stock >= requested_product.quantity;
    if not found then
      raise exception 'A product no longer has enough stock to approve this request.';
    end if;
  end loop;

  with inserted_orders as (
    insert into public.orders (
      id, product_id, customer_name, phone, address, product_name, product_image,
      quantity, size, selected_options, unit_price, delivery_charge, total, source_submission_id
    )
    select
      'ORD-' || gen_random_uuid()::text,
      (line.value->>'product_id')::uuid,
      submission.customer_name,
      submission.phone,
      submission.address,
      line.value->>'product_name',
      line.value->>'product_image',
      (line.value->>'quantity')::integer,
      nullif(line.value->>'size', ''),
      coalesce(line.value->'selected_options', '{}'::jsonb),
      (line.value->>'unit_price')::numeric,
      (line.value->>'delivery_charge')::numeric,
      (line.value->>'total')::numeric,
      submission.id
    from jsonb_array_elements(submission.items) as line(value)
    returning id
  )
  select array_agg(inserted_orders.id)
    into created_order_ids
    from inserted_orders;

  update public.order_submissions
    set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
    where id = submission.id;

  return query
    select submission.id, created_order_ids, submission.fbp, submission.fbc,
      submission.client_user_agent, submission.event_source_url;
end;
$$;