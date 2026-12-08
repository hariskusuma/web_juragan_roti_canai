create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 80),
  description text not null check (char_length(trim(description)) between 3 and 240),
  price integer not null check (price between 1000 and 10000000),
  category text not null check (category in ('sweet', 'savory', 'addition', 'drink', 'dessert')),
  product_kind text not null default 'main' check (product_kind in ('main', 'side', 'addon', 'drink', 'dessert')),
  image_url text not null check (char_length(trim(image_url)) between 1 and 500),
  is_available boolean not null default true,
  is_featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)),
  customer_name text not null check (char_length(trim(customer_name)) between 2 and 80),
  phone text not null check (char_length(phone) between 8 and 24),
  delivery_type text not null check (delivery_type in ('pickup', 'delivery')),
  address text not null default '' check (char_length(address) <= 300),
  note text not null default '' check (char_length(note) <= 240),
  total bigint not null check (total > 0),
  payment_method text not null default 'manual' check (payment_method in ('manual', 'demo')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'paid', 'refunded')),
  status text not null default 'pending' check (status in ('pending', 'preparing', 'ready', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint delivery_requires_address check (delivery_type <> 'delivery' or char_length(trim(address)) > 0)
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (char_length(trim(product_name)) between 2 and 80),
  unit_price integer not null check (unit_price > 0),
  quantity integer not null check (quantity between 1 and 50),
  note text not null default '' check (char_length(note) <= 240),
  options jsonb not null default '{}'::jsonb,
  line_total integer generated always as (unit_price * quantity) stored
);

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  unique (order_id, product_id)
);

alter table public.orders
  add column if not exists payment_method text not null default 'manual'
  check (payment_method in ('manual', 'demo'));
alter table public.orders drop constraint if exists orders_payment_method_check;
alter table public.orders
  add constraint orders_payment_method_check
  check (payment_method in ('manual', 'demo'));
alter table public.orders
  add column if not exists payment_status text not null default 'unpaid'
  check (payment_status in ('unpaid', 'paid', 'refunded'));
alter table public.products
  add column if not exists product_kind text not null default 'main'
  check (product_kind in ('main', 'side', 'addon', 'drink', 'dessert'));
alter table public.products drop constraint if exists products_category_check;
alter table public.products
  add constraint products_category_check
  check (category in ('sweet', 'savory', 'addition', 'drink', 'dessert'));
alter table public.order_items
  add column if not exists options jsonb not null default '{}'::jsonb;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
before update on public.products
for each row execute function public.set_updated_at();

create or replace function public.mark_demo_order_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_method = 'manual' then
    new.payment_method := 'demo';
    new.payment_status := 'paid';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_mark_demo_paid on public.orders;
create trigger orders_mark_demo_paid
before insert on public.orders
for each row execute function public.mark_demo_order_paid();

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admins
    where user_id = (select auth.uid())
  );
$$;

drop function if exists public.create_order(text, text, text, text, text, jsonb);

create or replace function public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_delivery_type text,
  p_address text,
  p_note text,
  p_payment_method text,
  p_items jsonb
)
returns table (order_id uuid, order_code text, total bigint)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_option jsonb;
  v_product public.products%rowtype;
  v_option_product public.products%rowtype;
  v_product_id uuid;
  v_option_id uuid;
  v_side_product_id uuid;
  v_quantity integer;
  v_total bigint := 0;
  v_extra_total integer;
  v_unit_total integer;
  v_order public.orders%rowtype;
  v_phone text;
  v_item_count integer;
  v_item_snapshot jsonb := '[]'::jsonb;
  v_options jsonb;
  v_options_snapshot jsonb;
  v_addon_ids jsonb;
  v_addon_snapshot jsonb;
  v_seen_addons uuid[];
  v_line_note text;
  v_spice text;
  v_texture text;
  v_sweetness text;
