-- =============================================================================
-- SalonMS — Phase 4 (P1): HQ master service catalog & push-to-branches
-- Run AFTER 0001..0020.
-- =============================================================================
-- Lets HQ (an org-wide owner) define a MASTER catalog of services once and push
-- it across every branch, keeping the brand consistent. Each branch keeps its own
-- `services` row (so bookings/invoices/RLS are unchanged), but the row is LINKED
-- back to its master via `master_service_id` and stays in sync on every push.
--
-- Local-override guardrail: brand attributes (name, category, GST rate, HSN/SAC,
-- duration) always follow the master. PRICE is the one branches may localise —
-- unless HQ LOCKS it. A branch that edits an unlocked price sets `price_overridden`
-- so later pushes preserve the local price; a locked master price always wins and
-- clears the override. Money in paise; prices GST-inclusive (matches `services`).
-- =============================================================================

create table master_services (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  category        text,
  price_paise     integer not null default 0,      -- recommended retail (GST-incl)
  gst_rate        numeric(4,2) not null default 18.00,
  hsn_sac         text,                             -- SAC for GST (salon = 999721)
  duration_min    integer not null default 30,
  price_locked    boolean not null default false,   -- true = branches can't localise
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on master_services (organization_id);

-- Link each branch service back to its master template (null = branch-only service).
alter table services
  add column master_service_id uuid references master_services(id) on delete set null,
  add column price_overridden  boolean not null default false;
create index on services (master_service_id);

-- =============================================================================
-- RLS — org-scoped (every member of the org reads the master; HQ writes are
-- gated in the app). Mirrors the `services` policy.
-- =============================================================================
alter table master_services enable row level security;

create policy master_service_rw on master_services
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
