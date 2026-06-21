-- =============================================================================
-- SalonMS — Phase 2: stylist profiles + "book the look"
-- =============================================================================
-- Public, photogenic stylist profiles (bio, specialties, portfolio) that a
-- client can browse and book directly. Standalone from `memberships` so a salon
-- can publish a stylist's profile without first provisioning an auth login for
-- them (and so seed data works without creating auth.users rows).
--
-- Profiles are marketing content (no PII), read customer-facing via the
-- service-role client like the other public pages; the RLS policy here is for
-- staff/admin editing.
-- =============================================================================

create table stylists (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  name            text not null,
  title           text,                         -- e.g. "Senior Stylist"
  bio             text,
  specialties     text[] not null default '{}', -- e.g. {Balayage, Curls}
  avatar_url      text,                          -- headshot
  portfolio_urls  text[] not null default '{}',  -- "the look" gallery
  instagram       text,                          -- handle, without the @
  rating          numeric(2,1),                  -- 0.0–5.0, display-only for now
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on stylists (branch_id, is_active);

-- Link an appointment to the chosen stylist (optional — chair-agnostic bookings
-- leave it null).
alter table appointments
  add column stylist_id uuid references stylists(id) on delete set null;
create index on appointments (stylist_id, starts_at);

alter table stylists enable row level security;

create policy stylist_rw on stylists
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
