-- =============================================================================
-- SalonMS — Phase 3 (P1): discounts, coupons & festival offers
-- Run AFTER 0001..0012.
-- =============================================================================
-- A coupon produces a discount on the GST-INCLUSIVE bill subtotal. That amount
-- flows into the existing invoice discount, where computeInvoice() allocates it
-- across lines and backs GST out correctly — so a coupon needs no special tax
-- handling. Coupons are org-scoped (valid across the brand's branches).
-- =============================================================================

create type coupon_kind as enum ('percent', 'amount');

create table coupons (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references organizations(id) on delete cascade,
  code               text not null,                     -- entered at checkout (case-insensitive)
  description        text,
  kind               coupon_kind not null,
  percent_off        numeric(5,2) not null default 0,   -- when kind = percent
  amount_off_paise   integer not null default 0,        -- when kind = amount
  max_discount_paise integer not null default 0,        -- cap for percent coupons; 0 = no cap
  min_subtotal_paise integer not null default 0,        -- minimum bill to qualify
  starts_at          timestamptz,
  ends_at            timestamptz,                        -- festival window; null = open-ended
  usage_limit        integer not null default 0,        -- total redemptions; 0 = unlimited
  per_customer_limit integer not null default 0,        -- per customer; 0 = unlimited
  is_active          boolean not null default true,
  created_by         uuid references auth.users(id),
  created_at         timestamptz not null default now(),
  unique (organization_id, code)
);
create index on coupons (organization_id, code);

create table coupon_redemptions (
  id              uuid primary key default gen_random_uuid(),
  coupon_id       uuid not null references coupons(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  invoice_id      uuid references invoices(id) on delete set null,
  customer_id     uuid references customers(id) on delete set null,
  amount_paise    integer not null,
  created_at      timestamptz not null default now()
);
create index on coupon_redemptions (coupon_id);
create index on coupon_redemptions (customer_id);

alter table invoices add column coupon_id uuid references coupons(id);

-- =============================================================================
-- RLS — coupons & redemptions are scoped to the staff member's org.
-- =============================================================================
alter table coupons            enable row level security;
alter table coupon_redemptions enable row level security;

create policy coupon_rw on coupons
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy coupon_redemption_rw on coupon_redemptions
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
