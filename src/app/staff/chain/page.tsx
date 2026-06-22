import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR, financialYear } from "@/lib/billing/gst";
import { istDateTime } from "@/lib/booking/slots";
import { chainRollup, type ChainInvoice } from "@/lib/reports/chain";
import { createBranch } from "./actions";

function istYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(d);
}
function monthLabel(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
}

export default async function ChainPage({
  searchParams,
}: {
  searchParams: { period?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/chain");
  if (!ctx.isAdmin) redirect("/staff");

  const period = searchParams.period === "fy" ? "fy" : "month";
  const now = new Date();
  const todayYmd = istYmd(now);
  const [yy, mm] = todayYmd.split("-").map(Number);
  const fyStartYear = mm >= 4 ? yy : yy - 1;
  const windowYmd = period === "fy" ? `${fyStartYear}-04-01` : todayYmd.slice(0, 7) + "-01";
  const windowStart = istDateTime(windowYmd, 0).toISOString();
  const windowLabel = period === "fy" ? `FY ${financialYear(now)}` : monthLabel(now);

  const supabase = createClient();
  const branchIds = ctx.branches.map((b) => b.id);

  // Orgs the user administers (for the add-branch form).
  const adminOrgIds = [
    ...new Set(ctx.memberships.filter((m) => m.role === "owner" || m.role === "manager").map((m) => m.organization_id)),
  ];
  const [{ data: invData }, { data: orgData }] = await Promise.all([
    branchIds.length > 0
      ? supabase
          .from("invoices")
          .select("branch_id, total_paise, cgst_paise, sgst_paise, igst_paise, status")
          .in("branch_id", branchIds)
          .eq("status", "paid")
          .gte("created_at", windowStart)
      : Promise.resolve({ data: [] as ChainInvoice[] }),
    adminOrgIds.length > 0
      ? supabase.from("organizations").select("id, name").in("id", adminOrgIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  const invoices = (invData ?? []) as ChainInvoice[];
  const orgs = (orgData ?? []) as { id: string; name: string }[];
  const { perBranch, totals } = chainRollup(invoices, ctx.branches);

  const exportHref = (type: string) => `/api/reports/export?branch=all&period=${period}&type=${type}`;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Chain overview</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {totals.branches} branch{totals.branches === 1 ? "" : "es"} · {windowLabel}
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {/* Period toggle */}
      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
        <PeriodTab href="/staff/chain?period=month" active={period === "month"} label="This month" />
        <PeriodTab href="/staff/chain?period=fy" active={period === "fy"} label="This FY" />
      </div>

      {/* Network KPIs */}
      <h2 style={sectionStyle}>Network</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Revenue (incl. GST)" value={formatINR(totals.revenue)} />
        <Metric label="GST collected" value={formatINR(totals.gst)} />
        <Metric label="Bills" value={String(totals.bills)} />
        <Metric label="Avg ticket" value={formatINR(totals.avgTicket)} />
      </div>

      {/* Per-branch table */}
      <h2 style={sectionStyle}>By branch</h2>
      <div className="card" style={{ padding: 0 }}>
        {perBranch.map((b, i) => (
          <Link
            key={b.branchId}
            href={`/staff/reports?branch=${b.branchId}&period=${period}`}
            style={{
              display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
              padding: "12px 14px", textDecoration: "none", color: "var(--fg)",
              borderTop: i === 0 ? "none" : "1px solid var(--border)",
            }}
          >
            <span>
              <div style={{ fontWeight: 600 }}>{b.name}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {b.bills} bill{b.bills === 1 ? "" : "s"} · avg {formatINR(b.avgTicket)}
              </div>
            </span>
            <span style={{ fontWeight: 700 }}>{formatINR(b.revenue)}</span>
          </Link>
        ))}
      </div>

      {/* Consolidated export */}
      <h2 style={sectionStyle}>Consolidated export</h2>
      <div className="card" style={{ display: "grid", gap: 8, fontSize: 14 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          All branches, {windowLabel} (CSV for Excel / Tally / Zoho Books):
        </span>
        <ExportLink href={exportHref("register")} label="Sales / invoice register (all branches)" />
        <ExportLink href={exportHref("gstr1")} label="GSTR-1 summary (by GST rate)" />
        <ExportLink href={exportHref("hsn")} label="HSN/SAC summary" />
      </div>

      {/* Add a branch */}
      {orgs.length > 0 && (
        <>
          <h2 style={sectionStyle}>Grow the network</h2>
          <details className="card">
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Add a branch</summary>
            <form action={createBranch} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              {orgs.length === 1 ? (
                <input type="hidden" name="organizationId" value={orgs[0].id} />
              ) : (
                <Field label="Brand">
                  <select name="organizationId" defaultValue={orgs[0].id} style={inputStyle}>
                    {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Branch name">
                <input name="name" placeholder="Glow & Co. — Jubilee Hills" required style={inputStyle} />
              </Field>
              <div style={{ display: "flex", gap: 10 }}>
                <Field label="City" style={{ flex: 1 }}>
                  <input name="city" placeholder="Hyderabad" style={inputStyle} />
                </Field>
                <Field label="Invoice prefix" style={{ flex: 1 }}>
                  <input name="invoicePrefix" placeholder="GLO2" style={{ ...inputStyle, textTransform: "uppercase" }} />
                </Field>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <Field label="GSTIN" style={{ flex: 2 }}>
                  <input name="gstin" placeholder="36ABCDE1234F1Z5" style={{ ...inputStyle, textTransform: "uppercase" }} />
                </Field>
                <Field label="UPI VPA" style={{ flex: 1 }}>
                  <input name="upiVpa" placeholder="brand@upi" style={inputStyle} />
                </Field>
              </div>
              <Field label="Address">
                <input name="address" style={inputStyle} />
              </Field>
              <Field label="Phone">
                <input name="phone" placeholder="+91…" style={inputStyle} />
              </Field>
              <button className="btn" type="submit">Add branch</button>
              <span className="muted" style={{ fontSize: 12 }}>
                Set its services, staff &amp; hours afterwards in Settings.
              </span>
            </form>
          </details>
        </>
      )}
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

function PeriodTab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className="card"
      style={{
        margin: 0, padding: "6px 14px", textDecoration: "none", color: "var(--fg)", fontSize: 14,
        fontWeight: active ? 700 : 400,
        border: active ? "1px solid var(--accent)" : "1px solid var(--border)",
      }}
    >
      {label}
    </Link>
  );
}

function ExportLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none", color: "var(--fg)", fontWeight: 600 }}>
      <span>{label}</span>
      <span className="muted" style={{ fontSize: 13 }}>⬇ CSV</span>
    </a>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
    </label>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
