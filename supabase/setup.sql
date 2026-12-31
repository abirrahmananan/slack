create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  type text not null constraint products_type_check check (length(trim(type)) > 0),
  category text not null default '',
  price numeric(10, 2) not null check (price > 0),
  old_price numeric(10, 2),
  discount text,
  image text not null,
  stock integer not null default 0 check (stock >= 0),
  delivery_charge numeric(10, 2) not null default 60 check (delivery_charge >= 0),
  size_options jsonb not null default '[]'::jsonb,
  option_groups jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

do $$
declare
  product_type_constraint text;
begin
  select pg_get_constraintdef(oid)
    into product_type_constraint
    from pg_constraint
    where conrelid = 'public.products'::regclass
      and conname = 'products_type_check';

  if product_type_constraint is null then
    alter table public.products
      add constraint products_type_check check (length(trim(type)) > 0);
  elsif position('length' in lower(product_type_constraint)) = 0 then
    alter table public.products drop constraint products_type_check;
    alter table public.products
      add constraint products_type_check check (length(trim(type)) > 0);
  end if;
end;
$$;

update public.products
  set type = 'gadget'
  where type = 'wallet'
    and lower(trim(category)) in ('gadget', 'gadgets');

alter table public.products
  add column if not exists back_image text;

alter table public.products
  add column if not exists video text;

alter table public.products
  add column if not exists delivery_charge numeric(10, 2) not null default 60 check (delivery_charge >= 0);

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'products'
      and column_name = 'size_options'
  ) then
    alter table public.products
      add column size_options jsonb not null default '[]'::jsonb;
    update public.products
      set size_options = '["S", "M", "L", "XL", "XXL"]'::jsonb
      where type = 'shirt';
  end if;
  alter table public.products
    add column if not exists option_groups jsonb not null default '[]'::jsonb;
end;
$$;

create table if not exists public.store_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.site_settings (
  key text primary key,
  value text not null
);

create table if not exists public.meta_pixel_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  pixel_id text not null default '',
  capi_token text,
  test_event_code text,
  has_capi_token boolean generated always as (nullif(capi_token, '') is not null) stored,
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id text primary key,
  product_id uuid references public.products(id) on delete set null,
  customer_name text not null check (length(trim(customer_name)) > 0),
  phone text not null check (length(trim(phone)) > 0),
  address text not null check (length(trim(address)) > 0),
  product_name text not null check (length(trim(product_name)) > 0),
  product_image text,
  quantity integer not null check (quantity > 0),
  size text,
  selected_options jsonb not null default '{}'::jsonb,
  unit_price numeric(10, 2) not null check (unit_price > 0),
  delivery_charge numeric(10, 2) not null check (delivery_charge >= 0),
  total numeric(10, 2) not null check (total > 0),
  status text not null default 'Pending'
    check (status in ('Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.order_submissions (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  meta_event_id uuid not null default gen_random_uuid(),
  customer_name text not null check (length(trim(customer_name)) > 0),
  phone text not null check (length(trim(phone)) > 0),
  address text not null check (length(trim(address)) > 0),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total numeric(10, 2) not null check (total > 0),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'rejected')),
  fbp text,
  fbc text,
  client_user_agent text,
  client_ip_address inet,
  event_source_url text,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.meta_capi_events (
  submission_id uuid primary key references public.order_submissions(id) on delete cascade,
  event_id uuid not null,
  status text not null check (status in ('processing', 'sent', 'failed', 'indeterminate')),
  response jsonb,
  updated_at timestamptz not null default now()
);

alter table public.order_submissions
  add column if not exists meta_event_id uuid;
alter table public.order_submissions
  add column if not exists client_ip_address inet;
update public.order_submissions
  set meta_event_id = gen_random_uuid()
  where meta_event_id is null;
alter table public.order_submissions
  alter column meta_event_id set default gen_random_uuid(),
  alter column meta_event_id set not null;
create unique index if not exists order_submissions_meta_event_id_key
  on public.order_submissions(meta_event_id);

alter table public.meta_capi_events
  add column if not exists event_id uuid;
