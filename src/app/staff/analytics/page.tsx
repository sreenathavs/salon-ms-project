import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { istDateTime } from "@/lib/booking/slots";
import {
  monthsEndingAt,
  cohortMatrix,
  retentionPct,
  retentionSummary,
  type Visit,
} from "@/lib/analytics/cohorts";

const LAPSE_DAYS = 90;
const WINDOW_MONTHS = 12;

function istMonth(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata",
  }).format(new Date(iso)); // en-CA → "YYYY-MM"
}
function istTodayMonth(now: Date): string {
  return istMonth(now.toISOString());
}
function monthShort(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "2-digit" })
    .format(new Date(Date.UTC(y, m - 1, 1)));
}
function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/analytics");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Retention</h1>
        <div className="card">No branch to analyse yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const now = new Date();
  const thisMonth = istTodayMonth(now);
  const months = monthsEndingAt(thisMonth, WINDOW_MONTHS);
  const windowStart = istDateTime(`${months[0]}-01`, 0).toISOString();

  const supabase = createClient();
  const { data: invData } = await supabase
    .from("invoices")
    .select("customer_id, total_paise, status, created_at")
    .eq("branch_id", selectedId)
    .gte("created_at", windowStart);

  const visits: Visit[] = ((invData ?? []) as {
    customer_id: string | null; total_paise: number; status: string; created_at: string;
  }[])
    .filter((i) => i.status === "paid" && i.customer_id)
    .map((i) => ({
      customerId: i.customer_id as string,
      month: istMonth(i.created_at),
      at: i.created_at,
      spendPaise: i.total_paise,
    }));

  const summary = retentionSummary(visits, { thisMonth, now, lapseDays: LAPSE_DAYS });
  const cohorts = cohortMatrix(visits, months);
  const maxAge = months.length - 1;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Retention &amp; cohorts</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Who comes back — based on paid bills, last {WINDOW_MONTHS} months ({monthShort(months[0])} → {monthShort(thisMonth)}).
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/analytics?branch=${br.id}`}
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

      {/* This month */}
      <h2 style={sectionStyle}>This month</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="New customers" value={String(summary.newThisMonth)} sub="first-ever bill this month" />
        <Metric label="Returning" value={String(summary.returningThisMonth)} sub="came back this month" />
      </div>

      {/* Loyalty health */}
      <h2 style={sectionStyle}>Customer base</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Repeat rate" value={pct(summary.repeatRate)} sub={`${summary.repeatCustomers} of ${summary.totalCustomers} came ≥2×`} />
        <Metric label={`Lapsed (${LAPSE_DAYS}d)`} value={String(summary.lapsed)} sub="no visit, due a win-back" />
        <Metric label="Avg visits / customer" value={summary.avgVisits.toFixed(1)} sub="paid bills in window" />
        <Metric label="Avg spend / customer" value={formatINR(summary.avgSpendPaise)} sub="lifetime in window" />
      </div>
      {summary.lapsed > 0 && (
        <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
          💡 {summary.lapsed} lapsed customer{summary.lapsed === 1 ? "" : "s"} — target them from{" "}
          <Link href="/staff/marketing">Marketing</Link> with a comeback offer.
        </p>
      )}

      {/* Cohort retention heatmap */}
      <h2 style={sectionStyle}>Cohort retention</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Each row is the customers first seen that month; the columns show how many came back later.
        Month 0 is always 100%.
      </p>
      {cohorts.length === 0 ? (
        <div className="card"><span className="muted">No customer bills in this window yet.</span></div>
      ) : (
        <div className="card" style={{ margin: 0, padding: 0, overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12 }}>
            <thead>
              <tr>
                <th style={thLeft}>Cohort</th>
                <th style={thLeft}>New</th>
                {Array.from({ length: maxAge + 1 }, (_, age) => (
                  <th key={age} style={th}>M{age}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cohorts.map((row) => {
                const ps = retentionPct(row);
                return (
                  <tr key={row.month}>
                    <td style={tdLabel}>{monthShort(row.month)}</td>
                    <td style={{ ...tdLabel, fontWeight: 800 }}>{row.size}</td>
                    {Array.from({ length: maxAge + 1 }, (_, age) => {
                      if (age >= ps.length) return <td key={age} style={tdEmpty} />;
                      const p = ps[age];
                      return (
                        <td key={age} style={cellStyle(p)} title={`${row.retained[age]} of ${row.size}`}>
                          {pct(p)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        A visit counts when a customer is billed. Walk-ins billed without a saved profile aren&apos;t
        attributed to a cohort.
      </p>
    </main>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card" style={{ margin: 0, padding: "14px 12px" }}>
      <div style={{ fontWeight: 800, fontSize: 20 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
      {sub && <div className="muted" style={{ fontSize: 11, marginTop: 2, opacity: 0.8 }}>{sub}</div>}
    </div>
  );
}

/** Green wash whose intensity tracks the retention fraction. */
function cellStyle(p: number): React.CSSProperties {
  return {
    padding: "9px 6px",
    textAlign: "center",
    borderTop: "1px solid var(--border)",
    background: `rgba(16, 185, 129, ${(0.12 + p * 0.78).toFixed(3)})`,
    color: p > 0.5 ? "#04231a" : "var(--fg)",
    fontWeight: p >= 0.999 ? 700 : 500,
    whiteSpace: "nowrap",
  };
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const th: React.CSSProperties = { padding: "9px 6px", textAlign: "center", color: "var(--muted, #888)", fontWeight: 600, whiteSpace: "nowrap" };
const thLeft: React.CSSProperties = { ...th, textAlign: "left", paddingLeft: 12 };
const tdLabel: React.CSSProperties = { padding: "9px 6px 9px 12px", borderTop: "1px solid var(--border)", whiteSpace: "nowrap" };
const tdEmpty: React.CSSProperties = { borderTop: "1px solid var(--border)", background: "transparent" };
