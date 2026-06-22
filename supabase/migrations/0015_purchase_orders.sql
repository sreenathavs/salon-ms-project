-- =============================================================================
-- SalonMS — Phase 3 (P2): suppliers & purchase orders
-- Run AFTER 0001..0014.
-- =============================================================================
-- Extends the inventory/stock-ledger foundation so owners can run procurement:
--   * suppliers — a vendor directory (GSTIN, contact, payment terms)
--   * purchase_orders — a PO raised on a supplier, with a per-branch number
--   * purchase_order_items — ordered lines (qty + landed unit cost, GST-incl)
--   * next_po_seq() — atomic, branch-authorised PO-number sequence
-- Receiving a PO reuses apply_stock_movement() (reason 'purchase'), so every
-- delivery lands in the same stock ledger as ad-hoc receipts. Line unit costs are
-- GST-INCLUSIVE (landed), matching products.cost_paise; tax is backed out for the
-- input-tax-credit view.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Suppliers. Branch-scoped (a vendor list per location), GSTIN for ITC matching.
-- -----------------------------------------------------------------------------
create table suppliers (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references organizations(id) on delete cascade,
  branch_id          uuid not null references branches(id) on delete cascade,
  name               text not null,
  contact_name       text,
  phone              text,
  email              text,
  gstin              text,
  address            text,
  payment_terms_days integer not null default 0,           -- net-N days (payables view)
  notes              text,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index on suppliers (branch_id, name);

-- -----------------------------------------------------------------------------
-- Purchase orders. draft -> ordered -> partial/received (or cancelled). Totals
-- are GST-inclusive amounts payable to the supplier; amount_paid drives payables.
-- -----------------------------------------------------------------------------
create type purchase_order_status as enum ('draft', 'ordered', 'partial', 'received', 'cancelled');

alter table branches add column po_seq integer not null default 0; -- last PO number per branch

create table purchase_orders (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references organizations(id) on delete cascade,
  branch_id         uuid not null references branches(id) on delete cascade,
  supplier_id       uuid not null references suppliers(id) on delete restrict,
  number            text not null,                         -- e.g. GLO-PO/2026-27/0001
  status            purchase_order_status not null default 'draft',
  expected_at       date,
  ordered_at        timestamptz,
  received_at       timestamptz,
  notes             text,
  subtotal_paise    integer not null default 0,            -- taxable value (ex-GST)
  tax_paise         integer not null default 0,            -- input GST (ITC claimable)
  total_paise       integer not null default 0,            -- payable to supplier (incl.)
  amount_paid_paise integer not null default 0,
  created_by        uuid references auth.users(id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (branch_id, number)
);
create index on purchase_orders (branch_id, created_at desc);
create index on purchase_orders (supplier_id, created_at desc);

create table purchase_order_items (
  id                uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references purchase_orders(id) on delete cascade,
  product_id        uuid references products(id) on delete set null,
  description       text not null,                         -- snapshot of the product name
  hsn_sac           text,
  qty_ordered       integer not null check (qty_ordered > 0),
  qty_received      integer not null default 0,
  unit_cost_paise   integer not null default 0,            -- landed cost per unit, incl. GST
  gst_rate          numeric(4,2) not null default 18.00,
  created_at        timestamptz not null default now()
);
create index on purchase_order_items (purchase_order_id);

-- -----------------------------------------------------------------------------
-- Atomic, authorised PO-number sequence (mirrors next_invoice_seq).
-- -----------------------------------------------------------------------------
create or replace function next_po_seq(p_branch_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_seq integer;
begin
  if not exists (select 1 from app_branch_ids() as t(id) where t.id = p_branch_id) then
    raise exception 'not authorised for branch %', p_branch_id;
  end if;
  update branches set po_seq = po_seq + 1
  where id = p_branch_id
  returning po_seq into v_seq;
  return v_seq;
end;
$$;

-- =============================================================================
-- RLS — suppliers & POs are scoped to the staff member's branch(es).
-- =============================================================================
alter table suppliers            enable row level security;
alter table purchase_orders      enable row level security;
alter table purchase_order_items enable row level security;

create policy supplier_rw on suppliers
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy po_rw on purchase_orders
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy po_item_rw on purchase_order_items
  for all using (
    exists (select 1 from purchase_orders po
            where po.id = purchase_order_id and po.branch_id in (select app_branch_ids()))
  )
  with check (
    exists (select 1 from purchase_orders po
            where po.id = purchase_order_id and po.branch_id in (select app_branch_ids()))
  );
