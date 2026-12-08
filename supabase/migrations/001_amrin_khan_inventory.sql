create table if not exists stores (
  id text primary key,
  name text not null,
  city text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  id uuid primary key,
  full_name text not null,
  role text not null check (role in ('OWNER_ADMIN', 'STORE_MANAGER', 'STORE_STAFF', 'WAREHOUSE')),
  store_id text references stores(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists variants (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  style_name text not null,
  category text not null default 'Festive',
  color text not null,
  size text not null check (size in ('XS', 'S', 'M', 'L', 'XL', 'OS')),
  mrp numeric(12, 2) not null check (mrp >= 0),
  hsn_code text not null default '6204',
  gst_percent numeric(5, 2) not null default 12,
  created_at timestamptz not null default now()
);

create table if not exists inventory (
  store_id text not null references stores(id) on delete cascade,
  variant_id uuid not null references variants(id) on delete cascade,
  available_qty integer not null default 0 check (available_qty >= 0),
  in_transit_qty integer not null default 0 check (in_transit_qty >= 0),
  updated_at timestamptz not null default now(),
  primary key (store_id, variant_id)
);

create table if not exists transfers (
  id uuid primary key default gen_random_uuid(),
  challan_no text not null unique,
  from_store_id text not null references stores(id),
  to_store_id text not null references stores(id),
  status text not null check (status in ('IN_TRANSIT', 'RECEIVED')),
  carrier text,
  dispatched_at timestamptz not null default now(),
  received_at timestamptz
);

create table if not exists transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references transfers(id) on delete cascade,
  variant_id uuid not null references variants(id),
  sent_qty integer not null check (sent_qty > 0),
  received_qty integer not null default 0 check (received_qty >= 0),
  discrepancy_note text
);

create table if not exists stock_movements (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  movement_type text not null check (
    movement_type in ('OPENING_STOCK', 'SALE', 'RETURN', 'TRANSFER_OUT', 'TRANSFER_IN')
  ),
  store_id text not null references stores(id),
  variant_id uuid not null references variants(id),
  delta_qty integer not null,
  reference_code text not null,
  actor_role text not null
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  transfer_id uuid references transfers(id) on delete set null,
  recipient_role text not null default 'OWNER_ADMIN',
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

insert into stores (id, name, city) values
  ('store-mum', 'Mumbai Studio', 'Mumbai'),
  ('store-del', 'Delhi Studio', 'New Delhi'),
  ('store-vad', 'Vadodara Boutique', 'Vadodara')
on conflict (id) do nothing;