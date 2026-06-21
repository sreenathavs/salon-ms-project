-- =============================================================================
-- SalonMS — initial multi-tenant schema with Row-Level Security (RLS)
-- =============================================================================
-- Hierarchy:  organization (brand/HQ) -> branch -> staff/services/appointments
-- Franchise FEATURES ship in Phase 4, but the hierarchy + isolation is modelled
-- from day one (Phase 1), per the PRD. RLS is the enforcement boundary.
-- =============================================================================

create extension if not exists "pgcrypto";

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type org_type as enum ('independent', 'chain', 'franchise');
create type org_role as enum ('owner', 'manager', 'receptionist', 'stylist');
create type appointment_status as enum ('booked', 'confirmed', 'completed', 'cancelled', 'no_show');

-- -----------------------------------------------------------------------------
-- Organizations (brand / HQ). For a franchise this is the franchisor.
-- -----------------------------------------------------------------------------
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  type        org_type not null default 'independent',
  gstin       text,                      -- GST registration (per-branch may differ)
  created_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Branches (a physical salon location). Belongs to one organization.
-- A franchisee owns one or more branches under the same organization.
-- -----------------------------------------------------------------------------
create table branches (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  city            text,
  gstin           text,                  -- state-wise GSTIN (CGST/SGST vs IGST)
  timezone        text not null default 'Asia/Kolkata',
  created_at      timestamptz not null default now()
);
create index on branches (organization_id);

-- -----------------------------------------------------------------------------
-- Membership: which app users belong to which org/branch and with what role.
-- This table is the source of truth for RLS access decisions.
-- auth.uid() comes from Supabase Auth.
-- -----------------------------------------------------------------------------
create table memberships (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid references branches(id) on delete cascade,  -- null = org-wide (HQ)
  role            org_role not null,
  created_at      timestamptz not null default now(),
  unique (user_id, organization_id, branch_id)
);
create index on memberships (user_id);
create index on memberships (organization_id);
create index on memberships (branch_id);

-- -----------------------------------------------------------------------------
-- Service catalog (per branch; HQ master catalog/override is a Phase 4 concern).
-- -----------------------------------------------------------------------------
create table services (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  name            text not null,
  category        text,
  price_paise     integer not null,      -- store money in paise (avoid float)
  gst_rate        numeric(4,2) not null default 18.00,
  hsn_sac         text,                  -- HSN/SAC code for GST
  duration_min    integer not null default 30,
  photo_path      text,                  -- Supabase Storage path
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on services (branch_id);

-- -----------------------------------------------------------------------------
-- Customers (per organization — shared across branches of the same brand).
-- -----------------------------------------------------------------------------
create table customers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  phone           text not null,         -- mobile-OTP identity
  name            text,
  created_at      timestamptz not null default now(),
  unique (organization_id, phone)
);
create index on customers (organization_id);

-- -----------------------------------------------------------------------------
-- Appointments
-- -----------------------------------------------------------------------------
create table appointments (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  service_id      uuid not null references services(id),
  staff_id        uuid references memberships(id),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  status          appointment_status not null default 'booked',
  created_at      timestamptz not null default now()
);
create index on appointments (branch_id, starts_at);

-- =============================================================================
-- RLS helper functions
-- =============================================================================
-- SECURITY DEFINER so policies can read memberships without recursive RLS.
create or replace function app_org_ids()
returns setof uuid
language sql stable security definer set search_path = public as $$
  select organization_id from memberships where user_id = auth.uid();
$$;

create or replace function app_branch_ids()
returns setof uuid
language sql stable security definer set search_path = public as $$
  -- Branch-scoped members see their branch; org-wide members (branch_id is null,
  -- e.g. HQ/owner) see every branch in their organization.
  select b.id
  from branches b
  join memberships m on m.organization_id = b.organization_id
  where m.user_id = auth.uid()
    and (m.branch_id is null or m.branch_id = b.id);
$$;

-- =============================================================================
-- Enable RLS + policies
-- =============================================================================
alter table organizations enable row level security;
alter table branches      enable row level security;
alter table memberships   enable row level security;
alter table services      enable row level security;
alter table customers     enable row level security;
alter table appointments  enable row level security;

-- Organizations: members can see their own org(s).
create policy org_select on organizations
  for select using (id in (select app_org_ids()));

-- Branches: members see branches they're entitled to.
create policy branch_select on branches
  for select using (id in (select app_branch_ids()));

-- Memberships: a user can see their own membership rows.
create policy membership_select on memberships
  for select using (user_id = auth.uid());

-- Services / customers / appointments: scoped to the user's organization.
create policy service_rw on services
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy customer_rw on customers
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy appointment_rw on appointments
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

-- NOTE: public/guest online booking (Phase 1) is handled server-side via an
-- Edge Function using the service-role key + its own validation, so it does
-- not need a permissive anon policy here.
