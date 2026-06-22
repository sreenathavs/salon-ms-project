import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { benefitLabel, effectiveStatus, type MembershipState } from "@/lib/memberships/engine";
import { upsertPlan, togglePlan, sellMembership } from "./actions";

type Plan = {
  id: string;
  name: string;
  price_paise: number;
  duration_days: number;
  service_discount_pct: number;
  product_discount_pct: number;
  perks: string | null;
  is_active: boolean;
};

type SoldRow = MembershipState & {
  id: string;
  name: string;
  price_paise: number;
  started_at: string;
  customers: { name: string | null; phone: string } | null;
};

const STATUS_BADGE: Record<string, { bg: string; fg: string; label: string }> = {
  active: { bg: "#dcfce7", fg: "#166534", label: "Active" },
  expired: { bg: "#e5e7eb", fg: "#374151", label: "Expired" },
  cancelled: { bg: "#fee2e2", fg: "#991b1b", label: "Cancelled" },
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export default async function MembershipsPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/memberships");
  if (ctx.memberships.length === 0) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Memberships</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const supabase = createClient();
  const [{ data: planRows }, { data: soldRows }] = await Promise.all([
    supabase
      .from("membership_plans")
      .select("id, name, price_paise, duration_days, service_discount_pct, product_discount_pct, perks, is_active")
      .eq("branch_id", selectedId)
      .order("price_paise"),
    supabase
      .from("customer_memberships")
      .select("id, name, price_paise, status, expires_at, started_at, service_discount_pct, product_discount_pct, customers(name, phone)")
      .eq("branch_id", selectedId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const plans = (planRows ?? []) as Plan[];
  const activePlans = plans.filter((p) => p.is_active);
  const sold = (soldRows ?? []) as unknown as SoldRow[];

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Memberships</h1>
      <p className="muted" style={{ marginTop: 0 }}>Paid plans with a standing discount · applied automatically at checkout</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/memberships?branch=${br.id}`}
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

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {/* Sell a membership */}
      {activePlans.length === 0 ? (
        <div className="card"><span className="muted">No active plans yet{ctx.isAdmin ? " — create one below." : "."}</span></div>
      ) : (
        <details className="card" open>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>Sell a membership</summary>
          <form action={sellMembership} style={{ display: "grid", gap: 10, marginTop: 12 }}>
            <input type="hidden" name="branchId" value={selectedId} />
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>Plan</span>
              <select name="planId" required defaultValue="" style={inputStyle}>
                <option value="" disabled>Choose a plan…</option>
                {activePlans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} · {formatINR(p.price_paise)} · {benefitLabel(p)}</option>
                ))}
              </select>
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>Customer mobile</span>
              <input name="phone" inputMode="numeric" placeholder="9800000001" required style={inputStyle} />
            </label>
            <fieldset style={{ border: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              <legend style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>Payment method</legend>
              <Method value="upi" label="UPI" defaultChecked />
              <Method value="cash" label="Cash" />
              <Method value="card" label="Card" />
            </fieldset>
            <button className="btn" type="submit">Sell &amp; issue GST invoice</button>
          </form>
        </details>
      )}

      {/* Plan catalogue (admin) */}
      {ctx.isAdmin && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Plans</h2>
          <details className="card">
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Create a plan</summary>
            <form action={upsertPlan} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <PlanFields branchId={selectedId} />
              <button className="btn" type="submit">Create plan</button>
            </form>
          </details>

          {plans.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              {plans.map((p) => (
                <details key={p.id} className="card" style={{ margin: 0 }}>
                  <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontWeight: 700, opacity: p.is_active ? 1 : 0.5 }}>
                      {p.name} {!p.is_active && <span className="muted" style={{ fontWeight: 400 }}>(off)</span>}
                    </span>
                    <span className="muted" style={{ fontSize: 13 }}>{formatINR(p.price_paise)}</span>
                  </summary>
                  <div className="muted" style={{ fontSize: 13, margin: "10px 0" }}>
                    {benefitLabel(p)} · valid {p.duration_days} days
                    {p.perks && <div style={{ marginTop: 4 }}>{p.perks}</div>}
                  </div>
                  <details style={{ marginBottom: 8 }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Edit</summary>
                    <form action={upsertPlan} style={{ display: "grid", gap: 10, marginTop: 10 }}>
                      <PlanFields branchId={selectedId} plan={p} />
                      <button className="btn" type="submit">Save</button>
                    </form>
                  </details>
                  <form action={togglePlan}>
                    <input type="hidden" name="planId" value={p.id} />
                    <input type="hidden" name="active" value={(!p.is_active).toString()} />
                    <button type="submit" style={ghostBtn}>{p.is_active ? "Deactivate" : "Activate"}</button>
                  </form>
                </details>
              ))}
            </div>
          )}
        </>
      )}

      {/* Sold memberships */}
      <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Members</h2>
      {sold.length === 0 ? (
        <div className="card"><span className="muted">No memberships sold yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {sold.map((m) => {
            const status = effectiveStatus(m);
            const badge = STATUS_BADGE[status];
            return (
              <div key={m.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span>
                  <div style={{ fontWeight: 600 }}>{m.customers?.name ?? m.customers?.phone ?? "Member"}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {m.name} · {benefitLabel(m)} · until {fmtDate(m.expires_at)}
                  </div>
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
                  {badge.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

function PlanFields({ branchId, plan }: { branchId: string; plan?: Plan }) {
  return (
    <>
      <input type="hidden" name="branchId" value={branchId} />
      {plan && <input type="hidden" name="planId" value={plan.id} />}
      <Field label="Plan name">
        <input name="name" defaultValue={plan?.name ?? ""} placeholder="Glow Club — Annual" required style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Fee (₹)" style={{ flex: 1 }}>
          <input name="price" type="number" min={0} step="1" defaultValue={plan ? plan.price_paise / 100 : ""} required style={inputStyle} />
        </Field>
        <Field label="Valid (days)" style={{ flex: 1 }}>
          <input name="durationDays" type="number" min={1} step="1" defaultValue={plan?.duration_days ?? 365} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Service discount %" style={{ flex: 1 }}>
          <input name="serviceDiscount" type="number" min={0} max={100} step="0.5" defaultValue={plan?.service_discount_pct || ""} style={inputStyle} />
        </Field>
        <Field label="Retail discount %" style={{ flex: 1 }}>
          <input name="productDiscount" type="number" min={0} max={100} step="0.5" defaultValue={plan?.product_discount_pct || ""} style={inputStyle} />
        </Field>
      </div>
      <Field label="Extra perks (optional)">
        <input name="perks" defaultValue={plan?.perks ?? ""} placeholder="Priority booking, birthday gift…" style={inputStyle} />
      </Field>
    </>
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

function Method({ value, label, defaultChecked }: { value: string; label: string; defaultChecked?: boolean }) {
  return (
    <label style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12 }}>
      <input type="radio" name="paymentMethod" value={value} defaultChecked={defaultChecked} />
      <span style={{ fontWeight: 600 }}>{label}</span>
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
