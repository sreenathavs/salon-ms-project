# Product Requirements Document (PRD)
## Salon Management System (SalonMS)

| Field | Value |
|-------|-------|
| Document version | 1.0 |
| Date | 2026-06-21 |
| Status | Draft |
| Owner | Product |
| Target market | India 🇮🇳 (Tier 1, 2 & 3 cities) |
| Currency | INR (₹) |

---

## 1. Overview

### 1.1 Problem statement
India's salon and beauty market is large, fast-growing, and overwhelmingly unorganized — from neighbourhood parlours and barber shops to fast-growing chains (Lakmé, Naturals, Jawed Habib, Green Trends, Enrich). Most run on phone calls, paper registers, WhatsApp chats, spreadsheets, and disconnected tools. This leads to double-booked appointments, no-shows, poor inventory control, cash leakage, no GST-compliant billing, no visibility into staff performance, and weak customer retention. Existing global tools are priced and designed for Western markets and ignore Indian realities — UPI payments, WhatsApp-first communication, GST invoicing, regional languages, and price sensitivity. There is no affordable, India-native system tying together scheduling, payments, inventory, staff, and marketing.

### 1.2 Goal
Build a single web + mobile platform that lets a salon run its entire operation: take bookings, manage staff schedules, process payments, track inventory, and grow repeat business through CRM and marketing — while giving owners clear reporting.

### 1.3 Vision
The default operating system for India's beauty and grooming businesses — affordable enough for a single-chair barber in a Tier-3 town, scalable to a national multi-branch chain or franchise, UPI- and WhatsApp-native, GST-ready, and so delightful to book with that a Gen Z client never thinks of calling.

### 1.4 India market context
The product's design choices are grounded in how India actually transacts and communicates:

- **UPI is the default payment rail.** PhonePe, Google Pay, and Paytm dominate; UPI QR codes are universal even at the smallest shops. Cash is still significant, especially in Tier 2/3. Cards are a minority.
- **WhatsApp is the communication layer.** Most salons already coordinate bookings over WhatsApp. WhatsApp Business is the highest-engagement, lowest-cost channel — far ahead of email; SMS is regulated (TRAI DLT) and best as fallback.
- **GST compliance is mandatory** for registered businesses — GST invoices with CGST/SGST/IGST, HSN/SAC codes, and filing-ready reports.
- **Mobile-first, often the only device.** Android dominates; many users are on mid-range phones and patchy 4G. Low-bandwidth, data-light, offline-tolerant design matters.
- **Price-sensitive market.** Low ARPU; pricing must be affordable (₹ per month) with a freemium/entry tier. Salons resist per-seat Western pricing.
- **Multilingual.** Hindi + major regional languages (Tamil, Telugu, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi) alongside English; bilingual UI is expected.
- **Home/at-home services** (Urban Company–style) are a growing segment worth accommodating.

### 1.5 Primary audience lens — Indian Gen Z (born ~1997–2012)
The product is designed first for a Gen Z and younger-Millennial clientele in urban and semi-urban India — the fastest-growing segment of salon spend with the highest digital expectations. Their behaviors shape the requirements:

