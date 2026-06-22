import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { waLink, rebookNudgeText } from "@/lib/notify/whatsapp";
import {
  cadence,
  tierRank,
  TIER_LABEL,
  type Visit,
  type Cadence,
  type RebookTier,
} from "@/lib/predict/rebook";

const WINDOW_DAYS = 540; // ~18 months of history to learn a cadence from

/** PostgREST to-one embeds can arrive as an object or a 1-element array. */
function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? v[0] ?? null : v ?? null;
}

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

type CustomerRow = {
  id: string;
  name: string | null;
  phone: string;
  cad: Cadence;
};

export default async function RebookPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/rebook");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Re-book</h1>
        <div className="card">No branch to analyse yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const orgId = ctx.branches.find((b) => b.id === selectedId)?.organization_id ?? "";

  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString();

  const supabase = createClient();
  const [{ data: org }, { data: apptData }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    supabase
      .from("appointments")
      .select("customer_id, starts_at, status, services(name), customers(name, phone)")
      .eq("branch_id", selectedId)
      .eq("status", "completed")
      .gte("starts_at", windowStart),
  ]);
  const salon = org?.name ?? ctx.branches.find((b) => b.id === selectedId)?.name ?? "us";

  // Group completed visits by customer.
  type Agg = { name: string | null; phone: string; visits: Visit[] };
  const byCustomer = new Map<string, Agg>();
  for (const a of (apptData ?? []) as unknown as {
    customer_id: string; starts_at: string;
    services: { name: string } | { name: string }[] | null;
    customers: { name: string | null; phone: string } | { name: string | null; phone: string }[] | null;
  }[]) {
    if (!a.customer_id) continue;
    const cust = one(a.customers);
    let agg = byCustomer.get(a.customer_id);
    if (!agg) {
      agg = { name: cust?.name ?? null, phone: cust?.phone ?? "", visits: [] };
      byCustomer.set(a.customer_id, agg);
    }
    agg.visits.push({ at: a.starts_at, serviceName: one(a.services)?.name ?? null });
  }

  const rows: CustomerRow[] = [...byCustomer.entries()].map(([id, agg]) => ({
    id,
    name: agg.name,
    phone: agg.phone,
    cad: cadence(agg.visits, now),
  }));

  const counts = (t: RebookTier) => rows.filter((r) => r.cad.tier === t).length;

  // Actionable list: due / overdue / at-risk, most urgent and most overdue first.
  const actionable = rows
    .filter((r) => r.cad.tier === "due_soon" || r.cad.tier === "overdue" || r.cad.tier === "at_risk")
    .sort((a, b) => {
      const byTier = tierRank(b.cad.tier) - tierRank(a.cad.tier);
      if (byTier !== 0) return byTier;
      return (b.cad.daysOverdue ?? 0) - (a.cad.daysOverdue ?? 0);
    });

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Smart re-book</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Each client&apos;s own visit rhythm predicts when they&apos;re due — nudge them at the right moment,
        before they drift.
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/rebook?branch=${br.id}`}
              className="card"
              style={{
                margin: 0, padding: "8px 12px", textDecoration: "none", color: "var(--fg)",
                fontWeight: br.id === selectedId ? 700 : 400,
                border: br.id === selectedId ? "1px solid var(--accent)" : "1px solid var(--border)",
              }}
            >
              {br.name}
            </Link>
          ))}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 8 }}>
        <Metric label="Due now" value={String(counts("due_soon"))} tone="#10b981" />
        <Metric label="Overdue" value={String(counts("overdue"))} tone="#f59e0b" />
        <Metric label="At risk" value={String(counts("at_risk"))} tone="#ef4444" />
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        {counts("on_track")} on track · {counts("new")} first-timers (no rhythm to predict yet).
      </p>

      <h2 style={sectionStyle}>Reach out</h2>
      {actionable.length === 0 ? (
        <div className="card"><span className="muted">No one&apos;s due a nudge right now. 🎉</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {actionable.map((r) => {
            const c = r.cad;
            const overdue = c.tier !== "due_soon";
            const msg = rebookNudgeText({ salonName: salon, serviceName: c.usualService, customerName: r.name, overdue });
            const od = c.daysOverdue ?? 0;
            const due = od > 0 ? `${od} day${od === 1 ? "" : "s"} overdue` : `due ${fmtDate(c.predictedDue)}`;
            return (
              <div key={r.id} className="card" style={{ margin: 0, display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700 }}>{r.name ?? r.phone}</div>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {c.usualService ?? "Service"} · every ~{c.avgIntervalDays}d · last {fmtDate(c.lastVisit)}
                    </div>
                  </div>
                  <TierChip tier={c.tier} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {due} · {c.visits} visits · {c.confidence} confidence
                  </span>
                  <a
                    href={waLink(r.phone, msg)}
                    target="_blank"
                    rel="noopener"
                    className="btn"
                    style={{ padding: "8px 16px", fontSize: 14 }}
                  >
                    Nudge on WhatsApp
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="muted" style={{ fontSize: 12, marginTop: 18 }}>
        Predictions use each client&apos;s completed visits over the last ~18 months. The nudge window
        scales with their own cadence, so weekly and quarterly regulars are each reached on time.
        Once a WhatsApp BSP is connected, these can fire automatically from{" "}
        <Link href="/staff/marketing">Marketing</Link>.
      </p>
    </main>
  );
}

function Metric({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className="card" style={{ margin: 0, padding: "14px 12px" }}>
      <div style={{ fontWeight: 800, fontSize: 22, color: tone }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}

function TierChip({ tier }: { tier: RebookTier }) {
  const tone =
    tier === "due_soon" ? "#10b981" : tier === "overdue" ? "#f59e0b" : tier === "at_risk" ? "#ef4444" : "#888";
  return (
    <span
      style={{
        flexShrink: 0, fontSize: 12, fontWeight: 700, color: tone,
        border: `1px solid ${tone}`, borderRadius: 9999, padding: "2px 10px", whiteSpace: "nowrap",
      }}
    >
      {TIER_LABEL[tier]}
    </span>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