alter table public.meta_capi_events
  add column if not exists response jsonb;
update public.meta_capi_events as events
  set event_id = submissions.meta_event_id
  from public.order_submissions as submissions
  where events.submission_id = submissions.id
    and events.event_id is null;
alter table public.meta_capi_events
  alter column event_id set not null;
create unique index if not exists meta_capi_events_event_id_key
  on public.meta_capi_events(event_id);

alter table public.orders
  add column if not exists source_submission_id uuid references public.order_submissions(id);
alter table public.orders
  add column if not exists product_id uuid references public.products(id) on delete set null;
alter table public.orders
  add column if not exists selected_options jsonb not null default '{}'::jsonb;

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

create index if not exists order_submissions_status_created_at_idx
  on public.order_submissions(status, created_at);
create index if not exists order_submissions_phone_created_at_idx
  on public.order_submissions(phone, created_at);
create index if not exists orders_source_submission_id_idx
  on public.orders(source_submission_id);
create index if not exists orders_created_at_idx
  on public.orders(created_at desc);

alter table public.products enable row level security;
alter table public.store_admins enable row level security;
alter table public.site_settings enable row level security;
alter table public.meta_pixel_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_submissions enable row level security;
alter table public.meta_capi_events enable row level security;
grant select on public.products to anon, authenticated;
grant insert, update, delete on public.products to authenticated;
grant select on public.store_admins to authenticated;
grant select on public.site_settings to anon, authenticated;
grant insert, update on public.site_settings to authenticated;
revoke all on public.meta_pixel_settings from anon, authenticated;
grant select (id, enabled, pixel_id, test_event_code, has_capi_token) on public.meta_pixel_settings to authenticated;
grant insert (id, enabled, pixel_id, capi_token, test_event_code) on public.meta_pixel_settings to authenticated;
grant update (enabled, pixel_id, capi_token, test_event_code, updated_at) on public.meta_pixel_settings to authenticated;
revoke all on public.orders from anon, authenticated;
grant insert (
  id, customer_name, phone, address, product_name, product_image,
  quantity, size, unit_price, delivery_charge, total
) on public.orders to authenticated;
grant insert (source_submission_id) on public.orders to authenticated;
grant insert (product_id) on public.orders to authenticated;
grant select on public.orders to authenticated;
grant update (
  customer_name, phone, address, product_id, product_name, product_image,
  quantity, size, selected_options, unit_price, delivery_charge, total, status
) on public.orders to authenticated;
grant delete on public.orders to authenticated;
revoke all on public.order_submissions from anon, authenticated;
grant select on public.order_submissions to authenticated;
grant update (status, reviewed_by, reviewed_at) on public.order_submissions to authenticated;
revoke all on public.meta_capi_events from public, anon, authenticated;
grant select, insert, update on public.meta_capi_events to service_role;

drop policy if exists "Products are publicly readable" on public.products;
create policy "Products are publicly readable"
  on public.products for select
  to anon, authenticated
  using (true);

drop policy if exists "Store admins can insert products" on public.products;
create policy "Store admins can insert products"
  on public.products for insert
  to authenticated
  with check (
    exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can update products" on public.products;
create policy "Store admins can update products"
  on public.products for update
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()))
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can delete products" on public.products;
create policy "Store admins can delete products"
  on public.products for delete
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Users can read their own store admin record" on public.store_admins;
create policy "Users can read their own store admin record"
  on public.store_admins for select
  to authenticated
  using (user_id = auth.uid());

drop policy if exists "Site settings are publicly readable" on public.site_settings;
create policy "Site settings are publicly readable"
  on public.site_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Store admins can insert site settings" on public.site_settings;
