-- =============================================================================
-- SalonMS — Phase 3 (P1): gift cards (stored-value, prepaid)
-- Run AFTER 0001..0011.
-- =============================================================================
-- A gift card is a multi-purpose voucher: money in at issue is a LIABILITY, not
-- revenue. GST is accounted on the underlying supply when the card is REDEEMED,
-- so at checkout the card acts purely as a TENDER — it reduces the cash collected
-- without changing the invoice's taxable value or GST. Cards are org-scoped
-- (redeemable at any branch of the brand).
-- =============================================================================

create type gift_card_status as enum ('active', 'void', 'expired');

create table gift_cards (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid references branches(id) on delete set null,  -- issued at
  code            text not null,                                    -- e.g. GC-AB12-CD34
  initial_paise   integer not null,
  balance_paise   integer not null,
  customer_id     uuid references customers(id) on delete set null, -- recipient, if known
  recipient_name  text,
  recipient_phone text,
  status          gift_card_status not null default 'active',
  expires_at      timestamptz,
  note            text,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  unique (organization_id, code)
);
create index on gift_cards (organization_id, code);
create index on gift_cards (branch_id, created_at desc);
create index on gift_cards (customer_id);

-- Movement ledger: + on issue / top-up, − on redemption.
create table gift_card_txns (
  id              uuid primary key default gen_random_uuid(),
  gift_card_id    uuid not null references gift_cards(id) on delete cascade,
  organization_id uuid not null references organizations(id) on delete cascade,
  invoice_id      uuid references invoices(id) on delete set null,
  delta_paise     integer not null,
  balance_after   integer not null,
  note            text,
  created_at      timestamptz not null default now()
);
create index on gift_card_txns (gift_card_id, created_at desc);

-- A gift card applied to a bill as a tender (alongside deposit / cash / UPI).
alter table invoices
  add column gift_card_id    uuid references gift_cards(id),
  add column gift_card_paise integer not null default 0;

-- =============================================================================
-- RLS — gift cards & their ledger are scoped to the staff member's org.
-- =============================================================================
alter table gift_cards     enable row level security;
alter table gift_card_txns enable row level security;

create policy gift_card_rw on gift_cards
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy gift_card_txn_rw on gift_card_txns
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
