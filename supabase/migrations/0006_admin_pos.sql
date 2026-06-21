-- =============================================================================
-- SalonMS — Phase 1 finish: salon admin/setup, staff RBAC, POS + GST invoices
-- Run AFTER 0001..0005.
-- =============================================================================
-- Adds:
--   * branch settings (address, contact, UPI VPA, business hours, invoice seq)
--   * staff invites (provision memberships without the auth admin API)
--   * POS invoices + line items with CGST/SGST/IGST breakup
--   * an atomic, authorised invoice-number sequence per branch
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Branch settings the admin UI + POS need.
-- -----------------------------------------------------------------------------
alter table branches
  add column address        text,
  add column phone          text,
  add column upi_vpa        text,                       -- VPA for UPI intent/QR (no gateway needed)
  add column open_hour      smallint not null default 10,
  add column close_hour     smallint not null default 20,
  add column invoice_prefix text,                       -- e.g. 'GLO'; null -> derived in app
  add column invoice_seq    integer not null default 0; -- last issued invoice number (per FY reset is app-driven)

-- Enable/disable a staff member without deleting their membership.
alter table memberships add column is_active boolean not null default true;

-- -----------------------------------------------------------------------------
-- Staff invites: an owner/manager invites a colleague by mobile number. When
-- that number logs in, /staff claims the invite and creates the membership.
-- (Avoids needing the Supabase auth admin API to pre-create users.)
-- -----------------------------------------------------------------------------
create table staff_invites (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid references branches(id) on delete cascade,  -- null = org-wide
  phone           text not null,                                   -- +91 E.164
  role            org_role not null default 'receptionist',
  claimed_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (organization_id, phone)
);
create index on staff_invites (phone);

-- -----------------------------------------------------------------------------
-- POS: GST-compliant invoices. Money in paise. Services are priced GST-INCLUSIVE
-- (the all-in price the customer sees), so tax is backed out at checkout.
-- -----------------------------------------------------------------------------
create type payment_method as enum ('upi', 'cash', 'card');
create type invoice_status as enum ('unpaid', 'paid', 'void');

create table invoices (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid not null references branches(id) on delete cascade,
  number          text not null,                       -- e.g. GLO/2026-27/0001
  customer_id     uuid references customers(id) on delete set null,
  appointment_id  uuid references appointments(id) on delete set null,
  gstin           text,                                -- branch GSTIN at time of issue
  subtotal_paise  integer not null,                    -- taxable value (ex-GST)
  discount_paise  integer not null default 0,
  cgst_paise      integer not null default 0,
  sgst_paise      integer not null default 0,
  igst_paise      integer not null default 0,
  total_paise     integer not null,                    -- amount payable (incl. GST)
  status          invoice_status not null default 'unpaid',
  payment_method  payment_method,
  paid_at         timestamptz,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now(),
  unique (branch_id, number)
);
create index on invoices (branch_id, created_at);

create table invoice_items (
  id               uuid primary key default gen_random_uuid(),
  invoice_id       uuid not null references invoices(id) on delete cascade,
  service_id       uuid references services(id),
  description      text not null,
  hsn_sac          text,
  qty              integer not null default 1,
  gst_rate         numeric(4,2) not null default 18.00,
  taxable_paise    integer not null,                   -- ex-GST value for the line
  tax_paise        integer not null,                   -- total GST for the line
  line_total_paise integer not null                    -- incl. GST (what the customer pays)
);
create index on invoice_items (invoice_id);

-- -----------------------------------------------------------------------------
-- RLS helper: orgs where the caller is an owner/manager (admin-capable).
-- -----------------------------------------------------------------------------
create or replace function app_admin_org_ids()
returns setof uuid
language sql stable security definer set search_path = public as $$
  select organization_id from memberships
  where user_id = auth.uid() and role in ('owner', 'manager');
$$;

-- -----------------------------------------------------------------------------
-- Atomic, authorised invoice-number sequence. SECURITY DEFINER so a staff member
-- (who only has SELECT on branches via RLS) can bump the counter — but only for a
-- branch they actually belong to.
-- -----------------------------------------------------------------------------
create or replace function next_invoice_seq(p_branch_id uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_seq integer;
begin
  if not exists (select 1 from app_branch_ids() as t(id) where t.id = p_branch_id) then
    raise exception 'not authorised for branch %', p_branch_id;
  end if;
  update branches set invoice_seq = invoice_seq + 1
  where id = p_branch_id
  returning invoice_seq into v_seq;
  return v_seq;
end;
$$;

-- =============================================================================
-- RLS
-- =============================================================================
alter table staff_invites enable row level security;
alter table invoices      enable row level security;
alter table invoice_items enable row level security;

-- Owner/manager can update branch settings (address, GST, UPI, hours).
create policy branch_update on branches
  for update using (organization_id in (select app_admin_org_ids()))
  with check (organization_id in (select app_admin_org_ids()));

-- Owner/manager can add/remove memberships for their org (manage staff).
create policy membership_admin on memberships
  for all using (organization_id in (select app_admin_org_ids()))
  with check (organization_id in (select app_admin_org_ids()));

-- Staff invites: any org member can read; owner/manager can write.
create policy invite_select on staff_invites
  for select using (organization_id in (select app_org_ids()));
create policy invite_admin on staff_invites
  for all using (organization_id in (select app_admin_org_ids()))
  with check (organization_id in (select app_admin_org_ids()));

-- Invoices + items: scoped to the staff member's branch(es).
create policy invoice_rw on invoices
  for all using (branch_id in (select app_branch_ids()))
  with check (branch_id in (select app_branch_ids()));

create policy invoice_item_rw on invoice_items
  for all using (
    exists (select 1 from invoices i
            where i.id = invoice_id and i.branch_id in (select app_branch_ids()))
  )
  with check (
    exists (select 1 from invoices i
            where i.id = invoice_id and i.branch_id in (select app_branch_ids()))
  );
