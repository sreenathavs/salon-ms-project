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
  insert into branches (
    organization_id, name, city, gstin, timezone,
    address, phone, upi_vpa, open_hour, close_hour, invoice_prefix,
    default_service_commission_pct, default_product_commission_pct
  )
  select
    id, 'Glow & Co. — Banjara Hills', 'Hyderabad', '36ABCDE1234F1Z5', 'Asia/Kolkata',
    'Road No. 12, Banjara Hills', '+919876543210', 'glowandco@upi', 10, 20, 'GLO',
    30, 10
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

-- -----------------------------------------------------------------------------
-- Phase 2: stylist profiles for "book the look". Portfolio images are remote
-- placeholders (swap for Supabase Storage URLs in production).
-- -----------------------------------------------------------------------------
insert into stylists (organization_id, branch_id, name, title, bio, specialties, avatar_url, portfolio_urls, instagram, rating)
select
  b.organization_id, b.id, st.name, st.title, st.bio,
  st.specialties, st.avatar_url, st.portfolio_urls, st.instagram, st.rating
from branches b
cross join (values
  (
    'Aanya Kapoor', 'Senior Stylist & Colourist',
    'Balayage obsessive. I live for lived-in colour and curls that bounce.',
    array['Balayage', 'Curly cuts', 'Gloss'],
    'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&h=200&fit=crop',
    array[
      'https://images.unsplash.com/photo-1560066984-138dadb4c035?w=400&h=400&fit=crop',
      'https://images.unsplash.com/photo-1521146764736-56c929d59c83?w=400&h=400&fit=crop'
    ],
    'aanya.hair', 4.9
  ),
  (
    'Rohan Mehta', 'Barber & Grooming Lead',
    'Sharp fades, beard sculpts, and a hot-towel finish every time.',
    array['Fades', 'Beard sculpt', 'Grooming'],
    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=200&fit=crop',
    array[
      'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?w=400&h=400&fit=crop',
      'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?w=400&h=400&fit=crop'
    ],
    'rohan.cuts', 4.8
  ),
  (
    'Meera Nair', 'Skin & Nails Artist',
    'Glass-skin facials and nail art that pops on the gram.',
    array['Facials', 'Nail art', 'Mani-pedi'],
    'https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?w=200&h=200&fit=crop',
    array[
      'https://images.unsplash.com/photo-1604654894610-df63bc536371?w=400&h=400&fit=crop',
      'https://images.unsplash.com/photo-1632345031435-8727f6897d53?w=400&h=400&fit=crop'
    ],
    'meera.glow', 5.0
  )
) as st(name, title, bio, specialties, avatar_url, portfolio_urls, instagram, rating)
where b.name = 'Glow & Co. — Banjara Hills';

-- -----------------------------------------------------------------------------
-- Phase 2: a few past visits + reviews so the demo stylist profiles, CRM and
-- reports show real data. These are walk-in style customer records keyed by
-- phone (no auth.users), exactly like the front desk creates at booking time.
-- -----------------------------------------------------------------------------
with ins_cust as (
  insert into customers (organization_id, phone, name)
  select o.id, c.phone, c.name
  from organizations o
  cross join (values
    ('+919800000001', 'Isha Reddy'),
    ('+919800000002', 'Karan Shah'),
    ('+919800000003', 'Naomi George')
  ) as c(phone, name)
  where o.name = 'Glow & Co.'
  on conflict (organization_id, phone) do update set name = excluded.name
  returning id, phone
),
seed_rows as (
  select * from (values
    ('+919800000001', 'Signature Haircut & Style', 'Aanya Kapoor', 20, 5, 'Best balayage in Hyderabad, obsessed! '),
    ('+919800000002', 'Beard Sculpt & Trim',       'Rohan Mehta',  12, 5, 'Cleanest fade + hot-towel finish. Will be back.'),
    ('+919800000003', 'Express Glow Facial',        'Meera Nair',    6, 4, 'Glass skin achieved. Booking again next month.')
  ) as t(phone, service_name, stylist_name, days_ago, rating, comment)
),
ins_appt as (
  insert into appointments (organization_id, branch_id, customer_id, service_id, stylist_id, starts_at, ends_at, status)
  select
    b.organization_id, b.id, cu.id, sv.id, st.id,
    now() - (sr.days_ago || ' days')::interval,
    now() - (sr.days_ago || ' days')::interval + (sv.duration_min || ' minutes')::interval,
    'completed'
  from seed_rows sr
  join branches b   on b.name = 'Glow & Co. — Banjara Hills'
  join ins_cust cu  on cu.phone = sr.phone
  join services sv  on sv.branch_id = b.id and sv.name = sr.service_name
  join stylists st  on st.branch_id = b.id and st.name = sr.stylist_name
  returning id, organization_id, branch_id, customer_id, service_id, stylist_id
)
insert into reviews (organization_id, branch_id, appointment_id, customer_id, stylist_id, service_id, rating, comment)
select ia.organization_id, ia.branch_id, ia.id, ia.customer_id, ia.stylist_id, ia.service_id, sr.rating, sr.comment
from ins_appt ia
join ins_cust cu on cu.id = ia.customer_id
join seed_rows sr on sr.phone = cu.phone
on conflict (appointment_id) do nothing;

