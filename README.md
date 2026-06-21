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

Open http://localhost:3000 and walk the Phase 1 booking flow:

```
/                      landing — "Book your look in < 60s"
/book                  pick a service (live catalog)
/book/[serviceId]      pick a date + available time slot
/login                 mobile-OTP login (prompted at confirm if needed)
/book/[serviceId]/confirm   review + confirm (server action writes the booking)
/book/confirmed        success screen
```

The booking write uses `SUPABASE_SERVICE_ROLE_KEY` server-side (a client isn't an
org member, so RLS would otherwise block the insert) — make sure it's set in
`.env.local`.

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
