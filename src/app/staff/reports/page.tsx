import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR, financialYear } from "@/lib/billing/gst";
import { istDateTime } from "@/lib/booking/slots";
import { summariseRatings, stars } from "@/lib/reviews/engine";

/** YYYY-MM-DD for a Date in IST. */
function istYmd(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(d); // en-CA → YYYY-MM-DD
  return parts;
}

function monthLabel(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
}

type Invoice = {
  total_paise: number; subtotal_paise: number;
  cgst_paise: number; sgst_paise: number; igst_paise: number;
  status: string; created_at: string; branch_id: string; customer_id: string | null;
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/reports");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Reports</h1>
        <div className="card">No branch to report on yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const now = new Date();
  const todayYmd = istYmd(now);
  const monthYmd = todayYmd.slice(0, 7) + "-01";
  const todayStart = istDateTime(todayYmd, 0).toISOString();
  const monthStart = istDateTime(monthYmd, 0).toISOString();

  const supabase = createClient();
  const [{ data: invData }, { data: itemData }, { data: apptData }, { data: reviewData }] = await Promise.all([
    supabase
      .from("invoices")
      .select("total_paise, subtotal_paise, cgst_paise, sgst_paise, igst_paise, status, created_at, branch_id, customer_id")
      .eq("branch_id", selectedId)
      .gte("created_at", monthStart),
    supabase
      .from("invoice_items")
      .select("description, line_total_paise, qty, invoices!inner(branch_id, status, created_at)")
      .eq("invoices.branch_id", selectedId)
      .gte("invoices.created_at", monthStart),
    supabase
      .from("appointments")
      .select("status, starts_at")
      .eq("branch_id", selectedId)
      .gte("starts_at", monthStart),
    supabase
      .from("reviews")
      .select("rating")
      .eq("branch_id", selectedId)
      .gte("created_at", monthStart),
  ]);

  const invoices = ((invData ?? []) as Invoice[]).filter((i) => i.status === "paid");
  const monthInv = invoices;
  const todayInv = invoices.filter((i) => i.created_at >= todayStart);

  const sum = (rows: Invoice[], pick: (i: Invoice) => number) => rows.reduce((s, i) => s + pick(i), 0);
  const gst = (i: Invoice) => i.cgst_paise + i.sgst_paise + i.igst_paise;

  const monthRevenue = sum(monthInv, (i) => i.total_paise);
  const monthGst = sum(monthInv, gst);
  const monthBills = monthInv.length;
  const avgTicket = monthBills > 0 ? Math.round(monthRevenue / monthBills) : 0;
  const todayRevenue = sum(todayInv, (i) => i.total_paise);
  const todayBills = todayInv.length;

  // Top services this month (by gross), from line items scoped to this branch.
  const items = ((itemData ?? []) as unknown as {
    description: string; line_total_paise: number; qty: number;
    invoices: { branch_id: string; status: string; created_at: string } | null;
  }[]).filter((it) => it.invoices?.branch_id === selectedId && it.invoices?.status === "paid");
  const byService = new Map<string, { qty: number; gross: number }>();
  for (const it of items) {
    const cur = byService.get(it.description) ?? { qty: 0, gross: 0 };
    cur.qty += it.qty;
    cur.gross += it.line_total_paise;
    byService.set(it.description, cur);
  }
  const topServices = [...byService.entries()].sort((a, b) => b[1].gross - a[1].gross).slice(0, 5);

  // Appointment outcomes this month.
  const appts = (apptData ?? []) as { status: string }[];
  const apptCount = (s: string) => appts.filter((a) => a.status === s).length;

  const rating = summariseRatings((reviewData ?? []) as { rating: number }[]);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Reports</h1>
      <p className="muted" style={{ marginTop: 0 }}>{monthLabel(now)} · FY {financialYear(now)}</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/reports?branch=${br.id}`}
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

      {/* Today */}
      <h2 style={sectionStyle}>Today</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Revenue" value={formatINR(todayRevenue)} />
        <Metric label="Bills" value={String(todayBills)} />
      </div>

      {/* This month */}
      <h2 style={sectionStyle}>This month</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Revenue (incl. GST)" value={formatINR(monthRevenue)} />
        <Metric label="GST collected" value={formatINR(monthGst)} />
        <Metric label="Bills" value={String(monthBills)} />
        <Metric label="Avg ticket" value={formatINR(avgTicket)} />
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        Net of GST (taxable value): {formatINR(sum(monthInv, (i) => i.subtotal_paise))}.
        File CGST/SGST/IGST as per your GSTR — these totals are a working summary, not a filing.
      </p>

      {/* Top services */}
      <h2 style={sectionStyle}>Top services</h2>
      {topServices.length === 0 ? (
        <div className="card"><span className="muted">No billed services this month yet.</span></div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          {topServices.map(([name, s], i) => (
            <div key={name} style={{ display: "flex", justifyContent: "space-between", padding: "12px 14px", borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
              <span>{name} <span className="muted" style={{ fontSize: 12 }}>×{s.qty}</span></span>
              <span style={{ fontWeight: 700 }}>{formatINR(s.gross)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Appointments + rating */}
      <h2 style={sectionStyle}>Appointments this month</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <Metric label="Completed" value={String(apptCount("completed"))} />
        <Metric label="No-shows" value={String(apptCount("no_show"))} />
        <Metric label="Cancelled" value={String(apptCount("cancelled"))} />
      </div>

      <h2 style={sectionStyle}>Customer rating</h2>
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {rating.count > 0 ? (
          <>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{rating.averageLabel}</div>
            <div>
              <div style={{ color: "#f59e0b", fontSize: 16 }}>{stars(rating.average)}</div>
              <div className="muted" style={{ fontSize: 12 }}>{rating.count} review{rating.count > 1 ? "s" : ""} this month</div>
            </div>
          </>
        ) : (
          <span className="muted">No reviews yet this month.</span>
        )}
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ margin: 0, padding: "14px 12px" }}>
      <div style={{ fontWeight: 800, fontSize: 20 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
