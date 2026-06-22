-- =============================================================================
-- SalonMS — Phase 4 (P0): multi-branch / chain management
-- Run AFTER 0001..0017.
-- =============================================================================
-- The org -> branch hierarchy and org-wide (branch_id null) memberships already
-- exist from Phase 1, so an org-wide owner automatically sees every branch via
-- app_branch_ids(). The one missing capability for running a chain is letting an
-- owner/manager ADD a branch to their organization from the app (until now a
-- branch was only created at setup, service-role). This adds that INSERT policy;
-- consolidated cross-branch reporting reads the existing tables, no new schema.
-- =============================================================================

-- Owner/manager can add branches to an org they administer. (branch_update +
-- branch_select already exist; this completes create access for chain growth.)
create policy branch_insert on branches
  for insert with check (organization_id in (select app_admin_org_ids()));
