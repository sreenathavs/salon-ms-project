-- =============================================================================
-- SalonMS — Phase 5: dynamic pricing by demand/time
-- Run AFTER 0001..0022.
-- =============================================================================
-- A rate-card layer over `services`: peak / off-peak rules that nudge a service's
-- GST-inclusive price up or down for slots matching an IST weekday + hour window.
-- Pricing is computed at the slot time (booking quote and checkout both run the
-- same pure engine, src/lib/pricing/dynamic.ts) — no price is stored on the
-- appointment, so the rate card stays a single source of truth. Adjusting the
-- inclusive price keeps GST correct (tax is still backed out downstream).
--
-- Rules are a PUBLIC rate card (the customer sees the price anyway); only admins
-- of the org may create/edit them.
-- =============================================================================

create table pricing_rules (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  label           text not null,                       -- e.g. "Weekend peak"
  weekday_mask    integer not null default 127,        -- bit i ⇒ weekday i (Mon=0 … Sun=6)
  start_hour      integer not null default 0,          -- inclusive, 0–23 (IST)
  end_hour        integer not null default 24,         -- exclusive, 1–24 (IST)
  adjust_pct      integer not null default 0,          -- +15 peak surcharge, −20 off-peak
  priority        integer not null default 0,          -- higher wins when windows overlap
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  check (weekday_mask between 1 and 127),
  check (start_hour between 0 and 23),
  check (end_hour between 1 and 24 and end_hour > start_hour),
  check (adjust_pct between -90 and 200)
);
create index on pricing_rules (branch_id, is_active);

-- =============================================================================
-- RLS — public read (a rate card is public; prices are shown to customers
-- anyway, and the booking quote needs them); writes restricted to org admins.
-- =============================================================================
alter table pricing_rules enable row level security;

create policy pricing_rule_read on pricing_rules
  for select using (true);

create policy pricing_rule_write on pricing_rules
  for all using (organization_id in (select app_admin_org_ids()))
  with check (organization_id in (select app_admin_org_ids()));