-- -----------------------------------------------------------------------------
-- Phase 3: a small retail shelf so POS, inventory and low-stock alerts have
-- data. Prices GST-inclusive (like services); goods default to HSN 3305.
-- -----------------------------------------------------------------------------
insert into products (
  organization_id, branch_id, name, sku, category, hsn_sac,
  price_paise, cost_paise, gst_rate, track_stock, stock_qty, low_stock_level, is_retail
)
select
  b.organization_id, b.id, p.name, p.sku, p.category, '3305',
  p.price_paise, p.cost_paise, 18.00, true, p.stock_qty, p.low_stock_level, true
from branches b
cross join (values
  ('Argan Repair Shampoo 250ml',  'GLO-SHM-250', 'Hair care',  85000,  48000, 14, 5),
  ('Hydra Glow Serum 30ml',       'GLO-SER-030', 'Skin care',  120000, 70000, 8,  4),
  ('Beard Oil — Sandalwood 50ml', 'GLO-BRD-050', 'Grooming',   60000,  32000, 3,  5),
  ('Heat-Protect Spray 200ml',    'GLO-HPS-200', 'Hair care',  70000,  38000, 0,  4)
) as p(name, sku, category, price_paise, cost_paise, stock_qty, low_stock_level)
where b.name = 'Glow & Co. — Banjara Hills'
on conflict (branch_id, sku) where sku is not null do nothing;

-- -----------------------------------------------------------------------------
-- Phase 3: a few earnings entries (this month) so the Payroll report has data
-- without needing to ring up live sales. amount = base × rate (tips pass through).
-- -----------------------------------------------------------------------------
insert into commission_entries (
  organization_id, branch_id, stylist_id, kind, base_paise, rate_pct, amount_paise, note, created_at
)
select
  st.organization_id, st.branch_id, st.id, e.kind::earning_kind,
  e.base_paise, e.rate_pct, e.amount_paise, e.note,
  now() - (e.days_ago || ' days')::interval
from stylists st
join branches b on b.id = st.branch_id and b.name = 'Glow & Co. — Banjara Hills'
join (values
  ('Aanya Kapoor', 'service_commission', 67797,  35.00, 23729, 'Signature cut & colour', 3),
  ('Aanya Kapoor', 'tip',                10000,  0.00,  10000, 'Tip',                    3),
  ('Rohan Mehta',  'service_commission', 33898,  30.00, 10169, 'Beard sculpt & trim',    2),
  ('Meera Nair',   'service_commission', 127119, 28.00, 35593, 'Express glow facial',    1),
  ('Meera Nair',   'product_commission', 72034,  10.00, 7203,  'Hydra glow serum',       1)
) as e(stylist_name, kind, base_paise, rate_pct, amount_paise, note, days_ago)
  on e.stylist_name = st.name;

-- -----------------------------------------------------------------------------
-- Phase 3: a demo gift card (linked to a seeded customer) so the gift-cards view
-- and checkout redemption have something to work with. ₹2,000, valid 12 months.
-- -----------------------------------------------------------------------------
with gc as (
  insert into gift_cards (
    organization_id, branch_id, code, initial_paise, balance_paise,
    customer_id, recipient_name, recipient_phone, expires_at, note
  )
  select
    o.id, b.id, 'GC-GIFT-2026', 200000, 200000,
    cu.id, cu.name, cu.phone, now() + interval '12 months', 'Seed demo card'
  from organizations o
  join branches b on b.organization_id = o.id and b.name = 'Glow & Co. — Banjara Hills'
  join customers cu on cu.organization_id = o.id and cu.phone = '+919800000001'
  where o.name = 'Glow & Co.'
  on conflict (organization_id, code) do nothing
  returning id, organization_id, balance_paise
)
insert into gift_card_txns (gift_card_id, organization_id, delta_paise, balance_after, note)
select id, organization_id, balance_paise, balance_paise, 'Issued' from gc;

