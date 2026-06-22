-- =============================================================================
-- SalonMS — Phase 5: Open API & marketplace integrations
-- Run AFTER 0001..0023.
-- =============================================================================
-- Scoped API keys let trusted partners (aggregators, a salon's own website) read
-- the services menu + live availability and push bookings through /api/v1/*.
--
-- Security model:
--   • Only a SHA-256 HASH of each key is stored — the raw key is shown once at
--     creation and never persisted. Lookups hash the presented key and match.
--   • A short `key_prefix` (non-secret) identifies the key in the dashboard.
--   • `scopes` gate read vs write. Keys are org-scoped (optionally branch-scoped).
--   • A per-key fixed-window rate limit + last-used stamp are updated atomically
--     by api_key_touch() so abuse is bounded without a separate store.
-- Org admins manage their keys (RLS); the API routes authenticate with the
-- service-role client (partners have no Supabase session) and enforce the key's
-- org/branch/scope in code.
-- =============================================================================

create table api_keys (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references organizations(id) on delete cascade,
  branch_id       uuid references branches(id) on delete cascade,  -- null = all branches in the org
  label           text not null,
  key_prefix      text not null,                  -- e.g. 'slm_AbCd12' (non-secret, for display)
  key_hash        text not null unique,           -- sha256 hex of the full key
  scopes          text[] not null default '{read}',  -- 'read' and/or 'write'
  is_active       boolean not null default true,
  window_start    timestamptz,                    -- current rate-limit window
  window_count    integer not null default 0,
  last_used_at    timestamptz,
  created_by      uuid references auth.users(id),
  created_at      timestamptz not null default now()
);
create index on api_keys (organization_id);
create index on api_keys (key_hash);

alter table api_keys enable row level security;

-- Org admins manage their own keys (the hash is one-way, so exposing it to the
-- owner is harmless; the dashboard simply never displays it).
create policy api_key_admin on api_keys
  for all using (organization_id in (select app_admin_org_ids()))
  with check (organization_id in (select app_admin_org_ids()));

-- =============================================================================
-- Atomic touch: enforce a fixed-window rate limit AND stamp last_used_at in one
-- round-trip. Returns true when the request is allowed, false when throttled.
-- SECURITY DEFINER so the API (service-role) calls it without broad table grants.
-- =============================================================================
create or replace function api_key_touch(p_key_id uuid, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now   timestamptz := now();
  v_start timestamptz;
  v_count integer;
begin
  select window_start, window_count into v_start, v_count
  from api_keys where id = p_key_id for update;

  if not found then
    return false;
  end if;

  -- New or expired window → reset to 1.
  if v_start is null or v_now - v_start >= make_interval(secs => p_window_seconds) then
    update api_keys
       set window_start = v_now, window_count = 1, last_used_at = v_now
     where id = p_key_id;
    return true;
  end if;

  -- Within window but over the cap → throttle (still record the attempt time).
  if v_count >= p_limit then
    update api_keys set last_used_at = v_now where id = p_key_id;
    return false;
  end if;

  update api_keys
     set window_count = v_count + 1, last_used_at = v_now
   where id = p_key_id;
  return true;
end;
$$;
