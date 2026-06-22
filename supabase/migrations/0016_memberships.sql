-- =============================================================================
-- SalonMS — Phase 3 (P1): memberships (recurring standing-benefit plans)
-- Run AFTER 0001..0015.
-- =============================================================================
-- A membership is a paid plan that grants a standing discount on services and/or
-- retail for a validity window (e.g. "₹2,000/yr → 15% off services, 10% off retail").
-- Adds:
--   * membership_plans      — the catalogue (fee, validity, benefit %s)
--   * customer_memberships  — a customer's purchased plan (benefit snapshot + expiry)
--   * invoices.membership_id — the membership whose benefit was applied to a bill
-- GST: the membership fee is a taxable supply of service, so the time of supply is
-- the SALE — selling a plan issues a normal GST invoice (fee taxed at its rate,
-- SAC 999599). The standing discount then reduces the taxable value of the member's
-- future bills (an inclusive-subtotal discount, exactly like a coupon) — no special
-- tax handling at redemption.
-- =============================================================================

create type membership_status as enum ('active', 'expired', 'cancelled');

-- -----------------------------------------------------------------------------
-- Plan catalogue. price_paise is the GST-INCLUSIVE fee (tax backed out at sale,
-- like services). Benefit percentages apply to the member's future bills.
-- -----------------------------------------------------------------------------
create table membership_plans (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references organizations(id) on delete cascade,
  branch_id            uuid not null references branches(id) on delete cascade,
  name                 text not null,
  price_paise          integer not null default 0,         -- membership fee, incl. GST
  duration_days        integer not null default 365,       -- validity window
  service_discount_pct numeric(5,2) not null default 0,    -- standing % off services
  product_discount_pct numeric(5,2) not null default 0,    -- standing % off retail
  gst_rate             numeric(4,2) not null default 18.00, -- on the fee
  hsn_sac              text default '999599',               -- membership-org services
  perks                text,                                -- freeform extra perks
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index on membership_plans (branch_id, name);

-- -----------------------------------------------------------------------------
-- A customer's purchased membership. Benefit %s are snapshotted so later plan
-- edits don't change an already-sold membership.
-- -----------------------------------------------------------------------------
create table customer_memberships (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references organizations(id) on delete cascade,
  branch_id            uuid not null references branches(id) on delete cascade,
  plan_id              uuid references membership_plans(id) on delete set null,
  customer_id          uuid not null references customers(id) on delete cascade,
  name                 text not null,                       -- plan name snapshot
  service_discount_pct numeric(5,2) not null default 0,
  product_discount_pct numeric(5,2) not null default 0,
  price_paise          integer not null default 0,          -- fee paid
  invoice_id           uuid references invoices(id) on delete set null,
  started_at           timestamptz not null default now(),
  expires_at           timestamptz,
  status               membership_status not null default 'active',
  created_at           timestamptz not null default now()
);
create index on customer_memberships (customer_id, status);
create index on customer_memberships (branch_id, created_at desc);

-- Which membership's standing benefit was applied to a bill (for reporting).
alter table invoices add column membership_id uuid references customer_memberships(id);

-- =============================================================================
-- RLS — plans & customer memberships are scoped to the staff member's branch(es).
-- =============================================================================
alter table membership_plans      enable row level security;
alter table customer_memberships  enable row level security;

create policy membership_plan_rw on membership_plans
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy customer_membership_rw on customer_memberships
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
