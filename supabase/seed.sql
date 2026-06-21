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

-- -----------------------------------------------------------------------------
-- Phase 2: loyalty reward catalog for the seeded brand.
-- value: discount_amount -> paise off; discount_percent -> percent; freebie -> 0.
-- -----------------------------------------------------------------------------
insert into loyalty_rewards (organization_id, name, description, cost_points, kind, value, min_tier)
select o.id, r.name, r.description, r.cost_points, r.kind::loyalty_reward_kind, r.value, r.min_tier::loyalty_tier
from organizations o
cross join (values
  ('₹100 off your next visit', 'Use at checkout',          100, 'discount_amount',  10000, 'bronze'),
  ('Free beard trim add-on',   'Pairs with any haircut',   150, 'freebie',          0,     'bronze'),
  ('10% off any service',      'One service per visit',    250, 'discount_percent', 10,    'silver'),
  ('₹500 off colour & care',   'Premium services',         500, 'discount_amount',  50000, 'gold'),
  ('Free Express Glow Facial', 'Our Gen Z favourite',      900, 'freebie',          0,     'platinum')
) as r(name, description, cost_points, kind, value, min_tier)
where o.name = 'Glow & Co.';
