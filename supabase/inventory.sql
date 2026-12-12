-- Elisha: stock snapshots for the Inventory tab. Safe to run more than once.
create table if not exists inventory_items (
  id bigint generated always as identity primary key,
  snapshot_date date not null,
  item_code text not null,
  product_name text,
  warehouse text,
  location text,
  batch text,
  physical numeric default 0,
  total_available numeric default 0,
  on_order numeric default 0,
  ordered_total numeric default 0,
  source text,
  created_at timestamptz not null default now()
);
create index if not exists inventory_items_snap_idx on inventory_items (snapshot_date, item_code);
alter table inventory_items enable row level security;
