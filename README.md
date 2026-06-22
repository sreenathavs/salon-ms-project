# SalonMS

India-native, Gen Z-first **salon management SaaS**. Next.js (PWA) + Supabase, hosted on Netlify.

See [PRD.md](PRD.md) for the full product spec, roadmap, and architecture rationale.

## Stack

| Layer | Tech |
|-------|------|
| Frontend / PWA | Next.js (App Router) + TypeScript |
| Hosting / CDN | Netlify |
| DB / Auth / Storage / Realtime | Supabase (Postgres) — **Mumbai (ap-south-1)** for DPDP residency |
| Multi-tenancy | Postgres **Row-Level Security** (org → branch → role) |

## Prerequisites

- Node.js 20+
- A Supabase project (create it in the **Mumbai / ap-south-1** region)
- A Netlify account (for deploy)

## Local setup

```powershell
# 1. Install deps
npm install

# 2. Configure environment
Copy-Item .env.example .env.local
# then edit .env.local with your Supabase URL + keys

# 3. Run the database migration + seed
#    Option A — Supabase SQL editor: paste, in order:
#       supabase/migrations/0001_init_multitenant.sql
#       supabase/migrations/0002_loyalty.sql
#       supabase/migrations/0003_referrals.sql
#       supabase/migrations/0004_stylists.sql
#       supabase/migrations/0005_waitlist.sql
#       supabase/migrations/0006_admin_pos.sql
#       supabase/migrations/0007_reviews.sql
#       supabase/migrations/0008_payments_deposits.sql
#       supabase/migrations/0009_messaging.sql
#       supabase/migrations/0010_inventory_retail.sql
#       supabase/migrations/0011_commissions_tips.sql
#       supabase/migrations/0012_gift_cards.sql
#       supabase/migrations/0013_coupons.sql
#       supabase/migrations/0014_packages.sql
#       supabase/migrations/0015_purchase_orders.sql
#       supabase/migrations/0016_memberships.sql
#       supabase/migrations/0017_payment_links.sql
#       supabase/migrations/0018_chain.sql
#       supabase/migrations/0019_franchise_royalty.sql
#       supabase/migrations/0020_marketing.sql
#       supabase/seed.sql
#    Option B — Supabase CLI:
#       supabase link --project-ref <your-ref>
#       supabase db push      # migrations
#       # then run seed.sql in the SQL editor (or `supabase db reset` to auto-seed)

# 4. Enable phone auth
#    Supabase dashboard -> Authentication -> Providers -> Phone (enable).
#    (Built-in SMS is NOT DLT-compliant — swap a DLT provider before launch.)

# 5. Start the dev server
npm run dev
```

### Tests

The business logic lives in **pure, dependency-free engines** under `src/lib/**`
(money/GST, loyalty, pricing, predictions, cohorts, settlement, CSV/XML exports,
API-key crypto, …). These are unit-tested with **Vitest** — no DB or network needed:

```bash
npm test          # run the whole suite once (153 tests across 27 modules)
npm run test:watch
```

Tests are co-located as `src/lib/**/<name>.test.ts`. The I/O wrappers (Supabase
reads/writes, route handlers, server actions) are intentionally thin — they call
into the tested engines — and are covered by `npm run typecheck` + `npm run build`
rather than mocked unit tests.

Open http://localhost:3000 and walk the Phase 1 booking flow:

```
/                      landing — "Book your look in < 60s"
/book                  pick a service (live catalog)
/book/[serviceId]      pick a date + available time slot
/login                 mobile-OTP login (prompted at confirm if needed)
/book/[serviceId]/confirm   review + confirm (server action writes the booking)
/book/confirmed        success screen
```

### Phase 2 — Gamified loyalty

Confirming a booking now also credits loyalty points (best-effort, idempotent
per appointment). Customers see their balance, tier, and streak — and redeem
points for vouchers:

```
/rewards               balance, tier progress, visit streak, reward catalog
/rewards/redeemed      issued voucher code (show at the salon)
```

The rules (earn rate, tiers, streaks, multipliers) live in
[src/lib/loyalty/engine.ts](src/lib/loyalty/engine.ts) as pure functions; the
award/redeem persistence is in `src/lib/loyalty/award.ts` and
`src/app/rewards/actions.ts`. Earn = 1 pt / ₹10, ×1.0–1.5 by tier (Bronze →
Platinum on lifetime points), plus a milestone bonus every 3rd visit within a
45-day window. Customer-facing reads/writes go service-role (a customer is not
an org member), same as booking. **Deposits / paid redemptions are deferred** —
no payment gateway is wired in this phase.

### Phase 2 — Referrals

Every customer gets a shareable code (`/rewards` → "Invite friends"). A
`?ref=CODE` link drops the code into a cookie (middleware); when a brand-new
customer books their first visit, both sides earn points via the same loyalty
ledger (a `bonus` transaction). Logic in
[src/lib/loyalty/referral.ts](src/lib/loyalty/referral.ts); unique on
`referee_customer_id` keeps it idempotent.

### Phase 2 — Stylist profiles & "book the look"

```
/stylists              the artist roster (avatars, specialties, ratings)
/stylists/[id]         profile + portfolio gallery → "Book with {name}"
```

