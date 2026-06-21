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

# 3. Run the database migration
#    Option A — Supabase SQL editor: paste supabase/migrations/0001_init_multitenant.sql
#    Option B — Supabase CLI:
#      supabase link --project-ref <your-ref>
#      supabase db push

# 4. Start the dev server
npm run dev
```

Open http://localhost:3000 — the landing page links to the `/book` flow, which
reads the live service catalog from Supabase.

## Project structure

```
src/
  app/
    layout.tsx        # mobile-first root layout (viewport, theme color)
    page.tsx          # landing — "Book your look in < 60s"
    book/page.tsx     # Phase 1 booking stub (service picker, reads Supabase)
    globals.css       # design tokens, dark mode, thumb-friendly components
  lib/supabase/
    client.ts         # browser client (anon key, RLS-gated)
    server.ts         # server client (cookie-based session)
supabase/
  migrations/
    0001_init_multitenant.sql   # schema + RLS (HQ → franchisee → branch)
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