- **Phone-call averse, chat-native.** They will abandon a salon that requires a phone call. Booking must be 100% self-service, mobile-first, and completable in under 60 seconds — and many expect to book/confirm over **WhatsApp**.
- **Visual-first.** They choose services from photos/videos (looks, before/after, stylist portfolios), not text price lists. Discovery is **Instagram/YouTube**-driven.
- **UPI-native, instant payments.** **UPI (PhonePe/GPay/Paytm), UPI QR, and Indian BNPL (Simpl, LazyPay, Amazon Pay Later)** are expected; typing card numbers feels broken.
- **Social proof drives decisions.** Google reviews, ratings, "book the look," and shareable results matter more than ads.
- **Value-conscious & deal-seeking.** Transparent pricing, offers/coupons, and student discounts drive choice; they compare before booking.
- **Gamified loyalty.** Points, streaks, tiers, and rewards surfaced in-app/WhatsApp — not a paper punch card.
- **Privacy-aware.** They expect clear consent and control over their data (now backed by India's DPDP Act, 2023) and minimal notification spam.

---

## 2. Goals & Success Metrics

| Objective | Metric | Target (12 mo post-launch) |
|-----------|--------|---------------------------|
| Reduce no-shows | No-show rate | < 8% (from typical 15–20%) |
| Increase booking convenience | % bookings via self-service (online/app) | > 70% |
| Booking is effortless | Time to complete a first booking | < 60 seconds |
| Mobile-first reality | % of client bookings from mobile | > 85% |
| Delightful UX | Booking-flow completion rate (started → confirmed) | > 90% |
| Improve retention | Repeat customer rate | +20% |
| Loyalty engagement | % active clients enrolled in loyalty | > 50% |
| Digital payments | % of payments via UPI/online (vs cash) | > 60% |
| WhatsApp engagement | Reminder/confirmation read rate on WhatsApp | > 85% |
| GST compliance | % invoices GST-compliant for registered salons | 100% |
| Operational efficiency | Time spent on admin/scheduling | -40% |
| Adoption | Active salons | 500 paying salons (Tier 1, 2 & 3) |
| Reliability | Booking system uptime | 99.9% |
| Accessibility | WCAG conformance | 2.2 AA |

---

## 3. Target Users & Personas

| Persona | Role | Key needs |
|---------|------|-----------|
| **Owner / Manager** | Runs the business | Reporting, staff management, revenue visibility, GST/cash control, multi-branch control |
| **Receptionist / Front desk** | Books & checks in clients | Fast booking, calendar view, GST billing, UPI/cash handling, walk-in handling |
| **Stylist / Service provider** | Delivers services | Personal schedule, client history, commission tracking; a portfolio that markets them |
| **Aisha, 21 — Gen Z client (primary)** | Books services for herself | Book in seconds on her phone (or via WhatsApp) with no call; pick a look from photos; pay with UPI/BNPL; reschedule herself; earn visible rewards; grab offers; share results; minimal spam |
| **Returning client (Millennial+)** | Books services | Easy online/WhatsApp booking, reminders, loyalty rewards, saved history & preferences |
| **Franchisor / Brand HQ** | Operates the brand across franchised + company-owned locations | Brand-wide control of catalog/pricing/branding, franchise onboarding, royalty & fee collection, cross-location reporting, compliance/standards enforcement, network-wide loyalty |
| **Franchisee / Branch owner** | Runs one or more locations under the brand | Local autonomy within brand rules, own staff/inventory/schedule, local promos, per-location P&L, royalty visibility |

---

## 4. Scope

### 4.1 In scope
Appointment scheduling, staff management, service catalog, POS & billing, inventory, customer CRM, online/self-service booking, notifications, reporting, **multi-branch and franchise management (brand HQ → franchisee → branch hierarchy, including royalty/fee handling)**, marketing tools.

### 4.2 Out of scope (initial)
- Full accounting/payroll suite (integrate with QuickBooks/Xero instead)
- Native hardware POS terminals (support standard card readers via payment processor)
- E-commerce/product webshop (later consideration)
- Full franchise legal/contract lifecycle management (FDD authoring, e-signature) — track agreement metadata only

---

## 5. Functional Requirements

### 5.1 Appointment & Scheduling
- Calendar views (day/week/month) per staff and per resource (chair/room).
- Create, reschedule, cancel, drag-and-drop appointments.
- Walk-in and waitlist handling.
- Service duration, buffer/cleanup time, and staff availability rules.
- Double-booking prevention and conflict detection.
- Recurring appointments.

### 5.2 Online / Self-Service Booking *(Gen Z–critical)*
- Public booking page + PWA per salon (and per branch); mobile-first, no app install required.
- **Sub-60-second booking flow:** pick service → see real-time availability → confirm → pay, in as few taps as possible.
- Guest checkout — book without creating an account up front; one-tap account creation via **mobile-number OTP** or Google.
- **WhatsApp booking** — discover, book, and confirm through a WhatsApp Business flow / chatbot (a primary channel in India).
- Real-time availability based on staff + service.
- **Visual service selection** — choose by photo/look and stylist portfolio, not just a text price list.
- "Book the look" — book directly from a portfolio post or a stylist's profile.
- Customer self-booking, self-rescheduling, and self-cancellation within policy (zero phone calls).
- Deposit/prepayment at booking (configurable), via **UPI / wallets / Indian BNPL**.
- Bilingual UI (English + regional language) for the booking flow.
- Smart suggestions: nearest available slot, "rebook your usual," and add-on prompts.

### 5.3 Staff Management
- Staff profiles, roles, and permissions (RBAC).
- Working hours, shifts, time-off, and break management.
- Service-to-staff mapping (who can perform what).
- Commission and tip tracking.

### 5.4 Service Catalog & Pricing
- Services and categories with price, duration, and description.
- Packages and bundles.
- Variable pricing by staff tier or membership.

### 5.5 Point of Sale (POS), Payments & GST Billing
- Checkout for services + retail products in one cart.
- Discounts, coupons, GST, tips (with easy preset tip options).
- **UPI-first payments** — dynamic UPI QR, UPI collect/intent (PhonePe, Google Pay, Paytm), plus cards (RuPay/Visa/Mastercard), wallets, cash, and gift cards.
- **Indian BNPL** (Simpl, LazyPay, Amazon Pay Later) and EMI on cards for higher-ticket packages.
- Payment gateway integration (Razorpay / PayU / Cashfree / Paytm).
- Contactless / **pay-by-link sent over WhatsApp** so clients can pay from their own phone.
- Split payments and partial payments; split-the-bill with friends.
- **GST-compliant invoices** — CGST/SGST/IGST breakup, HSN/SAC codes, GSTIN, sequential invoice numbering; share via WhatsApp/print/email.
- Cash management / day-close (cash vs UPI vs card reconciliation) to reduce leakage.
- Refunds and voids (incl. UPI refunds).

### 5.6 Inventory Management
- Product catalog with SKU, cost, retail price, stock levels.
- Stock deduction on retail sale and on service consumption (back-bar).
- Low-stock alerts and reorder thresholds.
- Purchase orders and supplier records.

### 5.7 Customer Relationship Management (CRM)
- Customer profiles: contact, preferences, allergies/notes, photos.
- Full visit and purchase history, including a personal "look book" of past results.
- **Gamified loyalty** — points, tiers, streaks, badges, and surprise rewards surfaced in-app (not a paper punch card).
- Memberships and prepaid packages.
- Segmentation (e.g., lapsed clients, top spenders).

### 5.8 Notifications & Reminders
- Automated appointment confirmations and reminders — **WhatsApp-first** (highest engagement in India), with push/in-app, then SMS/email as fallback.
- WhatsApp Business API integration with approved message templates; SMS via **DLT/TRAI-registered** templates and sender IDs.
- Per-channel client preferences and easy opt-out; frequency caps to avoid spam.
- Conversational/two-way messaging on WhatsApp (confirm, reschedule, or ask a question) instead of phone calls.
- No-show / cancellation follow-ups.
- Re-booking nudges ("time for your next haircut/facial").

### 5.9 Marketing
- Campaigns over **WhatsApp / SMS (DLT-compliant) / email** to segments.
- Promotions, discount codes, **festival/seasonal offers** (Diwali, wedding season, etc.), student discounts, referral programs.
- Birthday/anniversary automations.
- Google review request automation post-visit.

### 5.10 Reporting & Analytics
- Revenue by day/service/staff/branch; cash vs UPI vs card split.
- **GST reports** — GSTR-ready summaries (output tax, HSN/SAC-wise) and tax liability.
- Appointment metrics (utilization, no-shows, lead time).
- Staff performance and commission reports.
- Inventory and product sales reports.
- Customer retention/cohort reports.
- Exportable (CSV/PDF); export to Tally/Zoho Books for accounting.

### 5.11 Multi-Branch, Chain & Franchise
**Organization hierarchy:** Brand / HQ → Franchise group (franchisee) → Branch / location. Company-owned and franchised locations coexist in one model. RBAC and data isolation respect this hierarchy at every level.

**Branch / chain (company-owned):**
- Central dashboard across all branches.
- Per-branch catalog, staff, hours, and pricing overrides.
- Consolidated and per-branch reporting; compare branch performance.
- Move/transfer staff and inventory between branches; shared client profiles across branches (with consent).
- Book across branches ("find the soonest slot at any nearby location").

**Franchise (franchised locations):**
- Franchise onboarding/offboarding workflow for new franchisees and locations.
- **Brand standards:** HQ-controlled master catalog, branding (logo/colors/imagery), service standards, and policy templates pushed to franchisees.
- **Local autonomy within guardrails:** franchisees control local staff, schedule, inventory, and (where permitted) local pricing/promotions; HQ sets what is locked vs. editable.
- **Royalty & fee management:** automatic calculation and reporting of royalties and marketing/brand fees (e.g., % of revenue or flat fee) per location; statements and collection tracking.
- **Network-wide loyalty & gift cards** redeemable across all locations, with cross-location settlement.
- HQ vs. franchisee vs. branch-level roles, permissions, and data visibility.
- Brand-wide reporting and league tables; compliance/standards monitoring across the network.
- Per-location P&L and royalty visibility for each franchisee.

### 5.12 Administration & Settings
- Salon profile, business hours, **Indian holiday calendar** (national + regional festivals).
- **GST configuration** — GSTIN, GST rates per service/product, HSN/SAC codes, composition vs regular scheme.
- Currency (₹), locale, and language configuration (English + regional).
- Cancellation/no-show/deposit policies.
- Integrations (payment gateways, WhatsApp Business, Google reviews, calendar, accounting — Tally/Zoho Books).

### 5.13 Social, Discovery & Engagement *(Gen Z growth engine)*
- **Visual stylist & salon profiles** — photo/video portfolios, before/after galleries, specialties.
- Ratings & reviews with photos; verified post-visit reviews surfaced on booking pages.
- "Book the look" from portfolio posts; save/favorite looks and stylists.
- **Shareable results** — clients can share their look and a referral link to social/WhatsApp (Instagram/YouTube Shorts-friendly).
- Referral program with rewards for both sides (shared over WhatsApp).
- Login via mobile-number OTP / Google; social embeds ("Book" button for Instagram/Google Business Profile/link-in-bio).
- Transparent, all-in (GST-inclusive) pricing shown upfront (no surprises at checkout).

---

## 6. UX & Design Principles
The experience is a first-class requirement, not a coat of paint. Every client-facing flow is held to these standards.

| Principle | What it means in practice |
|-----------|---------------------------|
| **Mobile-first, thumb-first** | Designed for one-handed phone use; primary actions reachable in the thumb zone; responsive up to desktop. |
| **Speed is a feature** | Book in < 60s and < 5 taps; instant feedback; optimistic UI; perceived load minimized with skeletons. |
| **Visual over textual** | Lead with imagery (looks, portfolios, before/after). Photos sell services better than price lists. |
| **Frictionless entry** | Guest checkout, social/passwordless login, autofill, saved payment methods. No forced sign-up walls. |
| **Conversational, not bureaucratic** | Plain, warm microcopy; chat-style interactions; no jargon or "form-filling" feel. |
| **Accessible & inclusive** | WCAG 2.2 AA, dynamic type, sufficient contrast, screen-reader support, inclusive imagery and gender-neutral options. |
| **Delight & personality** | Tasteful motion, haptics, celebratory moments (booking confirmed, reward unlocked) — without slowing the flow. |
| **Dark mode & theming** | Dark mode by default option; per-salon light branding (logo/colors) within accessible constraints. |
| **Trust & transparency** | All-in pricing, clear cancellation terms, visible reviews, explicit data/consent controls. |
| **Respectful by default** | Notifications opt-in and capped; no dark patterns; easy cancel/reschedule. |

> **Two-sided design note:** Client-facing surfaces optimize for delight and speed; staff/owner-facing surfaces (calendar, POS, admin) optimize for density, speed, and learnability (core flows learnable in < 30 min). The same design system serves both with different information density.

---

## 7. Non-Functional Requirements

| Category | Requirement |
|----------|-------------|
| Performance | Booking/calendar actions < 1s; page loads < 2s |
| Availability | 99.9% uptime for booking & checkout |
| Security | Encryption in transit/at rest; RBAC; PCI-DSS-compliant payments (via gateway); audit logs |
| Privacy | **India DPDP Act, 2023 compliance** — consent management, data principal rights (access/correction/erasure), notice; data export/delete |
| Data residency | Store Indian users' personal data in-region (India data centres) per DPDP expectations |
| Scalability | Support 10k+ salons; **hierarchy-aware multi-tenancy (brand → franchisee → branch) with strict data isolation** designed in from day one |
| Usability | Mobile-first; client booking in < 60s / < 5 taps; staff can learn core flows in < 30 min |
| Accessibility | WCAG 2.2 AA; dynamic type, contrast, screen-reader support |
| UX performance | Client booking flow interactive in < 1.5s on a **mid-range Android over 4G**; smooth 60fps interactions |
| Low-bandwidth | **Data-light, works on patchy networks**; lightweight pages/images, optimistic UI, retries |
| Localization | INR (₹) + Indian number format (lakh/crore); multi-language (English + Hindi & major regional languages); IST/timezone-aware |
| Reliability | Automated backups; no lost bookings during failover |
| Offline | Graceful degradation / read-only fallback for front desk; PWA caching for client app |

---

## 8. Assumptions & Dependencies
- Payments via an Indian gateway (Razorpay / PayU / Cashfree / Paytm) supporting **UPI, cards, wallets, BNPL** — no card data stored directly.
- WhatsApp Business API via a BSP (e.g., Gupshup, Interakt, AiSensy); SMS via **DLT-registered** templates; email/push as secondary.
- Hosted on **Netlify** (frontend/edge) with **Supabase** (Postgres, Auth, Storage, Realtime, Edge Functions) as the backend/DB; Supabase project provisioned in the **Mumbai (ap-south-1) region** for data residency. Multi-tenant SaaS; client app delivered as a PWA first.
- Customers have Android smartphones and a UPI app; WhatsApp is the preferred notification channel.
- GST e-invoicing/HSN rules as applicable to salon services and retail products.

## 9. Risks
| Risk | Mitigation |
|------|------------|
| Low staff adoption due to complexity / low digital literacy | Prioritize fast, simple, bilingual flows; WhatsApp-based onboarding; strong support |
| Gen Z clients churn if UX is mediocre | Treat UX/speed as a P0 requirement; usability-test the booking flow continuously |
| Price sensitivity / low ARPU | Affordable ₹ tiers + freemium entry; keep variable costs (WhatsApp/SMS) low |
| WhatsApp template approval & policy changes | Maintain approved templates; multi-BSP fallback; respect opt-in |
| SMS DLT/TRAI compliance | Use registered headers/templates; route via compliant providers |
| GST rule changes | Configurable tax engine; keep HSN/SAC and rates updatable |
| Cash-heavy operations bypass the system | Easy day-close/cash reconciliation; incentivize UPI capture |
| Salons lack quality photos for visual UX | Provide stock/templated imagery and easy photo-capture/upload tools |
| Data migration from registers/spreadsheets | Provide CSV/Excel importers |
| Payment/PCI compliance | Use certified Indian gateways; never store raw card data |

---

## 10. Open Questions
- Single vertical (hair/unisex salon) first, or include spa/nails/grooming & at-home services from day one?
- Pricing model: flat ₹ tiers vs per-branch; what's the freemium boundary?
- Which integration first — Tally vs Zoho Books — for accounting?
- Which WhatsApp BSP and payment gateway to standardize on?
- Native Android app vs. PWA-only for clients — and how soon?

---

## 11. Technology Stack & Architecture

**Decision:** Host on **Netlify**, with **Supabase** as the backend and database. Serverless/JAMstack — no servers to manage, scales with the SaaS, and keeps fixed costs low (aligned with the low-ARPU constraint).

| Layer | Choice | Notes |
|-------|--------|-------|
| **Hosting / CDN** | **Netlify** | Hosts the web client (PWA) + Netlify Functions/Edge Functions; global CDN for fast static delivery, preview deploys, CI/CD from Git |
| **Frontend** | **Next.js (React) + TypeScript**, PWA | Sub-60s booking, data-light, installable on Android; deploys natively to Netlify |
| **Database** | **Supabase Postgres** | Relational fit for scheduling, catalog, GST billing; **Row-Level Security (RLS)** enforces hierarchy-aware multi-tenancy (HQ → franchisee → branch) |
| **Auth** | **Supabase Auth** | Phone/OTP + Google login (matches mobile-OTP requirement); JWT carries org/branch claims for RLS |
| **Storage** | **Supabase Storage** | Service photos, stylist portfolios, look book, invoices/PDFs |
| **Realtime** | **Supabase Realtime** | Live slot availability, calendar updates, waitlist |
| **Server logic** | **Supabase Edge Functions** (Deno) | Payment webhooks (Razorpay/Cashfree), GST invoice generation, WhatsApp/BSP calls, royalty calc |
| **Region** | **Supabase Mumbai (ap-south-1)** | Personal data stays in-India for **DPDP Act** residency |

**India-specific caveats this stack introduces:**
- **PII processing location:** Netlify Functions (AWS Lambda) default to US regions and region pinning is limited on lower tiers. Keep personal-data processing in **Supabase Edge Functions (Mumbai)** and the RLS-protected DB — use Netlify functions only for non-PII/edge logic so data residency holds.
- **OTP/SMS via DLT:** Supabase Auth's built-in phone provider isn't DLT-aware. Wire OTP delivery through a **DLT-registered Indian SMS provider / BSP** (custom SMS hook) to stay TRAI-compliant.
- **Payments:** Use server-side **Edge Functions + webhooks** for Razorpay/Cashfree/PayU; never handle raw card data in the client (PCI scope stays with the gateway).
- **Multi-tenancy:** Model the HQ→franchisee→branch hierarchy as RLS policies + JWT claims from day one (Phase 1), even though franchise *features* ship in Phase 4.

---

# Phased Feature Roadmap

Features are prioritized using a value-vs-effort lens, sequenced so each phase ships a usable product. Because the product is **Gen Z–first and India-native**, self-service mobile booking, **UPI payments, WhatsApp notifications, and GST billing** are treated as core MVP — not later polish. A fast booking experience and a compliant bill are both part of the MVP's definition of done.

## Phase 1 — MVP (Run the salon + clients book themselves) — *"A salon can run on it, and Gen Z can book it"*
**Goal:** Replace the paper register, take appointments online with a delightful mobile flow, bill with GST, and collect via UPI.

| Priority | Feature |
|----------|---------|
| P0 | **Mobile-first, data-light design system & component library (WCAG 2.2 AA, bilingual, dark mode)** — foundation for every flow |
| P0 | Salon setup & admin (profile, hours, **GSTIN/GST config**, locale/language) |
| P0 | Staff profiles, roles & basic RBAC |
| P0 | Service catalog with **photos** (services, categories, price, duration) |
| P0 | Appointment scheduling — calendar, create/edit/cancel/reschedule, conflict prevention |
| P0 | Staff working hours & availability |
| P0 | **Online/self-service booking — < 60s mobile flow, real-time availability, guest checkout, mobile-OTP login** |
| P0 | Customer records (basic profile + visit history) |
| P0 | POS / checkout with **UPI (QR + collect) + cards + cash**, **GST-compliant invoices** |
| P0 | Automated confirmations & reminders — **WhatsApp-first** (+ SMS/email fallback, DLT-compliant) |

**Exit criteria:** A front desk can run a full day on it with GST bills and UPI collection *and* a new Gen Z client can discover, book, and pay from their phone (or WhatsApp) in under a minute without calling.

## Phase 2 — Retention & engagement — *"They come back, and they bring friends"*
**Goal:** Reduce no-shows and build loyalty/social loops that keep clients returning.

| Priority | Feature |
|----------|---------|
| P0 | No-show / cancellation policies + deposits/prepayment (via **UPI / Indian BNPL**) |
| P0 | **Gamified loyalty** — points, tiers, streaks, in-app/WhatsApp rewards |
| P1 | **WhatsApp booking flow / chatbot** |
| P1 | Visual stylist/salon profiles & portfolios + "book the look" |
| P1 | Google reviews & ratings (verified, post-visit) |
| P1 | Referral program + shareable results (WhatsApp/social) |
| P1 | Customer CRM enhancements (preferences, notes, look book) |
| P1 | Two-way / conversational messaging on WhatsApp |
| P1 | Walk-in & waitlist management |
| P2 | Basic reporting (revenue, appointments, no-shows, cash vs UPI) |

**Exit criteria:** >70% of bookings are self-service, no-show rate drops, and loyalty + referrals are driving repeat visits.

## Phase 3 — Commerce & operations depth — *"Run the whole business"*
**Goal:** Full retail, inventory, and staff/financial operations.

| Priority | Feature |
|----------|---------|
| P0 | Inventory management (stock, back-bar, low-stock alerts) |
| P0 | Retail product sales in POS + combined checkout |
| P1 | Indian BNPL/EMI + pay-by-link (WhatsApp) / split-the-bill at checkout |
| P1 | Commission & tip tracking + payroll-ready reports |
| P1 | Gift cards, memberships & prepaid packages |
| P1 | Discounts, coupons, festival/seasonal offers, packages/bundles |
| P1 | Advanced reporting + **GST/GSTR-ready reports & Tally/Zoho export** |
| P2 | Purchase orders & supplier management |

**Exit criteria:** Owner has full financial + inventory visibility; retail is fully supported.

## Phase 4 — Multi-branch, franchise & growth — *"Scale from one chair to a network"*
**Goal:** Support chains and franchises, plus the marketing engine and native apps that power network growth.

| Priority | Feature |
|----------|---------|
| P0 | Organization hierarchy (HQ → franchisee → branch) + hierarchical RBAC & data isolation |
| P0 | Multi-branch / chain management & consolidated reporting |
| P1 | Cross-branch booking & shared client profiles |
| P1 | Franchise: HQ master catalog/branding/policy push with local-override guardrails |
| P1 | Franchise: royalty & brand-fee calculation, statements & collection tracking |
| P1 | Network-wide loyalty & gift cards (cross-location settlement) |
| P1 | Franchise onboarding/offboarding workflow + brand-standards/compliance monitoring |
| P1 | Marketing campaigns (WhatsApp/SMS/email) + lifecycle automations (birthday, lapsed, win-back, festival) |
| P1 | Social embeds — "Book" button for Instagram/Google Business Profile/link-in-bio |
| P2 | Native Android app (client + staff) |
| P2 | Accounting integrations (**Tally / Zoho Books**) |
| P2 | Cohort/retention analytics |

**Exit criteria:** A franchisor can run a network of company-owned and franchised locations — central brand control, local autonomy, automated royalties, and cross-location loyalty — and grow it with automated, social-driven marketing.

## Phase 5 — Differentiation (Future / nice-to-have)
| Feature |
|---------|
| AI-driven scheduling optimization & demand forecasting |
| AI style recommendations & virtual try-on / AR previews |
| Smart re-booking & churn-prediction nudges |
| Dynamic pricing by demand/time |
| Open API & marketplace integrations |
| Franchise/royalty management |

---

## Prioritization Rationale
- **Phase 1** is bigger than a typical MVP on purpose: for an India-native, Gen Z audience, paper booking isn't enough — the **mobile self-service flow, UPI payments, WhatsApp reminders, GST billing, and the design system** are all part of the minimum viable product. A clunky flow or a non-compliant bill fails the core audience.
- **Phase 2** attacks no-shows and builds the retention + social loops (loyalty, reviews, referrals) that are Gen Z's actual decision drivers and have the highest ROI.
- **Phase 3** monetizes retail and gives owners the financial control that justifies the subscription.
- **Phase 4** unlocks expansion revenue by serving chains and franchises (HQ control + franchisee autonomy + royalties + network loyalty) alongside growth loops (social/marketing/native apps). The multi-tenant data model is hierarchy-aware from Phase 1 so this layer slots in without a rewrite.
- **Phase 5** is competitive differentiation (AI, AR) once the fundamentals are mature.

> **Priority legend:** P0 = must-have for the phase to ship; P1 = important; P2 = include if capacity allows.
