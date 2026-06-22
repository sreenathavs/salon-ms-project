-- =============================================================================
-- SalonMS — Phase 4 (P1): marketing campaigns & lifecycle automations
-- Run AFTER 0001..0019.
-- =============================================================================
-- Reuses the Phase 2 message_outbox + BSP seam: a campaign or an automation simply
-- enqueues one message per recipient, drained by the existing dispatcher. Adds:
--   * customers.dob              — for birthday automation (optional, opt-in capture)
--   * campaigns                  — a one-off blast to a segment (audience/sent counts)
--   * automations                — birthday / win-back / festival rules per org
--   * marketing_sends            — dedupe log so automations don't repeat a send
-- Sending still goes through the BSP adapter (stub simulates; a DLT-registered
-- WhatsApp BSP slots in behind the same interface). Org-scoped RLS for staff reads;
-- the cron runs automations service-role.
-- =============================================================================

alter table customers add column dob date;        -- date of birth (birthday offers)

create type campaign_status as enum ('draft', 'sent');

create table campaigns (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid references branches(id) on delete set null,
  name            text not null,
  segment         text not null default 'all',      -- all | lapsed | recent
  channel         message_channel not null default 'whatsapp',
  body            text not null,
  audience_count  integer not null default 0,
  sent_count      integer not null default 0,
  status          campaign_status not null default 'sent',
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index on campaigns (organization_id, created_at desc);

create type automation_kind as enum ('birthday', 'winback', 'festival');

create table automations (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  kind            automation_kind not null,
  is_enabled      boolean not null default false,
  config          jsonb not null default '{}',       -- {days:60} | {date:'MM-DD', label:'Diwali'}
  body            text not null default '',
  last_run_at     timestamptz,
  updated_at      timestamptz not null default now(),
  unique (organization_id, kind)
);

-- Dedupe log: one row per (customer, kind, period) so an automation fires once.
create table marketing_sends (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  kind            text not null,                     -- automation kind
  dedupe_key      text not null,                     -- e.g. 'birthday-2026-06'
  outbox_id       uuid references message_outbox(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (customer_id, kind, dedupe_key)
);
create index on marketing_sends (organization_id, created_at desc);

-- =============================================================================
-- RLS — org-scoped (admin manages in-app; cron runs service-role).
-- =============================================================================
alter table campaigns       enable row level security;
alter table automations     enable row level security;
alter table marketing_sends enable row level security;

create policy campaign_rw on campaigns
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy automation_rw on automations
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy marketing_send_rw on marketing_sends
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