Picking a stylist threads `?stylist=ID` through the booking flow; availability
then reflects that stylist's calendar and the appointment records `stylist_id`.
Profiles are marketing content, read service-role (standalone from staff
`memberships` so they publish without an auth login and seed cleanly).

### Phase 2 — Walk-in & waitlist

```
/book/[serviceId]/waitlist   customer self-join when nothing fits (no login needed)
/waitlist/joined             confirmation
/staff/waitlist              front-desk queue: add walk-ins, notify → seat → serve
```

`/staff/waitlist` uses the normal (RLS) client — staff are org members, so they
only ever see their own branch's queue. Customer self-join runs service-role.
**Staff access needs a `memberships` row for your auth user** (the salon admin
UI that provisions staff is a parked Phase 1 item).

The booking write uses `SUPABASE_SERVICE_ROLE_KEY` server-side (a client isn't an
org member, so RLS would otherwise block the insert) — make sure it's set in
`.env.local`.

### Phase 2 — Reviews & ratings

After a completed visit, a customer rates the experience (and the artist):

```
/review/[appointmentId]   1–5 stars + optional note (gated on the customer's mobile)
```

The review is keyed to the appointment (one per visit, editable), written
service-role (a customer isn't an org member). Real ratings then roll up onto
the public **stylist profile** (live average + recent comments, falling back to
the seeded rating until the first review lands) and into the staff reports. The
aggregation is pure ([src/lib/reviews/engine.ts](src/lib/reviews/engine.ts)).
Staff hand out the review link post-checkout via an **"Ask for a ⭐ review"**
`wa.me` button on the invoice (absolute link built from the request host).

### Phase 2 — Customer CRM

```
/staff/customers        searchable list: visit count, last visit, lifetime spend
/staff/customers/[id]   profile: loyalty tier/points, full visit history, invoices
```

RLS-scoped (staff are org members), with per-customer visits/spend aggregated
in-app from appointments + invoices.

### Phase 2 — Reports (owner/manager)

```
/staff/reports          today + month revenue, GST collected, avg ticket,
                        top services, appointment outcomes, customer rating
```

Admin-gated, per-branch. A working summary built from paid invoices, line items,
appointments and reviews (IST day/month windows) — not a GSTR filing.

### Phase 2 — No-show deposits (provider-agnostic payments)

Owners set a flat **deposit** per branch (`/staff/settings`, ₹; 0 = off). When
set, online booking routes the client through a deposit step before the slot is
confirmed:

```
/book/deposit/[appointmentId]   pay the deposit to confirm (credited at checkout)
```

Payments go through a **provider-agnostic seam**
([src/lib/payments/](src/lib/payments/)): the active rail is chosen at runtime via
`PAYMENT_PROVIDER`. A **`stub`** adapter settles inline for dev/sandbox (no real
charge); Razorpay/Cashfree implement the same `PaymentProvider` interface and
settle via webhook later — **no gateway is hard-coded**. Every attempt is a row
in the `payments` ledger; a paid deposit is credited against the bill at checkout
(the invoice shows deposit paid + balance).

### Phase 2 — Automated WhatsApp (pluggable outbox)

Customer messages are **queued** in a durable `message_outbox`, decoupled from
delivery:

```
booking_confirmation   queued when a booking is confirmed
booking_reminder       queued ~24h before the appointment
/staff/messages        the message log (status, body, provider) + "Send queued now"
/api/notify/dispatch    cron: enqueue due reminders + drain the outbox (CRON_SECRET)
```

A **pluggable BSP adapter** ([src/lib/notify/bsp.ts](src/lib/notify/bsp.ts))
drains the queue, selected by `WHATSAPP_BSP`. Real WhatsApp Business delivery
needs a **BSP** (Gupshup/Interakt/AiSensy) **+ DLT-registered templates** (TRAI)
— until those credentials exist, the **`stub`** adapter simulates delivery so the
pipeline runs end-to-end (rows show *Sent · stub*). Point any scheduler at
`/api/notify/dispatch` (header `x-cron-secret` or `?key=`). The manual `wa.me`
share links remain as the one-tap fallback.

### Phase 5 — Open API & marketplace integrations

A scoped, key-authenticated **`/api/v1`** so a salon's own website or a marketplace
partner can read the menu + live availability and push bookings:

```
GET  /api/v1/services                                   (read)  active menu
GET  /api/v1/availability?service=<id>&date=YYYY-MM-DD   (read)  open slots + dynamic price
POST /api/v1/bookings  { service, start, customer{phone,name} }  (write) create a booking
```

```
/staff/api  (admin) Mint / revoke keys, choose read vs write scope and an
            optional branch scope. The raw key is shown exactly once.
```

**Security:** only a **SHA-256 hash** of each key is stored (the raw `slm_…` key is
revealed once via a short-lived httpOnly cookie, never persisted); requests send
`Authorization: Bearer <key>`; the route hashes + looks it up with the service-role
client (partners have no Supabase session) and enforces the key's **org / branch /
scope** in code. A per-key **fixed-window rate limit** (120/min) and `last_used_at`
are updated atomically by the `api_key_touch()` SECURITY DEFINER function. Keys live
in `api_keys` (migration 0024); crypto/auth helpers are in
[src/lib/api/keys.ts](src/lib/api/keys.ts) + [src/lib/api/auth.ts](src/lib/api/auth.ts).
Bookings reuse the same validation, dynamic pricing, loyalty and WhatsApp-confirmation
paths as the in-app flow.

### Phase 5 — Dynamic pricing by demand/time

A **rate-card layer over services**: peak / off-peak rules that move a service's
GST-inclusive price for slots in a weekday × hour window.

```
/staff/pricing  (admin, per-branch) Define peak surcharges / off-peak discounts;
                see what's active right now. Built to pair with the Demand forecast.
```

A rule carries a **weekday mask + hour window + percentage** (e.g. *Sat–Sun 5–9pm
+15%*, *Mon–Fri 12–4pm −20%*) and a priority for overlaps. The same pure engine
([src/lib/pricing/dynamic.ts](src/lib/pricing/dynamic.ts)) runs at **both** the public
booking quote ([/book/.../confirm](src/app/book/[serviceId]/confirm/page.tsx)) and at
**checkout**, so the customer is billed exactly what they were quoted for that slot.
Adjusting the *inclusive* price keeps GST correct — the tax is still backed out
downstream. Products and prepaid/package sessions are never surcharged. Rules are a
**public rate card** (read-anyone, admin-write) in `pricing_rules` (migration 0023);
no price is stored on the appointment, so the rate card stays the single source of truth.

### Phase 5 — Demand forecasting & smart scheduling

The other half of the "AI" promise, again with **no LLM and no external service** —
the booking history *is* the model:

```
/staff/forecast  (admin, per-branch) Weekly demand rhythm → a 7-day booking
                 forecast, a weekday × hour heatmap, staffing pressure, and quiet
                 slots worth an off-peak offer.
```

From the last 12 weeks of (non-cancelled) appointments the engine builds a
**weekday × hour demand grid**, forecasts the **next 7 days** from each weekday's
average, finds the **peak hour per day**, and ranks the **busiest / quietest** open
slots. A light **staffing-pressure** check compares the busiest hour's average demand
to the active-stylist count and flags when the rush outstrips the roster; quiet slots
link to Coupons / Marketing to pull demand in. All maths is pure and deterministic in
[src/lib/predict/demand.ts](src/lib/predict/demand.ts) (IST weekday/hour bucketing,
grid, day stats, forecast, ranking).

### Phase 5 — Smart re-booking & churn-prediction nudges

Differentiation that needs **no LLM and no external service** — a client's own
visit history is the model:

```
/staff/rebook  (admin, per-branch) Each customer's booking cadence → who's due
               back now, who's overdue, who's drifting — with a one-tap WhatsApp nudge.
```

For every customer the engine learns the **average interval** between completed
visits and their **regularity** (consistency of spacing), predicts the **next due
date**, and buckets them: *due now / overdue / at risk* (missed a full cycle). The
nudge window **scales with each client's own cadence**, so a fortnightly regular and
a quarterly one are each reached at the right moment. The nudge message pre-fills
their **usual service**. All maths is pure and deterministic in
[src/lib/predict/rebook.ts](src/lib/predict/rebook.ts); the page reuses the existing
`wa.me` seam, and once a BSP is connected these can fire automatically from Marketing.

### Phase 4 — Multi-branch / chain overview

Run a network from one screen — consolidated totals plus a per-branch breakdown,
and grow the chain by adding branches:

```
/staff/chain                 network revenue/GST/bills/avg ticket + per-branch table (month/FY)
                             consolidated CSV export (branch=all) + "Add a branch"
/api/reports/export?branch=all   sales register / GSTR-1 / HSN across every branch
```

The org → branch hierarchy and **org-wide** memberships (`branch_id null`) exist
from Phase 1, so an owner already sees every branch through `app_branch_ids()`.
This layer adds the missing pieces: a `branch_insert` RLS policy so an owner/manager
can add a branch from the app, a pure cross-branch rollup
([src/lib/reports/chain.ts](src/lib/reports/chain.ts)), and an `branch=all`
consolidated export. New branches appear automatically for the org-wide owner —
no extra membership needed.

### Phase 4 — Cross-branch booking & shared client profiles

```
/book                        multi-branch brand: pick a location first, then that branch's menu
/staff/customers/[id]        "visited across the chain" + branch labels on each visit/invoice
```

Customers are **org-scoped** (keyed by mobile), and booking upserts the customer by
org + phone, so a guest who books at any branch builds **one shared profile** —
visit history, spend, loyalty and stored-value all roll up network-wide already.
This commit adds the chain-aware UX: a **location step** in booking (a single-branch
brand skips it), and branch attribution on the customer page (which locations they've
visited, and the branch on each appointment/invoice) so front desk at any location
sees the whole relationship.

### Phase 4 — Franchise royalty & brand-fee statements

HQ charges each **franchised** branch a royalty plus a flat brand fee, period by
period, and tracks collection:

```
/staff/franchise   HQ: per-branch terms (royalty % + brand fee), generate a month's
                   statements, record collection. Franchisee: view own statements.
```

Per-branch terms live on the branch (`is_franchise`, `royalty_pct`,
`brand_fee_paise`). Generating a month snapshots each franchised branch's **net
sales** (ex-GST taxable value of paid bills in the IST month) as the royalty basis,
then `royalty + brand fee + 18% GST` (the fee is a taxable licensing supply, SAC
997336) into a `royalty_statements` row — amounts snapshotted so later term edits
don't rewrite history. Math is pure in
[src/lib/franchise/engine.ts](src/lib/franchise/engine.ts); the rollup reuses the
same paid-invoice basis as chain reporting. **HQ** is an org-wide owner
(`branch_id null`); terms/generate/collect are gated to HQ, while a branch-scoped
franchisee sees only their own statements (RLS).

### Phase 4 — Social embeds (the “Book” button everywhere)

Turns the existing public `/book` flow into something a salon can drop into every
channel clients find them on:

```
/staff/share   copyable brand + per-branch booking links, a self-styled HTML "Book"
               button to embed, ready-to-paste bio/Google copy, WhatsApp share.
```

Per-branch links deep-link past the location step (`/book?branch=<id>`). The embed
is a self-contained inline-styled `<a>` (renders identically in a website,
Linktree, or email); the same link drops into a Google Business Profile as the
appointment URL. Copy/link builders are pure in
[src/lib/share/embed.ts](src/lib/share/embed.ts). Links use the request host by
default, or a pinned **`NEXT_PUBLIC_SITE_URL`** for a custom domain — no new public
surface, just packaging.

### Phase 4 — Network-wide loyalty & gift-card settlement

Gift cards and loyalty are already **org-scoped** — a card sells at one branch and
redeems at any other, points accrue brand-wide. The chain piece is **inter-branch
settlement**: when a card sold (cash banked) at branch A is honoured at branch B, A
owes B. Pure reconciliation — nothing changes at checkout:

```
/staff/settlement   HQ: generate a month's cross-branch gift-card balances, see each
                    branch's net position, mark pairs settled; loyalty liability snapshot.
```

A redemption is a negative `gift_card_txns` row carrying the invoice (→ redeeming
branch); the card carries the issuing branch. Generating a month nets these into
directed pairs (issuer owes redeemer) snapshotted in `gift_card_settlements`, plus a
per-branch **net position**. Settlement math is pure in
[src/lib/settlement/engine.ts](src/lib/settlement/engine.ts). The page also shows the
network **loyalty liability** — total outstanding points, an estimated ₹ value
(derived from active cash rewards), and where points accrued this month for cost
allocation. RLS: a branch sees settlements it's party to; **HQ** (org-wide) sees all
and runs generation/settlement.

### Phase 4 — Cohort & retention analytics

Turns the visit history you already capture into a loyalty picture — no new tables,
just reporting over **paid bills tied to a customer**:

```
/staff/analytics  New vs returning this month, repeat rate, lapsed (90d) clients,
                  avg visits & spend per customer, and a cohort retention heatmap.
```

A customer's **cohort** is the month of their first bill; the heatmap shows, for each
cohort, how many came back in each later month (M0 is always 100%). Lapsed clients
(no visit in 90 days) link straight to **Marketing** for a win-back. All maths is pure
in [src/lib/analytics/cohorts.ts](src/lib/analytics/cohorts.ts) (cohort matrix +
retention summary over the last 12 months, IST month buckets); the page is admin-only
and per-branch. Walk-ins billed without a saved profile aren't attributed to a cohort.

### Phase 4 — Tally Prime & Zoho Books native imports

Beyond the GST CSVs, the export route now emits each accounting tool's **own import
format** so a bookkeeper can pull a month's sales in one click:

- **Tally Prime** — a `Vouchers` **XML** payload (`?type=tally`): one Sales voucher
  per paid bill, Party (debtor) Dr against Sales + CGST/SGST/IGST credits. It balances
  exactly because `total = taxable + tax` (discount already netted into taxable).
- **Zoho Books** — an `Invoices` **CSV** (`?type=zoho`): one row per line item with
  Zoho's columns, GST-**exclusive** unit price + GST rate (so Zoho re-applies tax to
  the same totals), GST treatment, GSTIN and **Place of Supply** mapped from the GSTIN
  state code.