create policy "Store admins can insert site settings"
  on public.site_settings for insert
  to authenticated
  with check (
    exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can update site settings" on public.site_settings;
create policy "Store admins can update site settings"
  on public.site_settings for update
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()))
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can read Meta Pixel settings" on public.meta_pixel_settings;
create policy "Store admins can read Meta Pixel settings"
  on public.meta_pixel_settings for select
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can insert Meta Pixel settings" on public.meta_pixel_settings;
create policy "Store admins can insert Meta Pixel settings"
  on public.meta_pixel_settings for insert
  to authenticated
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can update Meta Pixel settings" on public.meta_pixel_settings;
create policy "Store admins can update Meta Pixel settings"
  on public.meta_pixel_settings for update
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()))
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Customers can place orders" on public.orders;

drop policy if exists "Store admins can insert approved orders" on public.orders;
create policy "Store admins can insert approved orders"
  on public.orders for insert
  to authenticated
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can read orders" on public.orders;
create policy "Store admins can read orders"
  on public.orders for select
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can update order status" on public.orders;
drop policy if exists "Store admins can edit orders" on public.orders;
create policy "Store admins can edit orders"
  on public.orders for update
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()))
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can delete orders" on public.orders;
create policy "Store admins can delete orders"
  on public.orders for delete
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()));

create or replace function public.sync_order_product_stock()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  old_reserved boolean;
  new_reserved boolean;
  stock_delta integer;
  locked_product uuid;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'Cancelled' and old.product_id is not null then
      update public.products
        set stock = stock + old.quantity
        where id = old.product_id;
    end if;
    return old;
  end if;

  old_reserved := old.status <> 'Cancelled' and old.product_id is not null;
  new_reserved := new.status <> 'Cancelled' and new.product_id is not null;

  if old.product_id is not distinct from new.product_id then
    if old.product_id is not null then
      stock_delta := (case when old_reserved then old.quantity else 0 end)
        - (case when new_reserved then new.quantity else 0 end);
      if stock_delta <> 0 then
        update public.products
          set stock = stock + stock_delta
          where id = old.product_id
            and (stock_delta > 0 or stock >= -stock_delta);
        if not found then
          raise exception 'There is not enough stock for the updated order.';
        end if;
      end if;
    end if;
  else
    for locked_product in
      select product.id
        from public.products as product
        where product.id in (old.product_id, new.product_id)
        order by product.id
        for update
    loop
      null;
    end loop;

    if old_reserved then
      update public.products
        set stock = stock + old.quantity
        where id = old.product_id;
    end if;

    if new_reserved then
      update public.products
        set stock = stock - new.quantity
        where id = new.product_id and stock >= new.quantity;
      if not found then
        raise exception 'There is not enough stock for the updated order.';
      end if;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists sync_order_product_stock on public.orders;
create trigger sync_order_product_stock
  before update of product_id, quantity, status on public.orders
  for each row
  execute function public.sync_order_product_stock();

drop trigger if exists restore_order_stock_before_delete on public.orders;
create trigger restore_order_stock_before_delete
  before delete on public.orders
  for each row
  execute function public.sync_order_product_stock();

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

drop policy if exists "Store admins can read order submissions" on public.order_submissions;
create policy "Store admins can read order submissions"
  on public.order_submissions for select
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()));

drop policy if exists "Store admins can review order submissions" on public.order_submissions;
create policy "Store admins can review order submissions"
  on public.order_submissions for update
  to authenticated
  using (exists (select 1 from public.store_admins where user_id = auth.uid()))
  with check (exists (select 1 from public.store_admins where user_id = auth.uid()));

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

