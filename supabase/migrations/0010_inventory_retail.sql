-- =============================================================================
-- SalonMS — Phase 3 (P0): retail products, inventory & combined POS
-- Run AFTER 0001..0009.
-- =============================================================================
-- Adds:
--   * products — a retail/back-bar catalogue (prices GST-INCLUSIVE, like services)
--   * stock_movements — an auditable inventory ledger (purchase/sale/adjustment…)
--   * invoice_items.product_id — so a bill can mix services and retail goods
--   * apply_stock_movement() — atomic, branch-authorised stock change + ledger row
-- =============================================================================

create type stock_reason as enum ('purchase', 'sale', 'adjustment', 'return', 'consumption');

-- -----------------------------------------------------------------------------
-- Products. Retail goods sold at POS (is_retail) and/or back-bar consumables.
-- price_paise is the GST-INCLUSIVE shelf price (tax is backed out at checkout,
-- exactly like services). cost_paise is the last purchase cost for margin/value.
-- -----------------------------------------------------------------------------
create table products (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  name            text not null,
  sku             text,
  category        text,
  hsn_sac         text,                                  -- HSN for goods (e.g. 3305)
  price_paise     integer not null default 0,            -- retail price, incl. GST
  cost_paise      integer not null default 0,            -- last purchase cost (incl.)
  gst_rate        numeric(4,2) not null default 18.00,
  track_stock     boolean not null default true,         -- false = unlimited (e.g. services-as-goods)
  stock_qty       integer not null default 0,
  low_stock_level integer not null default 5,
  is_retail       boolean not null default true,         -- sellable at POS (vs back-bar only)
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index on products (branch_id, name);
create unique index products_sku_uniq on products (branch_id, sku) where sku is not null;

-- -----------------------------------------------------------------------------
-- Stock ledger. Every change to stock_qty is recorded here for an audit trail.
-- balance_after snapshots the resulting on-hand quantity.
-- -----------------------------------------------------------------------------
create table stock_movements (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  product_id      uuid not null references products(id) on delete cascade,
  delta           integer not null,                      -- +received / -sold
  balance_after   integer,
  reason          stock_reason not null,
  invoice_id      uuid references invoices(id) on delete set null,
  note            text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);
create index on stock_movements (product_id, created_at desc);
create index on stock_movements (branch_id, created_at desc);

-- A bill line can now point at a product as well as a service.
alter table invoice_items add column product_id uuid references products(id);

-- -----------------------------------------------------------------------------
-- Atomic, authorised stock movement. SECURITY DEFINER so a staff member (who has
-- branch-scoped RLS on products) can adjust stock and write the ledger in one
-- step — but only for a branch they belong to. Returns the new on-hand quantity.
-- -----------------------------------------------------------------------------
create or replace function apply_stock_movement(
  p_product_id uuid,
  p_delta      integer,
  p_reason     text,
  p_invoice_id uuid default null,
  p_note       text default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_branch uuid;
  v_org    uuid;
  v_bal    integer;
begin
  select branch_id, organization_id into v_branch, v_org from products where id = p_product_id;
  if v_branch is null then
    raise exception 'product % not found', p_product_id;
  end if;
  if not exists (select 1 from app_branch_ids() as t(id) where t.id = v_branch) then
    raise exception 'not authorised for branch %', v_branch;
  end if;

  update products set stock_qty = stock_qty + p_delta, updated_at = now()
  where id = p_product_id
  returning stock_qty into v_bal;

  insert into stock_movements
    (organization_id, branch_id, product_id, delta, balance_after, reason, invoice_id, note, created_by)
  values
    (v_org, v_branch, p_product_id, p_delta, v_bal, p_reason::stock_reason, p_invoice_id, p_note, auth.uid());

  return v_bal;
end;
$$;

-- =============================================================================
-- RLS — products & ledger are scoped to the staff member's branch(es).
-- =============================================================================
alter table products        enable row level security;
alter table stock_movements enable row level security;

create policy product_rw on products
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy stock_move_rw on stock_movements
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