-- -----------------------------------------------------------------------------
-- Phase 3: a couple of demo coupons (a festival % offer + a flat first-visit
-- discount) so the coupons admin + checkout redemption have something to try.
-- -----------------------------------------------------------------------------
insert into coupons (
  organization_id, code, description, kind,
  percent_off, amount_off_paise, max_discount_paise, min_subtotal_paise,
  ends_at, usage_limit, per_customer_limit
)
select
  o.id, c.code, c.description, c.kind::coupon_kind,
  c.percent_off, c.amount_off_paise, c.max_discount_paise, c.min_subtotal_paise,
  case when c.days_valid > 0 then now() + (c.days_valid || ' days')::interval else null end,
  c.usage_limit, c.per_customer_limit
from organizations o
cross join (values
  ('DIWALI20',  'Diwali festival — 20% off (max ₹500)', 'percent', 20.00, 0,     50000, 100000, 30, 0, 1),
  ('FIRST100',  'First visit — ₹100 off',                'amount',  0.00,  10000, 0,     50000,  0, 0, 1)
) as c(code, description, kind, percent_off, amount_off_paise, max_discount_paise, min_subtotal_paise, days_valid, usage_limit, per_customer_limit)
where o.name = 'Glow & Co.'
on conflict (organization_id, code) do nothing;

-- -----------------------------------------------------------------------------
-- Phase 3: a package template + a demo purchase (5 Glow Facials, Isha Reddy, one
-- session already used) so the catalogue, checkout redemption and customer view
-- all have data to show.
-- -----------------------------------------------------------------------------
with tpl as (
  insert into package_templates (
    organization_id, branch_id, name, service_id, sessions, price_paise, validity_days
  )
  select b.organization_id, b.id, 'Glow Facial ×5', sv.id, 5, 600000, 180
  from branches b
  join services sv on sv.branch_id = b.id and sv.name = 'Express Glow Facial'
  where b.name = 'Glow & Co. — Banjara Hills'
  returning id, organization_id, branch_id, service_id, name, sessions, price_paise
)
insert into customer_packages (
  organization_id, branch_id, template_id, customer_id, service_id, name,
  sessions_total, sessions_used, purchased_paise, expires_at
)
select
  t.organization_id, t.branch_id, t.id, cu.id, t.service_id, t.name,
  t.sessions, 1, t.price_paise, now() + interval '180 days'
from tpl t
join customers cu on cu.organization_id = t.organization_id and cu.phone = '+919800000001';

-- -----------------------------------------------------------------------------
-- Phase 3: a supplier + a demo purchase order (ordered, awaiting delivery) so the
-- procurement views, receiving flow and payables have something to work with.
-- The PO re-stocks the two low/out products. Unit costs are GST-inclusive (landed).
-- -----------------------------------------------------------------------------
with sup as (
  insert into suppliers (
    organization_id, branch_id, name, contact_name, phone, email, gstin,
    address, payment_terms_days, notes
  )
  select
    b.organization_id, b.id, 'Wella Professionals (Distrib.)', 'Vikram Joshi',
    '+919811112222', 'orders@wellapro.in', '36WELLA1234F1Z5',
    'Jubilee Hills, Hyderabad', 15, 'Primary hair-care vendor'
  from branches b
  where b.name = 'Glow & Co. — Banjara Hills'
  returning id, organization_id, branch_id
),
po as (
  insert into purchase_orders (
    organization_id, branch_id, supplier_id, number, status, ordered_at, expected_at,
    notes, subtotal_paise, tax_paise, total_paise
  )
  select
    s.organization_id, s.branch_id, s.id, 'GLO-PO/2026-27/0001', 'ordered', now(),
    (now() + interval '7 days')::date, 'Monthly restock',
    -- 10 × ₹380 + 10 × ₹380 = ₹7,600 incl @18%  ->  taxable ₹6,440 / GST ₹1,160
    644068, 115932, 760000
  from sup s
  returning id, branch_id
)
insert into purchase_order_items (
  purchase_order_id, product_id, description, hsn_sac, qty_ordered, qty_received, unit_cost_paise, gst_rate
)
select
  po.id, p.id, p.name, p.hsn_sac, 10, 0, 38000, 18.00
from po
join products p on p.branch_id = po.branch_id
where p.sku in ('GLO-BRD-050', 'GLO-HPS-200');