create or replace function public.reject_order_submission(p_submission_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  updated_count integer;
begin
  if not exists (select 1 from public.store_admins where user_id = auth.uid()) then
    raise exception 'Store admin access is required.';
  end if;

  update public.order_submissions
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now()
    where id = p_submission_id and status = 'pending_review';

  get diagnostics updated_count = row_count;
  if updated_count = 0 then
    raise exception 'Order request was not found or has already been reviewed.';
  end if;
end;
$$;

revoke all on function public.approve_order_submission(uuid) from public, anon;
grant execute on function public.approve_order_submission(uuid) to authenticated;
revoke all on function public.reject_order_submission(uuid) from public, anon;
grant execute on function public.reject_order_submission(uuid) to authenticated;
revoke all on function public.edit_order(text, text, text, text, uuid, integer, text, jsonb, numeric, numeric, text) from public, anon;
grant execute on function public.edit_order(text, text, text, text, uuid, integer, text, jsonb, numeric, numeric, text) to authenticated;

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = excluded.public;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-videos',
  'product-videos',
  true,
  6291456,
  array['video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Product images are publicly readable" on storage.objects;
create policy "Product images are publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-images');

drop policy if exists "Store admins can upload product images" on storage.objects;
create policy "Store admins can upload product images"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can update product images" on storage.objects;
create policy "Store admins can update product images"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  )
  with check (
    bucket_id = 'product-images'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can delete product images" on storage.objects;
create policy "Store admins can delete product images"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-images'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Product videos are publicly readable" on storage.objects;
create policy "Product videos are publicly readable"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'product-videos');

drop policy if exists "Store admins can upload product videos" on storage.objects;
create policy "Store admins can upload product videos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-videos'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can update product videos" on storage.objects;
create policy "Store admins can update product videos"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'product-videos'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  )
  with check (
    bucket_id = 'product-videos'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

drop policy if exists "Store admins can delete product videos" on storage.objects;
create policy "Store admins can delete product videos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'product-videos'
    and exists (select 1 from public.store_admins where user_id = auth.uid())
  );

