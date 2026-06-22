-- =============================================================================
-- SalonMS — Phase 3 (P1): pay-by-link & split-the-bill
-- Run AFTER 0001..0016.
-- =============================================================================
-- Lets the front desk issue a bill as UNPAID and collect it through shareable
-- public links instead of a single tender — one link for the whole balance, or
-- several that split it across payers. Each link settles through the existing
-- provider-agnostic payments seam (stub settles inline; a real gateway later
-- settles via webhook). The invoice flips to 'paid' once no link is left pending.
--
-- Money in paise. Public reads/settlement go service-role (a customer isn't an org
-- member); the RLS policy here is for staff reads/writes in their branch.
-- =============================================================================

create type payment_link_status as enum ('pending', 'paid', 'cancelled');

create table payment_links (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  invoice_id      uuid not null references invoices(id) on delete cascade,
  customer_id     uuid references customers(id) on delete set null,
  token           text not null unique,                  -- unguessable public handle
  label           text,                                  -- e.g. "Share 1 of 3"
  amount_paise    integer not null,
  status          payment_link_status not null default 'pending',
  payment_id      uuid references payments(id) on delete set null,
  paid_at         timestamptz,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);
create index on payment_links (invoice_id);
create index on payment_links (branch_id, created_at desc);

-- =============================================================================
-- RLS — staff (org members) manage links for their branch(es). Customers settle
-- a link on the public /pay/[token] page via the service-role client (no policy).
-- =============================================================================
alter table payment_links enable row level security;

create policy payment_link_rw on payment_links
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