begin
  if char_length(trim(coalesce(p_customer_name, ''))) not between 2 and 80 then
    raise exception 'Nama harus terdiri dari 2 sampai 80 karakter.';
  end if;

  v_phone := regexp_replace(trim(coalesce(p_customer_phone, '')), '[^0-9+]', '', 'g');
  if char_length(v_phone) not between 8 and 24 or v_phone !~ '^[0-9+]+$' then
    raise exception 'Nomor telepon tidak valid.';
  end if;

  if p_delivery_type not in ('pickup', 'delivery') then
    raise exception 'Jenis penerimaan pesanan tidak valid.';
  end if;
  if p_payment_method is distinct from 'manual' then
    raise exception 'Metode pembayaran belum tersedia.';
  end if;

  if p_delivery_type = 'delivery' and char_length(trim(coalesce(p_address, ''))) = 0 then
    raise exception 'Alamat diperlukan untuk delivery.';
  end if;
  if char_length(coalesce(p_address, '')) > 300 or char_length(coalesce(p_note, '')) > 240 then
    raise exception 'Alamat atau catatan terlalu panjang.';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Daftar produk tidak valid.';
  end if;
  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 20 then
    raise exception 'Jumlah baris pesanan tidak valid.';
  end if;

  for v_item in
    select value from jsonb_array_elements(p_items) as item(value)
  loop
    if coalesce(v_item->>'product_id', '') !~* '^[0-9a-f-]{36}$' then
      raise exception 'Produk dalam pesanan tidak valid.';
    end if;
    v_product_id := (v_item->>'product_id')::uuid;

    if coalesce(v_item->>'quantity', '') !~ '^[0-9]{1,2}$' then
      raise exception 'Jumlah produk tidak valid.';
    end if;
    v_quantity := (v_item->>'quantity')::integer;
    if v_quantity not between 1 and 50 then
      raise exception 'Jumlah produk harus antara 1 dan 50.';
    end if;

    select * into v_product
    from public.products
    where id = v_product_id and is_available = true;
    if not found then
      raise exception 'Salah satu produk sudah tidak tersedia.';
    end if;

    v_options := coalesce(v_item->'options', '{}'::jsonb);
    if jsonb_typeof(v_options) is distinct from 'object' then
      raise exception 'Pilihan modifikasi produk tidak valid.';
    end if;
    v_line_note := trim(coalesce(v_options->>'note', ''));
    if char_length(v_line_note) > 240 then
      raise exception 'Catatan menu maksimal 240 karakter.';
    end if;
    v_extra_total := 0;
    v_options_snapshot := '{}'::jsonb;
    v_addon_snapshot := '[]'::jsonb;
    v_seen_addons := array[]::uuid[];
    v_side_product_id := null;

    if v_product.product_kind = 'main' then
      v_spice := coalesce(v_options->>'spice_level', 'not_applicable');
      v_texture := coalesce(v_options->>'texture', 'standard');
      v_sweetness := coalesce(v_options->>'sweetness', 'not_applicable');
      if (v_product.category = 'savory' and v_spice not in ('mild', 'medium', 'hot'))
        or (v_product.category <> 'savory' and v_spice <> 'not_applicable') then
        raise exception 'Pilihan tingkat pedas tidak valid.';
      end if;
      if v_texture not in ('soft', 'standard', 'crispy') then
        raise exception 'Pilihan tekstur tidak valid.';
      end if;
      if (v_product.category = 'sweet' and v_sweetness not in ('regular', 'less_sweet'))
        or (v_product.category <> 'sweet' and v_sweetness <> 'not_applicable') then
        raise exception 'Pilihan tingkat manis tidak valid.';
      end if;
      v_options_snapshot := jsonb_build_object(
        'spice_level', v_spice,
        'texture', v_texture,
        'sweetness', v_sweetness
      );

      if nullif(v_options->>'side_product_id', '') is not null then
        if (v_options->>'side_product_id') !~* '^[0-9a-f-]{36}$' then
          raise exception 'Pilihan side dish tidak valid.';
        end if;
        v_side_product_id := (v_options->>'side_product_id')::uuid;
        select * into v_option_product
        from public.products
        where id = v_side_product_id and is_available = true
          and category = 'addition' and product_kind = 'side';
        if not found then
          raise exception 'Side dish tidak tersedia.';
        end if;
        v_extra_total := v_extra_total + v_option_product.price;
        v_options_snapshot := v_options_snapshot || jsonb_build_object(
          'side_dish', jsonb_build_object(
            'id', v_option_product.id,
            'name', v_option_product.name,
            'price', v_option_product.price
          )
        );
      end if;

      v_addon_ids := coalesce(v_options->'addon_product_ids', '[]'::jsonb);
      if jsonb_typeof(v_addon_ids) is distinct from 'array' then
        raise exception 'Daftar tambahan tidak valid.';
      end if;
      if jsonb_array_length(v_addon_ids) > 3 then
        raise exception 'Pilih maksimal tiga tambahan.';
      end if;
      for v_option in select value from jsonb_array_elements(v_addon_ids) as addon(value)
      loop
        if coalesce(v_option #>> '{}', '') !~* '^[0-9a-f-]{36}$' then
          raise exception 'Pilihan tambahan tidak valid.';
        end if;
        v_option_id := (v_option #>> '{}')::uuid;
        if v_option_id = any(v_seen_addons) then
          raise exception 'Pilihan tambahan tidak boleh duplikat.';
        end if;
        v_seen_addons := array_append(v_seen_addons, v_option_id);
        select * into v_option_product
        from public.products
        where id = v_option_id and is_available = true
          and category = 'addition' and product_kind = 'addon';
        if not found then
          raise exception 'Salah satu tambahan tidak tersedia.';
        end if;
        v_extra_total := v_extra_total + v_option_product.price;
        v_addon_snapshot := v_addon_snapshot || jsonb_build_array(jsonb_build_object(
          'id', v_option_product.id,
          'name', v_option_product.name,
          'price', v_option_product.price
        ));
      end loop;
      if v_addon_snapshot <> '[]'::jsonb then
        v_options_snapshot := v_options_snapshot || jsonb_build_object('additions', v_addon_snapshot);
      end if;
    elsif nullif(v_options->>'side_product_id', '') is not null
      or coalesce(v_options->'addon_product_ids', '[]'::jsonb) <> '[]'::jsonb then
      raise exception 'Modifikasi hanya tersedia untuk menu utama.';
    end if;

    v_unit_total := v_product.price + v_extra_total;
    v_total := v_total + (v_unit_total * v_quantity);
    v_item_snapshot := v_item_snapshot || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit_price', v_unit_total,
      'quantity', v_quantity,
      'note', v_line_note,
      'options', v_options_snapshot
    ));
  end loop;

  insert into public.orders (
    customer_name, phone, delivery_type, address, note, total, payment_method
  ) values (
    trim(p_customer_name),
    v_phone,
    p_delivery_type,
    case when p_delivery_type = 'delivery' then trim(p_address) else '' end,
    trim(coalesce(p_note, '')),
    v_total,
    p_payment_method
  )
  returning * into v_order;

  insert into public.order_items (
    order_id, product_id, product_name, unit_price, quantity, note, options
  )
  select
    v_order.id,
    (item.value->>'product_id')::uuid,
    item.value->>'product_name',
    (item.value->>'unit_price')::integer,
    (item.value->>'quantity')::integer,
    item.value->>'note',
    item.value->'options'
  from jsonb_array_elements(v_item_snapshot) as item(value);

  return query select v_order.id, v_order.order_code, v_order.total;
