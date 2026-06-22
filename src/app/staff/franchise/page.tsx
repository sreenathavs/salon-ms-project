import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { statementOutstandingPaise } from "@/lib/franchise/engine";
import { setFranchiseTerms, generateStatements, markStatementPaid } from "./actions";

type BranchTerms = {
  id: string;
  name: string;
  organization_id: string;
  is_franchise: boolean;
  royalty_pct: number;
  brand_fee_paise: number;
};

type Statement = {
  id: string;
  branch_id: string;
  period_month: string;
  revenue_basis_paise: number;
  royalty_pct: number;
  royalty_paise: number;
  brand_fee_paise: number;
  gst_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  status: "issued" | "paid";
};

function currentMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" })
    .format(new Date())
    .slice(0, 7);
}
function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" })
    .format(new Date(Date.UTC(y, m - 1, 1)));
}

export default async function FranchisePage({
  searchParams,
}: {
  searchParams: { month?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/franchise");
  if (!ctx.isAdmin) redirect("/staff");

  // HQ = an org-wide owner (branch_id null). Only HQ sets terms / generates / collects.
  const hqOrgIds = new Set(
    ctx.memberships.filter((m) => m.role === "owner" && m.branch_id === null).map((m) => m.organization_id),
  );
  const isHQ = hqOrgIds.size > 0;
  const month = /^\d{4}-\d{2}$/.test(searchParams.month ?? "") ? searchParams.month! : currentMonth();

  const supabase = createClient();
  const [{ data: brData }, { data: stData }] = await Promise.all([
    supabase.from("branches").select("id, name, organization_id, is_franchise, royalty_pct, brand_fee_paise").order("name"),
    supabase
      .from("royalty_statements")
      .select("id, branch_id, period_month, revenue_basis_paise, royalty_pct, royalty_paise, brand_fee_paise, gst_paise, total_paise, amount_paid_paise, status")
      .order("period_month", { ascending: false })
      .limit(60),
  ]);

  const branches = (brData ?? []) as BranchTerms[];
  const branchName = new Map(branches.map((b) => [b.id, b.name]));
  const franchised = branches.filter((b) => b.is_franchise);
  const statements = (stData ?? []) as Statement[];
  const monthStatements = statements.filter((s) => s.period_month === month);

  const outstandingTotal = statements
    .filter((s) => s.status !== "paid")
    .reduce((s, st) => s + statementOutstandingPaise(st), 0);

  return (
    <main className="container">
      <Link href="/staff/chain" className="muted" style={{ textDecoration: "none" }}>← Chain overview</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Franchise royalties</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {franchised.length} franchised branch{franchised.length === 1 ? "" : "es"} · {formatINR(outstandingTotal)} outstanding
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {!isHQ && (
        <div className="card" style={{ background: "#fffbeb", borderColor: "#fde68a" }}>
          <span className="muted" style={{ fontSize: 13 }}>You&apos;re viewing your branch&apos;s statements. Terms &amp; collection are managed by HQ.</span>
        </div>
      )}

      {/* Generate for a month (HQ) */}
      {isHQ && (
        <div className="card">
          <strong style={{ fontSize: 14 }}>Statements for {monthLabel(month)}</strong>
          <form action={generateStatements} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
            <input name="month" type="month" defaultValue={month} style={{ ...inputStyle, flex: 1 }} />
            <button className="btn" type="submit" style={{ width: "auto", padding: "10px 16px", minHeight: 0 }}>Generate</button>
          </form>
          <span className="muted" style={{ fontSize: 12 }}>Basis = net (ex-GST) sales of paid bills in the month. Re-running refreshes the figures.</span>
        </div>
      )}

      {/* This month's statements */}
      <h2 style={sectionStyle}>{monthLabel(month)}</h2>
      {monthStatements.length === 0 ? (
        <div className="card"><span className="muted">No statements for this month yet{isHQ ? " — generate above." : "."}</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {monthStatements.map((s) => {
            const due = statementOutstandingPaise(s);
            return (
              <div key={s.id} className="card" style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{branchName.get(s.branch_id) ?? "Branch"}</strong>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: s.status === "paid" ? "#dcfce7" : "#fef9c3", color: s.status === "paid" ? "#166534" : "#854d0e" }}>
                    {s.status === "paid" ? "Collected" : "Due"}
                  </span>
                </div>
                <div style={{ display: "grid", gap: 4, marginTop: 8, fontSize: 13 }}>
                  <Row label={`Net sales (basis)`} value={formatINR(s.revenue_basis_paise)} muted />
                  <Row label={`Royalty @ ${Number(s.royalty_pct)}%`} value={formatINR(s.royalty_paise)} />
                  {s.brand_fee_paise > 0 && <Row label="Brand fee" value={formatINR(s.brand_fee_paise)} />}
                  <Row label="GST (18%)" value={formatINR(s.gst_paise)} muted />
                  <Row label="Total payable" value={formatINR(s.total_paise)} strong />
                  {s.amount_paid_paise > 0 && s.status !== "paid" && (
                    <Row label="Outstanding" value={formatINR(due)} strong />
                  )}
                </div>
                {isHQ && due > 0 && (
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <form action={markStatementPaid} style={{ display: "flex", gap: 8, flex: 1 }}>
                      <input type="hidden" name="statementId" value={s.id} />
                      <input name="amount" type="number" min={0} step="1" placeholder={`₹ (max ${(due / 100).toFixed(0)})`} style={{ ...inputStyle, flex: 1 }} />
                      <button type="submit" style={ghostBtn}>Record</button>
                    </form>
                    <form action={markStatementPaid}>
                      <input type="hidden" name="statementId" value={s.id} />
                      <input type="hidden" name="full" value="true" />
                      <button type="submit" style={ghostBtn}>Mark collected</button>
                    </form>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Branch terms (HQ edits; others read-only) */}
      <h2 style={sectionStyle}>Branch terms</h2>
      <div style={{ display: "grid", gap: 8 }}>
        {branches.map((b) => (
          <details key={b.id} className="card" style={{ margin: 0 }}>
            <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontWeight: 700 }}>{b.name}</span>
              <span className="muted" style={{ fontSize: 13 }}>
                {b.is_franchise ? `${Number(b.royalty_pct)}%${b.brand_fee_paise > 0 ? ` + ${formatINR(b.brand_fee_paise)}` : ""}` : "Company-owned"}
              </span>
            </summary>
            {isHQ && hqOrgIds.has(b.organization_id) ? (
              <form action={setFranchiseTerms} style={{ display: "grid", gap: 10, marginTop: 12 }}>
                <input type="hidden" name="branchId" value={b.id} />
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                  <input type="checkbox" name="isFranchise" value="true" defaultChecked={b.is_franchise} />
                  Franchised branch (charge royalty)
                </label>
                <div style={{ display: "flex", gap: 10 }}>
                  <Field label="Royalty %" style={{ flex: 1 }}>
                    <input name="royaltyPct" type="number" min={0} max={100} step="0.5" defaultValue={b.royalty_pct || ""} style={inputStyle} />
                  </Field>
                  <Field label="Brand fee (₹/month)" style={{ flex: 1 }}>
                    <input name="brandFee" type="number" min={0} step="1" defaultValue={b.brand_fee_paise ? b.brand_fee_paise / 100 : ""} style={inputStyle} />
                  </Field>
                </div>
                <button className="btn" type="submit">Save terms</button>
              </form>
            ) : (
              <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>
                {b.is_franchise ? `Royalty ${Number(b.royalty_pct)}% of net sales${b.brand_fee_paise > 0 ? ` + ${formatINR(b.brand_fee_paise)}/month brand fee` : ""}.` : "Company-owned — no royalty."}
              </div>
            )}
          </details>
        ))}
      </div>
    </main>
  );
}

function Row({ label, value, muted, strong }: { label: string; value: string; muted?: boolean; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: strong ? 700 : 400 }}>
      <span className={muted ? "muted" : undefined}>{label}</span>
      <span className={muted ? "muted" : undefined}>{value}</span>
    </div>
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
const ghostBtn: React.CSSProperties = {
  padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
