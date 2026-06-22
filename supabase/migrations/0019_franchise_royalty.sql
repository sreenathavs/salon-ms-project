-- =============================================================================
-- SalonMS — Phase 4 (P1): franchise royalty & brand-fee statements
-- Run AFTER 0001..0018.
-- =============================================================================
-- Lets a franchisor (HQ — an org-wide owner) charge each FRANCHISED branch a
-- royalty (% of net sales) plus a flat brand/marketing fee, period by period, and
-- track collection. Per-branch terms live on the branch; a monthly statement
-- snapshots the basis + amounts so later term changes don't rewrite history.
--
-- Money in paise. Royalty basis is NET sales (ex-GST taxable value). The franchise
-- fee is itself a taxable supply (licensing services, SAC 997336), so the statement
-- adds GST on the royalty + brand fee. RLS is branch-scoped: a franchisee sees
-- their own statements; HQ (org-wide) sees them all. Generation/marking-paid is
-- gated to HQ in the app.
-- =============================================================================

-- Per-branch franchise terms.
alter table branches
  add column is_franchise    boolean not null default false,
  add column royalty_pct     numeric(5,2) not null default 0,   -- % of net sales
  add column brand_fee_paise integer not null default 0;        -- flat per period

create type royalty_status as enum ('issued', 'paid');

create table royalty_statements (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references organizations(id) on delete cascade,
  branch_id           uuid not null references branches(id) on delete cascade,
  period_month        text not null,                            -- 'YYYY-MM' (IST)
  revenue_basis_paise integer not null default 0,               -- net (ex-GST) sales
  royalty_pct         numeric(5,2) not null default 0,
  royalty_paise       integer not null default 0,
  brand_fee_paise     integer not null default 0,
  gst_pct             numeric(4,2) not null default 18.00,       -- on royalty + brand fee
  gst_paise           integer not null default 0,
  total_paise         integer not null default 0,                -- payable to HQ (incl. GST)
  amount_paid_paise   integer not null default 0,
  status              royalty_status not null default 'issued',
  generated_by        uuid references auth.users(id),
  generated_at        timestamptz not null default now(),
  paid_at             timestamptz,
  unique (branch_id, period_month)
);
create index on royalty_statements (branch_id, period_month desc);
create index on royalty_statements (organization_id, period_month desc);

-- =============================================================================
-- RLS — branch-scoped (franchisee sees own; HQ org-wide sees all).
-- =============================================================================
alter table royalty_statements enable row level security;

create policy royalty_rw on royalty_statements
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));