Both builders are pure in [src/lib/reports/accounting.ts](src/lib/reports/accounting.ts)
(XML escaping, Tally's debit-negative sign convention, the GST state-code table). No
vendor SDK or API — the salon imports the file into whichever tool it already runs.

### Phase 4 — HQ master catalog & push-to-branches

HQ defines the brand's service menu once and pushes it across every branch,
keeping names, categories, GST and durations consistent — with a price guardrail:

```
/staff/catalog   HQ: maintain master services + push to selected (or all) branches.
                 Brand fields always sync; price locks/overrides are enforced.
```

Each branch keeps its own `services` row (bookings, invoices and RLS unchanged) but
linked back to a `master_services` template via `master_service_id`. A **push**
forces the brand fields and either adopts the master price (new or HQ-**locked**) or
preserves a branch's **local override** (`price_overridden`, set when a branch edits
an unlocked price in Settings). Locked prices are read-only at the branch and reclaim
the price on the next push. Decision logic is pure in
[src/lib/catalog/engine.ts](src/lib/catalog/engine.ts); the catalog is org-scoped and
management is gated to **HQ** (an org-wide owner/manager, `branch_id null`).

### Phase 4 — Marketing campaigns & lifecycle automations

Reaches customers through the same outbox + BSP seam as reminders:

```
/staff/marketing   compose a campaign to a segment (all / lapsed / active) + send;
                   toggle birthday / win-back / festival automations
/api/notify/dispatch   cron runs automations (+ reminders) then drains the outbox
```

A **campaign** resolves its audience (customers with a phone in the chosen segment —
lapsed = no visit in 60+ days, active = within 30) and enqueues a personalised
message each (`{name}` / `{salon}`), logged with audience/sent counts.
**Automations** run on the scheduled dispatch: **birthday** (DOB on the customer
record — captured on the customer page), **win-back** (lapsed after N days), and
**festival** (a date you set). A `marketing_sends` unique row per
(customer, kind, period) makes every automation idempotent — it fires once and
never repeats. Segment/templating math is pure
([src/lib/marketing/segments.ts](src/lib/marketing/segments.ts)); the runner is
[run.ts](src/lib/marketing/run.ts). Delivery still goes through the BSP adapter
(stub simulates; a DLT-registered WhatsApp BSP slots in behind it).

### Phase 3 — Retail products & inventory (combined POS)

The salon can now sell **retail goods** alongside services and track **stock**:

```
/staff/settings  → Products   catalogue CRUD (price incl. GST, cost, HSN, low-stock, retail/back-bar)
/staff/inventory              stock levels, low-stock alerts, receive deliveries, adjust (stock take)
/staff/sale                   walk-in retail sale (products only) → GST invoice
/staff/checkout/[id]          appointment bill now takes retail products too (combined checkout)
```

