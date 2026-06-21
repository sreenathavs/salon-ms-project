-- =============================================================================
-- SalonMS — Phase 2: payments + no-show deposits (provider-agnostic)
-- Run AFTER 0001..0007.
-- =============================================================================
-- A provider-agnostic `payments` ledger so the app can capture an online
-- deposit (or a bill payment) without hard-coding a gateway. The actual rail is
-- chosen at runtime (PAYMENT_PROVIDER env) — a `stub` adapter settles inline for
-- dev/sandbox; Razorpay/Cashfree slot in later behind the same interface and
-- settle via webhook. Deposits are a flat ₹ amount per branch (0 = disabled),
-- collected at online booking and credited against the final bill at checkout.
--
-- Money in paise. Customer-facing writes go service-role (a customer isn't an
-- org member); the RLS policy here is for staff reads/writes in their branch.
-- =============================================================================

create type payment_provider as enum ('stub', 'razorpay', 'cashfree');
create type payment_purpose  as enum ('deposit', 'bill');
create type payment_state    as enum ('created', 'pending', 'paid', 'failed', 'refunded');

-- Flat no-show deposit per branch (0 = off). Collected to confirm an online booking.
alter table branches add column deposit_paise integer not null default 0;

create table payments (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  branch_id           uuid not null references branches(id) on delete cascade,
  appointment_id      uuid references appointments(id) on delete set null,
  invoice_id          uuid references invoices(id) on delete set null,
  customer_id         uuid references customers(id) on delete set null,
  purpose             payment_purpose not null,
  provider            payment_provider not null default 'stub',
  provider_order_id   text,                       -- gateway order/reference id
  provider_payment_id text,                       -- gateway payment id (on settle)
  amount_paise        integer not null,
  state               payment_state not null default 'created',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index on payments (branch_id, created_at desc);
create index on payments (appointment_id);
create unique index on payments (provider, provider_order_id) where provider_order_id is not null;

-- Track the confirmed deposit on the appointment for quick gating.
alter table appointments
  add column deposit_paid       boolean not null default false,
  add column deposit_payment_id uuid references payments(id) on delete set null;

-- Record any deposit credited on the invoice (balance due = total - deposit).
alter table invoices add column deposit_paise integer not null default 0;

alter table payments enable row level security;

-- Staff (org members) read/manage payments for their branch(es).
create policy payment_rw on payments
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
