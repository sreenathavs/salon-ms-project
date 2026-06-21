-- =============================================================================
-- SalonMS — Phase 2: outbound messaging outbox (WhatsApp/SMS), provider-agnostic
-- Run AFTER 0001..0008.
-- =============================================================================
-- A durable outbox so the app can *queue* customer messages (booking
-- confirmations, reminders, bills) decoupled from delivery. A pluggable BSP
-- adapter (WHATSAPP_BSP env) drains the queue: a `stub` adapter simulates
-- delivery for dev; a real WhatsApp Business BSP (Gupshup/Interakt/AiSensy) with
-- DLT-registered templates slots in behind the same interface later.
--
-- NOTE: automated sending to Indian numbers requires DLT registration + approved
-- templates (TRAI). Until those exist the stub adapter marks rows 'sent' with
-- provider='stub' (clearly a simulation) so the pipeline is exercisable end-to-end.
--
-- Writes (enqueue/drain) happen server-side via the service-role client; the RLS
-- policy here lets staff read their org's message log.
-- =============================================================================

create type message_channel as enum ('whatsapp', 'sms');
create type message_status  as enum ('queued', 'sent', 'failed', 'skipped');

create table message_outbox (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  branch_id           uuid references branches(id) on delete set null,
  appointment_id      uuid references appointments(id) on delete set null,
  to_phone            text not null,                    -- +91 E.164
  channel             message_channel not null default 'whatsapp',
  template            text not null,                    -- e.g. 'booking_confirmation'
  payload             jsonb not null default '{}',      -- template variables
  body                text not null,                    -- rendered fallback text
  status              message_status not null default 'queued',
  provider            text,                             -- adapter that handled it
  provider_message_id text,
  error               text,
  attempts            integer not null default 0,
  scheduled_at        timestamptz not null default now(),
  sent_at             timestamptz,
  created_at          timestamptz not null default now()
);
create index on message_outbox (status, scheduled_at);
create index on message_outbox (organization_id, created_at desc);
-- One message per (appointment, template) — makes reminder enqueue idempotent.
create unique index message_outbox_one_per_appt_template
  on message_outbox (appointment_id, template)
  where appointment_id is not null;

alter table message_outbox enable row level security;

create policy message_select on message_outbox
  for select using (organization_id in (select app_org_ids()));