Products mirror services — prices are **GST-inclusive** and flow through the same
[gst.ts](src/lib/billing/gst.ts) split, so a single invoice can mix services and
goods (`invoice_items.product_id`). Every stock change goes through one atomic,
branch-authorised `apply_stock_movement()` (SECURITY DEFINER) that updates on-hand
quantity **and** writes an auditable `stock_movements` ledger row (purchase / sale
/ adjustment). Sales draw down stock automatically; low/out-of-stock items are
flagged on the Inventory page and blocked from over-selling. Pure helpers
(stock status, inventory value, margin) live in
[src/lib/inventory/engine.ts](src/lib/inventory/engine.ts).

### Phase 3 — Commission & tip tracking (payroll-ready)

Stylists earn **commission** on what they sell and keep **tips**, all booked to an
earnings ledger that a payroll report sums per person:

```
/staff/settings  → Stylist commission   branch default % + per-stylist override (service / retail)
/staff/checkout/[id]                     attribute the serving stylist + add a tip
/staff/sale                              optional "sold by" + tip on walk-in retail
/staff/payroll                           per-stylist commission + tips for the month (admin)
```

Commission is computed on the **ex-GST, post-discount** value of each line
([src/lib/commissions/engine.ts](src/lib/commissions/engine.ts)) at checkout and
written to the `commission_entries` ledger (service / product commission + tip),
so payroll is a simple date-windowed sum — no recomputation. Rates resolve
per-stylist with a branch-default fallback. Tips sit **outside** the GST math
(not a taxable supply): the invoice shows *Total → Tip → Amount paid*.

### Phase 3 — Gift cards (stored-value, prepaid)

Sell stored-value cards and redeem them as a tender at checkout:

```
/staff/gift-cards            sell a card (auto code, optional recipient + expiry), list & void
/staff/checkout/[id]         redeem a card by code against the balance (after any deposit)
/staff/sale                  redeem a card on walk-in retail too
/staff/customers/[id]        a customer's cards & balances
```

**GST treatment matters here.** A gift card is a multi-purpose voucher: money in
at issue is a **liability, not revenue**, so selling one is not a tax invoice. GST
is accounted on the underlying supply when the card is **redeemed**, so at
checkout the card acts purely as a **tender** — it lowers the cash collected
without changing the invoice's taxable value or GST. The invoice shows
*Total → Tip → Deposit → Gift card → Amount paid*. Every issue/redeem is a row in
`gift_card_txns`; cards are **org-scoped** (redeemable at any branch of the brand).
Pure helpers (redeemable, applicable amount, effective status) live in
[src/lib/giftcards/engine.ts](src/lib/giftcards/engine.ts).

### Phase 3 — Coupons, discounts & festival offers

Run discount codes (percent or flat ₹) with eligibility rules, redeemed at the till:

```
/staff/coupons               create/edit codes (percent or ₹ off, caps, min bill, validity, usage limits)
/staff/checkout/[id]         enter a code → validated & applied to the bill
/staff/sale                  coupons work on walk-in retail too
```

A coupon yields a discount on the **GST-inclusive** subtotal that flows straight
into the existing invoice discount — `computeInvoice()` allocates it across lines
and backs GST out correctly, so **no special tax handling** is needed. Eligibility
(active, festival window, minimum bill, total + per-customer usage limits) is pure
and testable in [src/lib/coupons/engine.ts](src/lib/coupons/engine.ts); an invalid
or expired code **stops checkout with a clear message** rather than silently
failing. Every use is logged in `coupon_redemptions` (which drives the limits) and
stamped on the invoice. Codes are org-scoped (valid across the brand).

### Phase 3 — Advanced reporting + GST/Tally-ready export

The owner report (`/staff/reports`, admin) now switches between **this month** and
**this financial year** and breaks the money down: service vs **retail** revenue,
discounts given, tips, gift cards (sold / redeemed / outstanding liability), and
coupon usage — alongside the existing revenue, GST, top services, outcomes and
rating.

It also produces **downloadable CSVs** (UTF-8 with BOM, so Excel opens them clean;
import-friendly for **Tally / Zoho Books**) via an admin-gated route handler
[/api/reports/export](src/app/api/reports/export/route.ts):