end;
$$;

create or replace function public.track_order(p_order_code text, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_code', orders.order_code,
    'status', orders.status,
    'payment_status', orders.payment_status,
    'payment_method', orders.payment_method,
    'delivery_type', orders.delivery_type,
    'total', orders.total,
    'created_at', orders.created_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', order_items.product_name,
        'product_id', order_items.product_id,
        'quantity', order_items.quantity,
        'unit_price', order_items.unit_price,
        'note', order_items.note,
        'options', order_items.options,
        'reviewed', exists (
          select 1
          from public.product_reviews
          where product_reviews.order_id = orders.id
            and product_reviews.product_id = order_items.product_id
        )
      ))
      from public.order_items
      where order_items.order_id = orders.id
    ), '[]'::jsonb)
  )
  from public.orders
  where upper(orders.order_code) = upper(trim(coalesce(p_order_code, '')))
    and orders.phone = regexp_replace(trim(coalesce(p_phone, '')), '[^0-9+]', '', 'g')
  limit 1;
$$;

create or replace function public.get_product_ratings()
returns table (product_id uuid, average_rating numeric, review_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    product_reviews.product_id,
    round(avg(product_reviews.rating)::numeric, 1),
    count(*)::bigint
  from public.product_reviews
  where product_reviews.is_visible = true
  group by product_reviews.product_id;
$$;

create or replace function public.submit_product_review(
  p_order_code text,
  p_phone text,
  p_product_id uuid,
  p_rating integer,
  p_comment text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_phone text;
  v_comment text;
begin
  v_phone := regexp_replace(trim(coalesce(p_phone, '')), '[^0-9+]', '', 'g');
  if char_length(v_phone) not between 8 and 24 or v_phone !~ '^[0-9+]+$' then
    raise exception 'Nomor telepon tidak valid.';
  end if;
  if p_rating not between 1 and 5 then
    raise exception 'Rating harus antara 1 dan 5.';
  end if;
  v_comment := trim(coalesce(p_comment, ''));
  if char_length(v_comment) > 500 then
    raise exception 'Ulasan maksimal 500 karakter.';
  end if;

  select * into v_order
  from public.orders
  where upper(order_code) = upper(trim(coalesce(p_order_code, '')))
    and phone = v_phone
    and status = 'completed';
  if not found then
    raise exception 'Ulasan hanya dapat dikirim setelah pesanan selesai dan data cocok.';
  end if;
  if not exists (
    select 1 from public.order_items
    where order_items.order_id = v_order.id
      and order_items.product_id = p_product_id
  ) then
    raise exception 'Menu ini tidak tercatat pada pesanan tersebut.';
  end if;
  if exists (
    select 1 from public.product_reviews
    where product_reviews.order_id = v_order.id
      and product_reviews.product_id = p_product_id
  ) then
    raise exception 'Menu ini sudah diulas untuk pesanan tersebut.';
  end if;

  insert into public.product_reviews (order_id, product_id, rating, comment)
  values (v_order.id, p_product_id, p_rating, v_comment);
end;
$$;

alter table public.products enable row level security;
alter table public.admins enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.product_reviews enable row level security;

drop policy if exists "Public can read available products" on public.products;
create policy "Public can read available products"
on public.products for select
to anon, authenticated
using (is_available = true or (select public.is_admin()));

drop policy if exists "Admins can insert products" on public.products;
create policy "Admins can insert products"
on public.products for insert
to authenticated
with check ((select public.is_admin()));

drop policy if exists "Admins can update products" on public.products;
create policy "Admins can update products"
on public.products for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products"
on public.products for delete
to authenticated
using ((select public.is_admin()));

drop policy if exists "Admins can read orders" on public.orders;
create policy "Admins can read orders"
on public.orders for select
to authenticated
using ((select public.is_admin()));

drop policy if exists "Admins can update order status" on public.orders;
create policy "Admins can update order status"
on public.orders for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

drop policy if exists "Admins can read order items" on public.order_items;
create policy "Admins can read order items"
on public.order_items for select
to authenticated
using ((select public.is_admin()));

drop policy if exists "Admins can read product reviews" on public.product_reviews;
create policy "Admins can read product reviews"
on public.product_reviews for select
to authenticated
using ((select public.is_admin()));

drop policy if exists "Admins can update product review visibility" on public.product_reviews;
create policy "Admins can update product review visibility"
on public.product_reviews for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

revoke all on table public.admins from public, anon, authenticated;
revoke all on table public.orders from public, anon, authenticated;
revoke all on table public.order_items from public, anon, authenticated;
revoke all on table public.products from public, anon, authenticated;
revoke all on table public.product_reviews from public, anon, authenticated;

grant select on table public.products to anon, authenticated;
grant insert, delete on table public.products to authenticated;
grant update (name, description, price, category, product_kind, image_url, is_available, is_featured)
on table public.products to authenticated;
grant select on table public.orders to authenticated;
grant update (status, payment_status) on table public.orders to authenticated;
grant select on table public.order_items to authenticated;
grant select on table public.product_reviews to authenticated;
grant update (is_visible) on table public.product_reviews to authenticated;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

revoke all on function public.create_order(text, text, text, text, text, text, jsonb) from public;
grant execute on function public.create_order(text, text, text, text, text, text, jsonb) to anon, authenticated;

revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

revoke all on function public.get_product_ratings() from public;
grant execute on function public.get_product_ratings() to anon, authenticated;

revoke all on function public.submit_product_review(text, text, uuid, integer, text) from public;
grant execute on function public.submit_product_review(text, text, uuid, integer, text) to anon, authenticated;

insert into public.products (
  id, name, description, price, category, product_kind, image_url, is_available, is_featured
) values
  ('b0000000-0000-4000-8000-000000000001', 'Canai Original', 'Lapis renyah, lembut di tengah. Teman terbaik kuah kari.', 12000, 'savory', 'main', 'assets/images/menu-placeholder.svg', true, true),
  ('b0000000-0000-4000-8000-000000000002', 'Canai Cokelat', 'Cokelat leleh di atas canai hangat. Manisnya pas.', 16000, 'sweet', 'main', 'assets/images/menu-placeholder.svg', true, true),
  ('b0000000-0000-4000-8000-000000000003', 'Canai Keju Susu', 'Keju gurih, susu kental, dan pinggiran yang garing.', 18000, 'sweet', 'main', 'assets/images/menu-placeholder.svg', true, false),
  ('b0000000-0000-4000-8000-000000000004', 'Canai Kari Ayam', 'Canai hangat dengan kari ayam kaya rempah.', 22000, 'savory', 'main', 'assets/images/menu-placeholder.svg', true, true),
  ('b0000000-0000-4000-8000-000000000005', 'Canai Telur Bawang', 'Telur, daun bawang, dan sambal rumahan.', 18000, 'savory', 'main', 'assets/images/menu-placeholder.svg', true, false),
  ('b0000000-0000-4000-8000-000000000006', 'Canai Rendang', 'Rendang gurih dengan rempah yang dimasak perlahan.', 26000, 'savory', 'main', 'assets/images/menu-placeholder.svg', true, true),
  ('b0000000-0000-4000-8000-000000000007', 'Canai Madu', 'Manis lembut dengan madu dan sedikit mentega.', 15000, 'sweet', 'main', 'assets/images/menu-placeholder.svg', true, false),
  ('b0000000-0000-4000-8000-000000000008', 'Canai Susu', 'Susu kental manis di atas canai yang baru diangkat.', 15000, 'sweet', 'main', 'assets/images/menu-placeholder.svg', true, false)
on conflict (id) do nothing;
