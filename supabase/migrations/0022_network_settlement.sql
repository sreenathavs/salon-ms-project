-- =============================================================================
-- SalonMS — Phase 4 (P1): network-wide gift-card settlement & loyalty liability
-- Run AFTER 0001..0021.
-- =============================================================================
-- Gift cards & loyalty are already ORG-scoped, so a card sold at one branch is
-- redeemable at any branch and points accrue brand-wide. What a chain still needs
-- is INTER-BRANCH SETTLEMENT: when a card sold (cash collected as a liability) at
-- branch A is redeemed (service delivered) at branch B, A owes B that money.
--
-- This is pure reconciliation — derivable from existing data (a redemption is a
-- negative `gift_card_txns` row carrying the invoice → redeeming branch; the card
-- carries the issuing branch). We snapshot each month's cross-branch pairs into a
-- statement so balances can be marked settled. Money in paise. No new write-path
-- at checkout: HQ regenerates from live redemptions.
-- =============================================================================

create type settlement_status as enum ('open', 'settled');

create table gift_card_settlements (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  period_month        text not null,                                  -- 'YYYY-MM' (IST)
  issuing_branch_id   uuid not null references branches(id) on delete cascade,  -- owes
  redeeming_branch_id uuid not null references branches(id) on delete cascade,  -- owed
  amount_paise        integer not null default 0,                     -- redeemed cross-branch
  status              settlement_status not null default 'open',
  generated_by        uuid references auth.users(id),
  generated_at        timestamptz not null default now(),
  settled_at          timestamptz,
  unique (organization_id, period_month, issuing_branch_id, redeeming_branch_id)
);
create index on gift_card_settlements (organization_id, period_month desc);
create index on gift_card_settlements (issuing_branch_id);
create index on gift_card_settlements (redeeming_branch_id);

-- =============================================================================
-- RLS — a branch sees settlements it's a party to; HQ (org-wide) sees them all.
-- Generation / marking settled is gated to HQ in the app.
-- =============================================================================
alter table gift_card_settlements enable row level security;

create policy gc_settlement_rw on gift_card_settlements
  for all using (
    issuing_branch_id   in (select app_branch_ids())
    or redeeming_branch_id in (select app_branch_ids())
  )
  with check (organization_id in (select app_org_ids()));
