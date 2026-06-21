-- =============================================================================
-- SalonMS — Phase 2: referral program ("bring friends")
-- =============================================================================
-- Each customer gets a shareable referral code. When a NEW customer books their
-- first visit via that code, both sides earn loyalty points (credited through
-- the existing loyalty ledger as `bonus` transactions). Booking = the
-- qualifying event, so a referral goes straight to 'rewarded' at first booking.
--
-- Customer-facing capture/award runs service-role (a customer isn't an org
-- member), same as booking + loyalty. RLS below is for staff surfaces only.
-- =============================================================================

-- Per-customer shareable code + who referred them.
alter table customers
  add column referral_code text unique,
  add column referred_by uuid references customers(id) on delete set null;

create type referral_status as enum ('pending', 'qualified', 'rewarded');

create table referrals (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  referrer_customer_id uuid not null references customers(id) on delete cascade,
  referee_customer_id  uuid not null references customers(id) on delete cascade,
  status              referral_status not null default 'pending',
  referrer_points     integer not null default 0,
  referee_points      integer not null default 0,
  qualifying_appointment_id uuid references appointments(id) on delete set null,
  created_at          timestamptz not null default now(),
  rewarded_at         timestamptz,
  -- A person can only be referred once.
  unique (referee_customer_id)
);
create index on referrals (referrer_customer_id);
create index on referrals (organization_id);

alter table referrals enable row level security;

create policy referral_rw on referrals
  for all using (organization_id in (select app_org_ids()))
  with check (organization_id in (select app_org_ids()));