insert into public.products (name, description, type, category, price, old_price, discount, image, stock)
select seed.name, seed.description, seed.type, seed.category, seed.price, seed.old_price, seed.discount, seed.image, seed.stock
from (values
  ('Naruto Shadow T-Shirt', 'Premium oversized T-shirt with Naruto-inspired artwork.', 'shirt', 'Anime', 850, 1050, '20% OFF', 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=700&q=80', 20),
  ('Demon Slayer T-Shirt', 'Unique anime artwork printed on premium cotton fabric.', 'shirt', 'Anime', 900, 1150, '22% OFF', 'https://images.unsplash.com/photo-1503341504253-dff4815485f1?auto=format&fit=crop&w=700&q=80', 20),
  ('Minimal Black T-Shirt', 'Clean and stylish oversized black T-shirt for daily wear.', 'shirt', 'Minimal', 750, 950, '20% OFF', 'https://images.unsplash.com/photo-1583743814966-8936f37f3846?auto=format&fit=crop&w=700&q=80', 20),
  ('Street Art T-Shirt', 'Bold streetwear design with premium quality fabric.', 'shirt', 'Streetwear', 850, 1100, '23% OFF', 'https://images.unsplash.com/photo-1562157873-818bc0726f68?auto=format&fit=crop&w=700&q=80', 20),
  ('Akatsuki Edition', 'Dark anime-inspired artwork for your streetwear style.', 'shirt', 'Anime', 950, 1200, '21% OFF', 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=700&q=80', 20),
  ('Oversized White Tee', 'Soft premium cotton oversized T-shirt with modern fit.', 'shirt', 'Oversized', 800, 1000, '20% OFF', 'https://images.unsplash.com/photo-1529139574466-a303027c1d8b?auto=format&fit=crop&w=700&q=80', 20),
  ('Samurai Edition', 'Japanese-inspired artwork with premium DTF print.', 'shirt', 'Anime', 900, 1150, '22% OFF', 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=700&q=80', 20),
  ('Urban Black Tee', 'Premium black streetwear T-shirt for everyday style.', 'shirt', 'Streetwear', 850, 1050, '20% OFF', 'https://images.unsplash.com/photo-1551488831-00ddcb6c6bd3?auto=format&fit=crop&w=700&q=80', 20),
  ('Premium Leather Wallet', 'Stylish and durable wallet with a premium design.', 'wallet', 'Wallet', 650, 850, null, 'https://images.unsplash.com/photo-1627123424574-724758594e93?auto=format&fit=crop&w=800&q=80', 20),
  ('Classic Black Wallet', 'A timeless black wallet made for everyday use.', 'wallet', 'Wallet', 750, 950, null, 'https://images.unsplash.com/photo-1601593346740-925612772716?auto=format&fit=crop&w=800&q=80', 20),
  ('Minimalist Wallet', 'A compact minimalist wallet with a clean profile.', 'wallet', 'Wallet', 550, 700, null, 'https://images.unsplash.com/photo-1625047509248-ec889cbff17f?auto=format&fit=crop&w=800&q=80', 20),
  ('Executive Leather Wallet', 'A refined leather wallet with a premium finish.', 'wallet', 'Wallet', 850, 1050, null, 'https://images.unsplash.com/photo-1611010344444-5f9e4d86a6e1?auto=format&fit=crop&w=800&q=80', 20)
) as seed(name, description, type, category, price, old_price, discount, image, stock)
where not exists (select 1 from public.products);

-- AI Sales Agent foundation
create table if not exists public.messenger_customers (
  id uuid primary key default gen_random_uuid(),
  messenger_psid text not null unique,
  name text,
  phone text,
  profile_picture_url text,
  first_interacted_at timestamptz not null default now(),
  last_interacted_at timestamptz not null default now()
);

create table if not exists public.messenger_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.messenger_customers(id) on delete cascade,
  handoff_status text not null default 'ai'
    check (handoff_status in ('ai', 'human')),
  unread_count integer not null default 0 check (unread_count >= 0),
  summary text,
  last_message text,
  last_interacted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (customer_id)
);

create table if not exists public.messenger_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.messenger_conversations(id) on delete cascade,
  customer_id uuid references public.messenger_customers(id) on delete set null,
  meta_message_id text unique,
  direction text not null check (direction in ('incoming', 'outgoing')),
  sender_type text not null check (sender_type in ('customer', 'ai', 'admin')),
  message_text text not null,
  delivery_status text not null default 'received',
  created_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1
      from pg_constraint
      where conname = 'messenger_messages_delivery_status_check'
        and conrelid = 'public.messenger_messages'::regclass
  ) then
    alter table public.messenger_messages
      add constraint messenger_messages_delivery_status_check
      check (delivery_status in ('received', 'sent', 'delivered', 'failed'));
  end if;
end;
$$;

create table if not exists public.ai_knowledge_base (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'General',
  question text not null,
  answer text not null,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_learning_candidates (
  id uuid primary key default gen_random_uuid(),
  category text not null default 'General',
  suggested_question text not null,
  suggested_answer text not null,
  source_conversation_ids uuid[] not null default '{}',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_agent_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default false,
  automatic_replies boolean not null default false,
  automatic_analysis boolean not null default false,
  response_language text not null default 'automatic',
  response_tone text not null default 'friendly',
  handoff_enabled boolean not null default true,
  context_limit integer not null default 12 check (context_limit between 1 and 50),
  updated_at timestamptz not null default now()
);

alter table public.ai_agent_settings
  alter column automatic_analysis set default false;

create table if not exists public.ai_activity_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  message text not null,
  conversation_id uuid references public.messenger_conversations(id) on delete set null,
  customer_id uuid references public.messenger_customers(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into public.ai_agent_settings (id)
values (1)
on conflict (id) do nothing;

create index if not exists messenger_messages_conversation_created_idx
  on public.messenger_messages(conversation_id, created_at desc);
create index if not exists messenger_messages_direction_created_idx
  on public.messenger_messages(direction, created_at desc);
create index if not exists messenger_conversations_handoff_idx
  on public.messenger_conversations(handoff_status, last_interacted_at desc);
create index if not exists ai_learning_candidates_status_idx
  on public.ai_learning_candidates(status, created_at desc);
create index if not exists ai_activity_logs_created_idx
  on public.ai_activity_logs(created_at desc);

alter table public.messenger_customers enable row level security;
alter table public.messenger_conversations enable row level security;
alter table public.messenger_messages enable row level security;
alter table public.ai_knowledge_base enable row level security;
alter table public.ai_learning_candidates enable row level security;
alter table public.ai_agent_settings enable row level security;
alter table public.ai_activity_logs enable row level security;

revoke all on public.messenger_customers from public, anon;
revoke all on public.messenger_conversations from public, anon;
revoke all on public.messenger_messages from public, anon;
revoke all on public.ai_knowledge_base from public, anon;
revoke all on public.ai_learning_candidates from public, anon;
revoke all on public.ai_agent_settings from public, anon;
revoke all on public.ai_activity_logs from public, anon;
grant select, insert, update, delete on public.messenger_customers to authenticated;
grant select, insert, update, delete on public.messenger_conversations to authenticated;
grant select, insert, update, delete on public.messenger_messages to authenticated;
grant select, insert, update, delete on public.ai_knowledge_base to authenticated;
grant select, insert, update, delete on public.ai_learning_candidates to authenticated;
grant select, insert, update, delete on public.ai_agent_settings to authenticated;
grant select, insert, update, delete on public.ai_activity_logs to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'messenger_customers',
    'messenger_conversations',
    'messenger_messages',
    'ai_knowledge_base',
    'ai_learning_candidates',
    'ai_agent_settings',
    'ai_activity_logs'
  ]
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      'Store admins can manage ' || table_name,
      table_name
    );
    execute format(
      'create policy %I on public.%I for all to authenticated using (exists (select 1 from public.store_admins where user_id = (select auth.uid()))) with check (exists (select 1 from public.store_admins where user_id = (select auth.uid())))',
      'Store admins can manage ' || table_name,
      table_name
    );
  end loop;
end;
$$;

create or replace function public.record_messenger_incoming_message(
  p_messenger_psid text,
  p_meta_message_id text,
  p_message_text text,
  p_created_at timestamptz
)
returns boolean
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid;
  v_conversation_id uuid;
  v_inserted_message_id uuid;
begin
  if p_messenger_psid is null
    or length(trim(p_messenger_psid)) = 0
    or length(p_messenger_psid) > 255
    or p_meta_message_id is null
    or length(trim(p_meta_message_id)) = 0
    or length(p_meta_message_id) > 512
    or p_message_text is null
    or length(trim(p_message_text)) = 0
    or length(p_message_text) > 20000
    or p_created_at is null then
    raise exception 'Invalid Messenger message data.';
  end if;

  insert into public.messenger_customers as existing_customer (
    messenger_psid,
    first_interacted_at,
    last_interacted_at
  )
  values (
    p_messenger_psid,
    p_created_at,
    p_created_at
  )
  on conflict (messenger_psid) do update
    set last_interacted_at = greatest(existing_customer.last_interacted_at, excluded.last_interacted_at)
  returning id into v_customer_id;

  insert into public.messenger_conversations as existing_conversation (
    customer_id,
    last_interacted_at
  )
  values (
    v_customer_id,
    p_created_at
  )
  on conflict (customer_id) do update
    set last_interacted_at = greatest(existing_conversation.last_interacted_at, excluded.last_interacted_at)
  returning id into v_conversation_id;

  insert into public.messenger_messages (
    conversation_id,
    customer_id,
    meta_message_id,
    direction,
    sender_type,
    message_text,
    delivery_status,
    created_at
  )
  values (
    v_conversation_id,
    v_customer_id,
    p_meta_message_id,
    'incoming',
    'customer',
    p_message_text,
    'received',
    p_created_at
  )
  on conflict (meta_message_id) do nothing
  returning id into v_inserted_message_id;

  if v_inserted_message_id is null then
    return false;
  end if;

  update public.messenger_conversations
    set unread_count = unread_count + 1,
        last_message = case
          when p_created_at >= last_interacted_at then left(p_message_text, 500)
          else last_message
        end,
        last_interacted_at = greatest(last_interacted_at, p_created_at)
    where id = v_conversation_id;

  insert into public.ai_activity_logs (
    event_type,
    message,
    conversation_id,
    customer_id,
    created_at
  )
  values (
    'message_received',
    'Received a Messenger message.',
    v_conversation_id,
    v_customer_id,
    p_created_at
  );

  return true;
end;
$$;

revoke all on function public.record_messenger_incoming_message(text, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_messenger_incoming_message(text, text, text, timestamptz)
  to service_role;

notify pgrst, 'reload schema';