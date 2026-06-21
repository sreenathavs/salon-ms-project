-- =============================================================================
-- SalonMS — Phase 3 (P1): prepaid service packages
-- Run AFTER 0001..0013.
-- =============================================================================
-- A package bundles N prepaid sessions of a SPECIFIC service (e.g. "5 facials").
-- Because the service is identified, it's a single-purpose voucher under GST:
-- time of supply = sale, so selling a package issues a normal GST invoice (taxed
-- at the service's rate). Redeeming a session then bills that service at ₹0 — the
-- tax was already accounted, so there's no double charge.
-- =============================================================================

create type package_status as enum ('active', 'used', 'expired', 'void');

-- What the salon offers for sale (admin-managed).
create table package_templates (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  name            text not null,
  service_id      uuid not null references services(id),
  sessions        integer not null check (sessions > 0),
  price_paise     integer not null,                 -- GST-inclusive package price
  validity_days   integer not null default 0,       -- 0 = no expiry
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on package_templates (branch_id, is_active);

-- A package a customer has bought.
create table customer_packages (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  template_id     uuid references package_templates(id) on delete set null,
  customer_id     uuid not null references customers(id) on delete cascade,
  service_id      uuid not null references services(id),
  name            text not null,                    -- snapshot of the template name
  sessions_total  integer not null,
  sessions_used   integer not null default 0,
  purchased_paise integer not null,
  invoice_id      uuid references invoices(id) on delete set null,  -- the sale invoice
  expires_at      timestamptz,
  status          package_status not null default 'active',
  created_at      timestamptz not null default now()
);
create index on customer_packages (customer_id, status);
create index on customer_packages (branch_id, created_at desc);

-- One row per redeemed session.
create table package_redemptions (
  id                  uuid primary key default gen_random_uuid(),
  customer_package_id uuid not null references customer_packages(id) on delete cascade,
  organization_id     uuid not null references organizations(id) on delete cascade,
  invoice_id          uuid references invoices(id) on delete set null,
  appointment_id      uuid references appointments(id) on delete set null,
  created_at          timestamptz not null default now()
);
create index on package_redemptions (customer_package_id);

-- =============================================================================
-- RLS — templates & customer packages are branch-scoped; redemptions org-scoped.
-- =============================================================================
alter table package_templates   enable row level security;
alter table customer_packages   enable row level security;
alter table package_redemptions enable row level security;

create policy package_template_rw on package_templates
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy customer_package_rw on customer_packages
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy package_redemption_rw on package_redemptions
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
