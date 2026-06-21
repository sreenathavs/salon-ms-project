-- =============================================================================
-- SalonMS — Phase 2: Gamified loyalty (points, tiers, streaks, rewards)
-- =============================================================================
-- Builds on 0001. A loyalty "account" is per (organization, customer): points
-- are earned per brand (shared across that brand's branches), matching how the
-- `customers` table is scoped. Every balance change is double-entry'd into the
-- `loyalty_transactions` ledger so the balance is always reconstructable.
--
-- Customers are NOT org members, so all customer-facing reads/writes happen
-- server-side via the service-role client (same pattern as online booking in
-- 0001). The RLS policies below only grant access to staff (org members) for
-- the admin/POS surfaces; the service-role key bypasses RLS entirely.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type loyalty_tier as enum ('bronze', 'silver', 'gold', 'platinum');

-- Signed ledger entries. `earn`/`bonus` are positive, `redeem`/`adjust` may be
-- negative. Keeping the kind lets us show a readable activity feed.
create type loyalty_txn_type as enum ('earn', 'bonus', 'redeem', 'adjust');

-- What a reward grants when redeemed at checkout.
create type loyalty_reward_kind as enum ('discount_amount', 'discount_percent', 'freebie');

create type loyalty_redemption_status as enum ('issued', 'used', 'expired', 'cancelled');

-- -----------------------------------------------------------------------------
-- Accounts — one per (organization, customer).
-- -----------------------------------------------------------------------------
create table loyalty_accounts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  points_balance  integer not null default 0,         -- spendable now
  lifetime_points integer not null default 0,          -- ever earned; drives tier
  tier            loyalty_tier not null default 'bronze',
  current_streak  integer not null default 0,          -- consecutive visits in-window
  longest_streak  integer not null default 0,
  last_visit_date date,                                -- IST calendar date of last earn
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (organization_id, customer_id),
  constraint loyalty_balance_nonneg check (points_balance >= 0)
);
create index on loyalty_accounts (customer_id);

-- -----------------------------------------------------------------------------
-- Transactions — append-only signed ledger. Balance = sum(points).
-- -----------------------------------------------------------------------------
create table loyalty_transactions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  account_id      uuid not null references loyalty_accounts(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  type            loyalty_txn_type not null,
  points          integer not null,                    -- signed
  reason          text,                                -- human-readable note
  appointment_id  uuid references appointments(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index on loyalty_transactions (account_id, created_at desc);
-- One earn per appointment (idempotency guard for the award step).
create unique index loyalty_txn_one_earn_per_appt
  on loyalty_transactions (appointment_id)
  where type = 'earn' and appointment_id is not null;

-- -----------------------------------------------------------------------------
-- Reward catalog (per organization).
-- -----------------------------------------------------------------------------
create table loyalty_rewards (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  name            text not null,
  description     text,
  cost_points     integer not null,
  kind            loyalty_reward_kind not null,
  -- value semantics: discount_amount -> paise off; discount_percent -> percent
  -- (0-100); freebie -> ignored (0).
  value           integer not null default 0,
  min_tier        loyalty_tier not null default 'bronze',  -- gate premium rewards
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);
create index on loyalty_rewards (organization_id, is_active);

-- -----------------------------------------------------------------------------
-- Redemptions — a customer spends points for a voucher to use at checkout.
-- -----------------------------------------------------------------------------
create table loyalty_redemptions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  account_id      uuid not null references loyalty_accounts(id) on delete cascade,
  customer_id     uuid not null references customers(id) on delete cascade,
  reward_id       uuid not null references loyalty_rewards(id),
  points_spent    integer not null,
  voucher_code    text not null unique,                -- e.g. GLOW-7F3A9C
  status          loyalty_redemption_status not null default 'issued',
  expires_at      timestamptz,
  created_at      timestamptz not null default now(),
  used_at         timestamptz
);
create index on loyalty_redemptions (account_id, created_at desc);

-- =============================================================================
-- Enable RLS + staff (org-member) policies.
-- Customer-facing access is service-role only (bypasses RLS), so no anon policy.
-- =============================================================================
alter table loyalty_accounts     enable row level security;
alter table loyalty_transactions enable row level security;
alter table loyalty_rewards      enable row level security;
alter table loyalty_redemptions  enable row level security;

create policy loyalty_account_rw on loyalty_accounts
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy loyalty_txn_rw on loyalty_transactions
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy loyalty_reward_rw on loyalty_rewards
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));

create policy loyalty_redemption_rw on loyalty_redemptions
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