```
?type=register   sales / invoice register — one row per bill (taxable, CGST/SGST/IGST, total, payment)
?type=gstr1      GSTR-1 B2C(S) summary — taxable + tax grouped by GST rate
?type=hsn        HSN/SAC summary — GSTR-1 table 12 (qty, taxable, tax by HSN × rate)
?type=tally      Tally Prime "Vouchers" XML — one balanced Sales voucher per bill   (Phase 4 P2)
?type=zoho       Zoho Books "Invoices" CSV — one row per line item, Zoho's columns  (Phase 4 P2)
```

The aggregations (rate/HSN summaries, register, CSV quoting) are pure and testable
in [src/lib/reports/gst.ts](src/lib/reports/gst.ts); intra-state tax splits into
CGST+SGST, inter-state into IGST. These are a **working summary to file from**, not
an automated filing.

### Phase 3 — Prepaid packages

Sell prepaid session bundles (e.g. "5 facials") and spend them down at the till:

```
/staff/packages              admin: package catalogue (service, sessions, price, validity); sell to a customer
/staff/checkout/[id]         redeem 1 session when the booked service matches → that line is billed at ₹0
/staff/customers/[id]        a customer's packages & sessions remaining
```

**GST treatment:** a package for a *specific* service is a single-purpose voucher,
so the time of supply is the **sale** — selling one issues a normal GST invoice
(taxed at the service's rate). Redeeming a session then bills that service at **₹0**
(already taxed), so there's no double charge and no revenue double-count. Each
redemption decrements the balance and logs a `package_redemptions` row; pure
helpers (sessions left, usable, status) live in
[src/lib/packages/engine.ts](src/lib/packages/engine.ts).

### Phase 3 — Suppliers & purchase orders

Run procurement on top of the existing stock ledger — keep a vendor directory,
raise POs, receive deliveries into stock and track what you owe:

```
/staff/suppliers             admin: vendor directory (contact, GSTIN, net-N payment terms)
/staff/purchase-orders       admin: payables total + low-stock hint; raise a PO (product qty × landed cost)
/staff/purchase-orders/[id]  receive a delivery (full/partial), record supplier payments, cancel
```

Receiving reuses the same `apply_stock_movement()` RPC as ad-hoc receipts (reason
`purchase`), so every delivery lands in one auditable ledger and refreshes each
product's last cost. Line unit costs are **GST-inclusive** (landed); tax is backed
out for the **input-tax-credit** view. PO numbers come from an atomic, authorised
`next_po_seq()` per branch (`PREFIX-PO/FY/0001`). Status rolls
ordered → part-received → received from the receipts; pure helpers (outstanding,
receipt status, totals, payable) live in
[src/lib/purchasing/engine.ts](src/lib/purchasing/engine.ts).

### Phase 3 — Memberships

Sell paid plans that grant a **standing discount** for a validity window, applied
automatically whenever the member checks out:

```
/staff/memberships           sell a plan to a customer; admin: plan catalogue + members list
/staff/checkout/[id]         member banner; the plan's % off is folded into the bill automatically
/staff/sale                  walk-in retail honours the member's retail discount too
/staff/customers/[id]        a customer's memberships & benefit
```

**GST treatment:** the membership fee is a taxable supply of service, so the time
of supply is the **sale** — selling a plan issues a normal GST invoice (fee taxed
at its rate, SAC 999599). The standing benefit then reduces the **taxable value**
of the member's future bills — an inclusive-subtotal discount folded into the same
pool as coupons/manual discounts, so there's no special tax handling at redemption.
Benefit %s are snapshotted onto each `customer_memberships` row (so later plan
edits don't change a sold membership); the best active plan is picked at checkout
([src/lib/memberships/engine.ts](src/lib/memberships/engine.ts),
[apply.ts](src/lib/memberships/apply.ts)).

### Phase 3 — Pay-by-link & split-the-bill

Collect a bill through shareable links instead of one tender at the counter:

```
/staff/checkout/[id]   choose "Pay by link / split the bill" + a split count (1–10)
/staff/invoice/[id]    the issued (unpaid) bill lists each link with Open / Share-on-WhatsApp
/pay/[token]           public page (no login) — amount, UPI intent, "I've paid · confirm"
```

Picking the link method issues the invoice **unpaid** and mints links over the
balance after any deposit/gift card — one "Full payment" link, or N "Share i of n"
links whose paise sum back to the balance exactly
([src/lib/payments/links.ts](src/lib/payments/links.ts)). Each link settles through
the **same provider seam** as deposits ([createPayment](src/lib/payments/index.ts));
the **stub** settles inline so the whole flow works in dev, and a real gateway
(Razorpay/Cashfree) slots in behind the interface and settles via webhook. When the
last pending share clears, the invoice flips to **paid**
([settleLink.ts](src/lib/payments/settleLink.ts)). Tokens are 96-bit and unguessable;
the public page reads/settles service-role (the payer isn't an org member).

### Phase 1 (finished) — front desk: admin, calendar, POS & GST invoices

The staff/owner side now exists end-to-end under `/staff` (all RLS-scoped — staff
are org members):

```
/staff                       front-desk home (claims pending invites; tiles)
/staff/setup                 stand up a salon — creates org + branch + owner membership
/staff/settings              salon profile, GST/UPI/hours, services CRUD, staff invites (owner/manager)
/staff/calendar              day view: confirm / complete / no-show / cancel + front-desk booking
/staff/checkout/[id]         review bill, apply discount, pick UPI/cash/card → issue invoice
/staff/invoice/[id]          printable GST invoice (CGST/SGST/IGST) + WhatsApp share
```

**Onboarding & RBAC.** A logged-in user with no membership runs `/staff/setup` to
create a salon and become its **owner** (provisioned via the service-role client,
since they aren't a member yet). Owners/managers invite colleagues by mobile
number (`staff_invites`); when that number next logs in, `/staff` **claims** the
invite and creates the membership — no Supabase auth-admin API needed. The
`app_admin_org_ids()` RLS helper gates branch-settings/staff writes to
owner/manager.

**POS & GST.** Service prices are stored **GST-inclusive** (the all-in price the
customer sees), so tax is backed out at checkout — pure math in
[src/lib/billing/gst.ts](src/lib/billing/gst.ts) (intra-state CGST+SGST by
default, IGST option). Invoice numbers are allocated by an atomic, authorised
`next_invoice_seq()` (SECURITY DEFINER) per branch, formatted `PREFIX/FY/0001`.
**UPI** uses a gateway-free `upi://pay` intent built from the branch VPA
([src/lib/billing/upi.ts](src/lib/billing/upi.ts)) — it opens any UPI app with the
amount pre-filled; reconciliation stays manual until a gateway is wired.

**WhatsApp (manual fallback).** Automated WhatsApp Business messaging needs a BSP
+ DLT-registered templates (deferred). Until then,
[src/lib/notify/whatsapp.ts](src/lib/notify/whatsapp.ts) builds `wa.me` share
links so staff (or the customer) send the confirmation/bill in one tap — surfaced
on the confirmed page, the calendar, and the invoice.

> **Seeded brand vs. staff access:** the seed creates a customer-facing demo brand
> (services + stylists) but no owner (seeding an `auth.users` row is out of scope).
> To manage it, either run `/staff/setup` for a fresh brand, or insert a membership
> for your auth UID against the seeded org.

## Project structure

```
src/
  app/
    layout.tsx        # mobile-first root layout (viewport, theme color)
    page.tsx          # landing — "Book your look in < 60s"
    book/             # booking flow (service → slot → confirm → deposit → confirmed)
    globals.css       # design tokens, dark mode, thumb-friendly components
    rewards/          # Phase 2 loyalty: balance/tier/streak + redeem + invite
    stylists/         # Phase 2 stylist profiles + "book the look" + reviews
    review/           # Phase 2 customer review flow (rate a completed visit)
    pay/              # Phase 3 public pay-by-link page (/pay/[token]) — no login
    staff/            # front desk: home, setup, settings, calendar, checkout, invoice, waitlist, customers,
                      #   reports, messages, inventory, sale, payroll, gift-cards, coupons, packages,
                      #   suppliers, purchase-orders, memberships, chain, franchise, catalog,
                      #   settlement, share, analytics, rebook, forecast, pricing, api, marketing
  lib/supabase/
    client.ts         # browser client (anon key, RLS-gated)
    server.ts         # server client (cookie-based session)
  lib/loyalty/
    engine.ts         # pure rules: points, tiers, streaks, multipliers, referral
    award.ts          # credit points for a visit / bonus (service-role, idempotent)
    referral.ts       # attribute + reward referrals on first booking
  lib/reviews/
    engine.ts         # pure rating aggregation: average, histogram, stars
  lib/inventory/
    engine.ts         # pure stock helpers: status, reorder, inventory value, margin
  lib/commissions/
    engine.ts         # pure commission/tip math: effective rate, amount, earnings summary
    record.ts         # persist a bill's commission + tip to the earnings ledger
  lib/giftcards/
    engine.ts         # pure gift card helpers: redeemable, applicable amount, status
    redeem.ts         # apply a card to a bill as a tender + write its ledger row
  lib/coupons/
    engine.ts         # pure coupon eligibility + discount math
    apply.ts          # resolve a code (lookup + usage limits) and record a redemption
  lib/reports/
    gst.ts            # pure GST aggregations (rate/HSN summary, register) + CSV builder
    accounting.ts     # pure Tally Prime voucher XML + Zoho Books invoice CSV builders
    chain.ts          # pure cross-branch rollup: per-branch summary + network totals
  lib/franchise/
    engine.ts         # pure royalty/brand-fee math: royalty, fee breakdown, outstanding
  lib/catalog/
    engine.ts         # pure master-catalog push: brand fields, price lock/override
  lib/settlement/
    engine.ts         # pure cross-branch netting + loyalty liability estimate
  lib/share/
    embed.ts          # pure booking links, embeddable button, social copy
  lib/analytics/
    cohorts.ts        # pure cohort matrix + retention summary (new/returning/lapsed)
  lib/predict/
    rebook.ts         # pure per-customer cadence → predicted-due + churn tier (no LLM)
    demand.ts         # pure weekday×hour demand grid, 7-day forecast, staffing pressure
  lib/pricing/
    dynamic.ts        # pure peak/off-peak rule matching + GST-inclusive price adjust
    load.ts           # thin loader: active pricing_rules → engine shape (keeps engine pure)
  lib/api/
    keys.ts           # mint + SHA-256 hash API keys (raw key never stored), scope helpers
    auth.ts           # Bearer-key auth + org/branch/scope enforce + rate limit for /api/v1
  lib/marketing/
    segments.ts       # pure segments (lapsed/active/birthday) + message templating
    run.ts            # lifecycle automations runner (birthday/win-back/festival)
  lib/packages/
    engine.ts         # pure prepaid-package helpers: sessions left, usable, status
  lib/purchasing/
    engine.ts         # pure PO helpers: outstanding, receipt status, totals, payable
  lib/memberships/
    engine.ts         # pure membership helpers: active, benefit %, best plan
    apply.ts          # resolve a customer's standing benefit + discount for a bill
  lib/payments/
    provider.ts       # provider-agnostic PaymentProvider interface
    stub.ts           # sandbox adapter (settles inline, no real charge)
    index.ts          # provider selector + createPayment (records to ledger)
    links.ts          # pure split-the-bill math (split, outstanding, settled)
    createLinks.ts    # mint pay-by-link rows for an invoice balance (single / split)
    settleLink.ts     # settle a link via the provider + close the invoice when done
  lib/notify/
    whatsapp.ts       # wa.me share-link + message builders (manual fallback)
    bsp.ts            # pluggable WhatsApp/SMS sender (stub simulates delivery)
    outbox.ts         # enqueue + drain message_outbox; due-reminder enqueue
  lib/billing/
    gst.ts            # pure GST-inclusive split, invoice numbering, ₹ formatting
    upi.ts            # gateway-free upi://pay intent builder
  lib/staff/
    context.ts        # staff membership + accessible branches
    invites.ts        # claim staff invites -> memberships (service-role)
  app/api/notify/dispatch/route.ts   # cron: reminders + outbox drain (CRON_SECRET)
  app/api/reports/export/route.ts    # admin export: register/GSTR-1/HSN CSV + Tally XML + Zoho CSV
  app/api/v1/                        # Phase 5 public API: services, availability, bookings (key-auth)
supabase/
  migrations/
    0001_init_multitenant.sql   # schema + RLS (HQ → franchisee → branch)
    0002_loyalty.sql            # loyalty accounts, ledger, rewards, redemptions
    0003_referrals.sql          # referral codes + referrals table
    0004_stylists.sql           # stylist profiles + appointments.stylist_id
    0005_waitlist.sql           # walk-in & waitlist queue
    0006_admin_pos.sql          # branch settings, staff invites, POS invoices + GST
    0007_reviews.sql            # post-visit reviews & ratings
    0008_payments_deposits.sql  # provider-agnostic payments + no-show deposits
    0009_messaging.sql          # outbound message outbox (WhatsApp/SMS)
    0010_inventory_retail.sql   # retail products, stock ledger, combined POS
    0011_commissions_tips.sql   # stylist commission rates, tips, earnings ledger
    0012_gift_cards.sql         # stored-value gift cards + redemption ledger
    0013_coupons.sql            # discount codes / festival offers + redemption log
    0014_packages.sql           # prepaid session packages + redemption log
    0015_purchase_orders.sql    # suppliers + purchase orders (receive into stock ledger)
    0016_memberships.sql        # membership plans + customer memberships (standing discount)
    0017_payment_links.sql      # pay-by-link & split-the-bill (public /pay/[token])
    0018_chain.sql              # Phase 4: branch_insert policy (owner adds branches)
    0019_franchise_royalty.sql  # Phase 4: franchise terms on branches + royalty statements
    0020_marketing.sql          # Phase 4: campaigns, lifecycle automations, dedupe log
    0021_master_catalog.sql     # Phase 4: HQ master services + push-to-branches (linked)
    0022_network_settlement.sql # Phase 4: cross-branch gift-card settlement statements
    0023_dynamic_pricing.sql    # Phase 5: peak/off-peak pricing_rules (public rate card)
    0024_public_api.sql         # Phase 5: api_keys (hashed) + api_key_touch() rate-limit RPC
```

## Multi-tenancy model

The `memberships` table maps each user to an `organization` and optionally a
`branch` with a `role`. RLS helper functions (`app_org_ids()`,
`app_branch_ids()`) drive every policy:

- **Branch-scoped** members (e.g. a receptionist) see only their branch.
- **Org-wide** members (`branch_id is null`, e.g. brand HQ / owner) see all
  branches in the organization.

Franchise **features** (royalties, master-catalog push, network loyalty) ship in
**Phase 4**, but this isolation boundary exists from Phase 1.

## India-specific notes (carried from the PRD)

- **Data residency:** keep PII processing in Supabase Edge Functions (Mumbai),
  not Netlify Functions (US-default).
- **OTP/SMS:** route OTP through a **DLT-registered** Indian provider/BSP, not
  Supabase's default phone provider.
- **Payments:** handle Razorpay/Cashfree via server-side webhooks; never touch
  raw card data client-side.
- **Money:** stored in **paise** (integers) to avoid float errors; GST rate +
  HSN/SAC tracked per service.

## Deploy to Netlify

1. Push to a Git repo and "Import from Git" in Netlify.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and
   `SUPABASE_SERVICE_ROLE_KEY` as environment variables.
3. Netlify auto-detects Next.js (`@netlify/plugin-nextjs`) and deploys.