-- Advance the per-branch PO counter past the seeded number so next_po_seq() is safe.
update branches set po_seq = 1 where name = 'Glow & Co. — Banjara Hills';

-- -----------------------------------------------------------------------------
-- Phase 3: a membership plan + a demo member (Karan Shah) so the catalogue, the
-- standing-discount auto-apply at checkout and the customer view have data. The
-- ₹2,000/yr "Glow Club" gives 15% off services and 10% off retail.
-- -----------------------------------------------------------------------------
with plan as (
  insert into membership_plans (
    organization_id, branch_id, name, price_paise, duration_days,
    service_discount_pct, product_discount_pct, perks
  )
  select
    b.organization_id, b.id, 'Glow Club — Annual', 200000, 365,
    15.00, 10.00, 'Priority booking + birthday gift'
  from branches b
  where b.name = 'Glow & Co. — Banjara Hills'
  returning id, organization_id, branch_id, name, price_paise, service_discount_pct, product_discount_pct
)
insert into customer_memberships (
  organization_id, branch_id, plan_id, customer_id, name,
  service_discount_pct, product_discount_pct, price_paise, expires_at
)
select
  p.organization_id, p.branch_id, p.id, cu.id, p.name,
  p.service_discount_pct, p.product_discount_pct, p.price_paise, now() + interval '365 days'
from plan p
join customers cu on cu.organization_id = p.organization_id and cu.phone = '+919800000002';

-- -----------------------------------------------------------------------------
-- Phase 4: a second branch so the chain overview consolidates a real network.
-- The seeded owner is org-wide (branch_id null), so they see this branch too.
-- It gets the same service menu; sales accrue once you ring up bills there.
-- -----------------------------------------------------------------------------
update organizations set type = 'chain' where name = 'Glow & Co.';

with branch2 as (
  insert into branches (
    organization_id, name, city, gstin, timezone,
    address, phone, upi_vpa, open_hour, close_hour, invoice_prefix,
    default_service_commission_pct, default_product_commission_pct
  )
  select
    id, 'Glow & Co. — Jubilee Hills', 'Hyderabad', '36ABCDE1234F1Z5', 'Asia/Kolkata',
    'Road No. 36, Jubilee Hills', '+919876543211', 'glowandco2@upi', 10, 20, 'GLO2',
    30, 10
  from organizations where name = 'Glow & Co.'
  returning id, organization_id
)
insert into services (organization_id, branch_id, name, category, price_paise, gst_rate, hsn_sac, duration_min)
select
  b.organization_id, b.id, s.name, s.category, s.price_paise, 18.00, '999721', s.duration_min
from branch2 b
cross join (values
  ('Signature Haircut & Style', 'Hair',     80000,  45),
  ('Global Hair Colour',        'Hair',     350000, 120),
  ('Express Glow Facial',       'Skin',     150000, 60),
  ('Classic Mani + Pedi',       'Nails',    120000, 75),
  ('Beard Sculpt & Trim',       'Grooming', 40000,  30)
) as s(name, category, price_paise, duration_min);

-- -----------------------------------------------------------------------------
-- Phase 4: HQ master catalog — define brand-wide services once and link both
-- branches' existing rows back to them, so a push from /staff/catalog keeps the
-- network in sync. Two services have a locked price (enforced brand-wide); the
-- rest stay locally adjustable.
-- -----------------------------------------------------------------------------
insert into master_services (organization_id, name, category, price_paise, gst_rate, hsn_sac, duration_min, price_locked)
select o.id, m.name, m.category, m.price_paise, 18.00, '999721', m.duration_min, m.locked
from organizations o
cross join (values
  ('Signature Haircut & Style', 'Hair',     80000,  45, false),
  ('Global Hair Colour',        'Hair',     350000, 120, true),
  ('Express Glow Facial',       'Skin',     150000, 60,  false),
  ('Classic Mani + Pedi',       'Nails',    120000, 75,  false),
  ('Beard Sculpt & Trim',       'Grooming', 40000,  30,  true)
) as m(name, category, price_paise, duration_min, locked)
where o.name = 'Glow & Co.';

-- Link every matching branch service to its master template.
update services s
  set master_service_id = ms.id
from master_services ms
where ms.organization_id = s.organization_id
  and ms.name = s.name
  and s.master_service_id is null;

