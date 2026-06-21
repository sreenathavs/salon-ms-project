-- =============================================================================
-- SalonMS — seed data for local/dev
-- Run AFTER migrations/0001_init_multitenant.sql.
-- Paste into the Supabase SQL editor, or: supabase db reset (auto-runs seed).
-- =============================================================================

-- One brand (independent salon) + one branch in Hyderabad.
with org as (
  insert into organizations (name, type, gstin)
  values ('Glow & Co.', 'independent', '36ABCDE1234F1Z5')
  returning id
),
branch as (
  insert into branches (organization_id, name, city, gstin, timezone)
  select id, 'Glow & Co. — Banjara Hills', 'Hyderabad', '36ABCDE1234F1Z5', 'Asia/Kolkata'
  from org
  returning id, organization_id
)
-- A small, photogenic Gen Z service menu. Prices in paise, GST-inclusive UX.
insert into services (organization_id, branch_id, name, category, price_paise, gst_rate, hsn_sac, duration_min)
select
  b.organization_id, b.id, s.name, s.category, s.price_paise, 18.00, '999721', s.duration_min
from branch b
cross join (values
  ('Signature Haircut & Style', 'Hair',     80000,  45),
  ('Global Hair Colour',        'Hair',     350000, 120),
  ('Express Glow Facial',       'Skin',     150000, 60),
  ('Classic Mani + Pedi',       'Nails',    120000, 75),
  ('Beard Sculpt & Trim',       'Grooming', 40000,  30)
) as s(name, category, price_paise, duration_min);
