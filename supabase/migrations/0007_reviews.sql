-- =============================================================================
-- SalonMS — Phase 2: reviews & ratings
-- Run AFTER 0001..0006.
-- =============================================================================
-- After a completed visit, a customer rates the experience (and optionally the
-- stylist). Reviews are public marketing content (they surface on stylist
-- profiles), so they're read customer-facing via the service-role client like
-- stylists/booking; the RLS policy here is for staff (org members) reading the
-- feedback in the CRM / reports surfaces. Customer writes go service-role
-- (a customer isn't an org member), so there's no anon insert policy.
--
-- One review per appointment (a visit) — the unique constraint makes the
-- customer flow naturally idempotent / editable (upsert on appointment_id).
-- =============================================================================

create table reviews (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  appointment_id  uuid not null references appointments(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  stylist_id      uuid references stylists(id) on delete set null,
  service_id      uuid references services(id) on delete set null,
  rating          smallint not null check (rating between 1 and 5),
  comment         text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (appointment_id)
);
create index on reviews (branch_id, created_at desc);
create index on reviews (stylist_id);

alter table reviews enable row level security;

-- Staff (org members) can read reviews for branches they're entitled to.
create policy review_select on reviews
  for select using (branch_id in (select app_branch_ids()));