-- -----------------------------------------------------------------------------
-- Phase 4: make the second branch a FRANCHISE (6% royalty + ₹10,000 brand fee)
-- and seed last month's collected statement so the royalties view has data. The
-- basis is illustrative net sales of ₹2,00,000; HQ regenerates from live bills.
-- -----------------------------------------------------------------------------
update branches
  set is_franchise = true, royalty_pct = 6.00, brand_fee_paise = 1000000
  where name = 'Glow & Co. — Jubilee Hills';

insert into royalty_statements (
  organization_id, branch_id, period_month, revenue_basis_paise,
  royalty_pct, royalty_paise, brand_fee_paise, gst_paise, total_paise,
  amount_paid_paise, status, paid_at
)
select
  b.organization_id, b.id,
  to_char((now() at time zone 'Asia/Kolkata') - interval '1 month', 'YYYY-MM'),
  20000000,                       -- basis: ₹2,00,000 net sales
  6.00, 1200000,                  -- royalty 6% = ₹12,000
  1000000,                        -- brand fee ₹10,000
  396000,                         -- GST 18% on (₹12,000 + ₹10,000) = ₹3,960
  2596000,                        -- total ₹25,960
  2596000, 'paid', now()
from branches b
where b.name = 'Glow & Co. — Jubilee Hills'
on conflict (branch_id, period_month) do nothing;

-- -----------------------------------------------------------------------------
-- Phase 4: network settlement — an illustrative cross-branch gift-card balance for
-- last month (a card sold at Banjara Hills was redeemed at Jubilee Hills, so HQ
-- shows Banjara owing Jubilee). HQ regenerates from live redemptions.
-- -----------------------------------------------------------------------------
insert into gift_card_settlements (
  organization_id, period_month, issuing_branch_id, redeeming_branch_id, amount_paise, status
)
select
  iss.organization_id,
  to_char((now() at time zone 'Asia/Kolkata') - interval '1 month', 'YYYY-MM'),
  iss.id, red.id, 250000, 'open'           -- ₹2,500 redeemed cross-branch
from branches iss
join branches red
  on red.organization_id = iss.organization_id
  and red.name = 'Glow & Co. — Jubilee Hills'
where iss.name = 'Glow & Co. — Banjara Hills'
on conflict (organization_id, period_month, issuing_branch_id, redeeming_branch_id) do nothing;

-- -----------------------------------------------------------------------------
-- Phase 4: marketing — a couple of birthdays on file, an enabled birthday +
-- win-back automation, and one past campaign, so the marketing view has data.
-- -----------------------------------------------------------------------------
update customers set dob = '1998-06-22' where phone = '+919800000001';
update customers set dob = '1995-11-09' where phone = '+919800000002';

insert into automations (organization_id, kind, is_enabled, config, body)
select o.id, a.kind::automation_kind, a.enabled, a.config::jsonb, a.body
from organizations o
cross join (values
  ('birthday', true,  '{}',          'Happy birthday, {name}! 🎉 Celebrate with a treat at {salon} — enjoy a special birthday offer this month. 💜'),
  ('winback',  true,  '{"days":60}', 'We miss you, {name}! It''s been a while — come back to {salon} and enjoy 15% off your next visit. 💜')
) as a(kind, enabled, config, body)
where o.name = 'Glow & Co.'
on conflict (organization_id, kind) do nothing;

insert into campaigns (organization_id, name, segment, body, audience_count, sent_count, status, sent_at)
select o.id, 'Monsoon glow offer', 'all',
  'Hi {name}! Beat the monsoon dullness at {salon} — 20% off all facials this week. Book now 💜',
  3, 3, 'sent', now() - interval '5 days'
from organizations o
where o.name = 'Glow & Co.';

-- -----------------------------------------------------------------------------
-- Phase 5: dynamic pricing — a weekend/evening peak surcharge and a weekday
-- afternoon off-peak discount on the Banjara Hills branch, so the booking quote
-- and checkout show adjusted prices. Weekday mask: bit0=Mon … bit6=Sun.
--   Sat+Sun = bits 5,6 = 96; Mon–Fri = bits 0..4 = 31.
-- -----------------------------------------------------------------------------
insert into pricing_rules (organization_id, branch_id, label, weekday_mask, start_hour, end_hour, adjust_pct, priority)
select b.organization_id, b.id, r.label, r.mask, r.sh, r.eh, r.pct, r.prio
from branches b
cross join (values
  ('Weekend evening peak', 96, 17, 21,  15, 10),
  ('Weekday afternoon lull', 31, 12, 16, -20,  0)
) as r(label, mask, sh, eh, pct, prio)
where b.name = 'Glow & Co. — Banjara Hills';
