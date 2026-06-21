-- =============================================================================
-- SalonMS — Phase 3 (P1): staff commission & tip tracking (payroll-ready)
-- Run AFTER 0001..0010.
-- =============================================================================
-- Adds:
--   * branch default commission rates + per-stylist overrides
--   * invoices.tip_paise — a tip collected at checkout (not a taxable supply)
--   * commission_entries — an earnings ledger (service / product commission, tips)
--     that a payroll report reads per stylist over a date range.
-- =============================================================================

create type earning_kind as enum ('service_commission', 'product_commission', 'tip');

-- Branch-wide default commission % (applied when a stylist has no override).
alter table branches
  add column default_service_commission_pct numeric(5,2) not null default 0,
  add column default_product_commission_pct numeric(5,2) not null default 0;

-- Per-stylist overrides — null means "use the branch default".
alter table stylists
  add column service_commission_pct numeric(5,2),
  add column product_commission_pct numeric(5,2);

-- Tip collected on a bill. Tips aren't a taxable supply, so they sit outside the
-- CGST/SGST/IGST math and total_paise; amount actually paid = total + tip − deposit.
alter table invoices add column tip_paise integer not null default 0;

-- -----------------------------------------------------------------------------
-- Earnings ledger. One row per attributed commission/tip, so payroll is a simple
-- date-windowed sum per stylist. amount_paise = round(base_paise * rate_pct/100)
-- for commissions; for tips amount_paise is the tip and rate_pct is 0.
-- -----------------------------------------------------------------------------
create table commission_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  stylist_id      uuid not null references stylists(id) on delete cascade,
  invoice_id      uuid references invoices(id) on delete set null,
  kind            earning_kind not null,
  base_paise      integer not null default 0,
  rate_pct        numeric(5,2) not null default 0,
  amount_paise    integer not null,
  note            text,
  created_at      timestamptz not null default now()
);
create index on commission_entries (stylist_id, created_at desc);
create index on commission_entries (branch_id, created_at desc);
create index on commission_entries (invoice_id);

alter table commission_entries enable row level security;

create policy commission_rw on commission_entries
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
