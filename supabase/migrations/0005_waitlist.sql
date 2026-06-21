-- =============================================================================
-- SalonMS — Phase 2: walk-in & waitlist management
-- =============================================================================
-- A single queue per branch covering both online "no slot? join the waitlist"
-- joins and front-desk walk-ins. Staff work the queue (notify → seat → serve)
-- from /staff/waitlist; customers self-join from the booking flow.
--
-- Staff access is RLS-scoped to their branch(es). Customer self-join runs
-- service-role (a customer isn't an org member), same pattern as booking.
-- =============================================================================

create type waitlist_status as enum (
  'waiting', 'notified', 'seated', 'served', 'cancelled', 'no_show'
);

-- How the entry got into the queue.
create type waitlist_source as enum ('online', 'walk_in');

create table waitlist_entries (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  customer_id     uuid references customers(id) on delete set null, -- null for ad-hoc walk-ins
  service_id      uuid references services(id) on delete set null,
  party_name      text not null,                 -- display name at the desk
  party_phone     text,                          -- +91 E.164, for the "you're up" ping
  party_size      integer not null default 1,
  status          waitlist_status not null default 'waiting',
  source          waitlist_source not null default 'online',
  note            text,
  created_at      timestamptz not null default now(),
  notified_at     timestamptz,
  seated_at       timestamptz,
  closed_at       timestamptz                    -- served / cancelled / no_show
);
-- Working the live queue is the hot path: open entries for a branch, oldest first.
create index on waitlist_entries (branch_id, status, created_at);

alter table waitlist_entries enable row level security;

create policy waitlist_rw on waitlist_entries
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
