import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { upsertCoupon, toggleCoupon } from "./actions";

type Coupon = {
  id: string;
  code: string;
  description: string | null;
  kind: "percent" | "amount";
  percent_off: number;
  amount_off_paise: number;
  max_discount_paise: number;
  min_subtotal_paise: number;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number;
  per_customer_limit: number;
  is_active: boolean;
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}
function offerLabel(c: Coupon): string {
  if (c.kind === "percent") {
    const cap = c.max_discount_paise > 0 ? ` (max ${formatINR(c.max_discount_paise)})` : "";
    return `${c.percent_off}% off${cap}`;
  }
  return `${formatINR(c.amount_off_paise)} off`;
}

export default async function CouponsPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/coupons");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Coupons</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const orgId = ctx.branches.find((b) => b.id === selectedId)!.organization_id;

  const supabase = createClient();
  const { data } = await supabase
    .from("coupons")
    .select("id, code, description, kind, percent_off, amount_off_paise, max_discount_paise, min_subtotal_paise, starts_at, ends_at, usage_limit, per_customer_limit, is_active")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false });
  const coupons = (data ?? []) as Coupon[];

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Coupons</h1>
      <p className="muted" style={{ marginTop: 0 }}>Discount codes & festival offers · redeemed at checkout</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/coupons?branch=${br.id}`}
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

      <details className="card">
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Create a coupon</summary>
        <form action={upsertCoupon} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <CouponFields branchId={selectedId} />
          <button className="btn" type="submit">Create coupon</button>
        </form>
      </details>

      {coupons.length === 0 ? (
        <div className="card"><span className="muted">No coupons yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {coupons.map((c) => (
            <details key={c.id} className="card" style={{ margin: 0 }}>
              <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontWeight: 700, fontFamily: "monospace", letterSpacing: 0.5, opacity: c.is_active ? 1 : 0.5 }}>
                  {c.code} {!c.is_active && <span className="muted" style={{ fontFamily: "inherit" }}>(off)</span>}
                </span>
                <span className="muted" style={{ fontSize: 13 }}>{offerLabel(c)}</span>
              </summary>
              <div className="muted" style={{ fontSize: 13, margin: "10px 0" }}>
                {c.description && <div style={{ marginBottom: 4 }}>{c.description}</div>}
                {c.min_subtotal_paise > 0 && <>Min bill {formatINR(c.min_subtotal_paise)} · </>}
                {c.starts_at || c.ends_at ? <>Valid {fmtDate(c.starts_at)} – {fmtDate(c.ends_at)} · </> : null}
                {c.usage_limit > 0 ? `${c.usage_limit} total` : "Unlimited"}
                {c.per_customer_limit > 0 ? ` · ${c.per_customer_limit}/customer` : ""}
              </div>
              <details style={{ marginBottom: 8 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Edit</summary>
                <form action={upsertCoupon} style={{ display: "grid", gap: 10, marginTop: 10 }}>
                  <CouponFields branchId={selectedId} coupon={c} />
                  <button className="btn" type="submit">Save</button>
                </form>
              </details>
              <form action={toggleCoupon}>
                <input type="hidden" name="couponId" value={c.id} />
                <input type="hidden" name="active" value={(!c.is_active).toString()} />
                <button type="submit" style={ghostBtn}>{c.is_active ? "Deactivate" : "Activate"}</button>
              </form>
            </details>
          ))}
        </div>
      )}
    </main>
  );
}

function CouponFields({ branchId, coupon }: { branchId: string; coupon?: Coupon }) {
  return (
    <>
      <input type="hidden" name="branchId" value={branchId} />
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Code" style={{ flex: 1 }}>
          <input name="code" defaultValue={coupon?.code ?? ""} placeholder="DIWALI20" required
            style={{ ...inputStyle, fontFamily: "monospace", textTransform: "uppercase" }} />
        </Field>
        <Field label="Type" style={{ width: 130 }}>
          <select name="kind" defaultValue={coupon?.kind ?? "percent"} style={inputStyle}>
            <option value="percent">% off</option>
            <option value="amount">₹ off</option>
          </select>
        </Field>
      </div>
      <Field label="Description (optional)">
        <input name="description" defaultValue={coupon?.description ?? ""} placeholder="Diwali festival offer" style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Percent off" hint="If % type" style={{ flex: 1 }}>
          <input name="percentOff" type="number" min={0} max={100} step="0.5" defaultValue={coupon?.percent_off || ""} style={inputStyle} />
        </Field>
        <Field label="Amount off (₹)" hint="If ₹ type" style={{ flex: 1 }}>
          <input name="amountOff" type="number" min={0} step="1" defaultValue={coupon ? (coupon.amount_off_paise ? coupon.amount_off_paise / 100 : "") : ""} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Max discount (₹)" hint="Cap for %; 0 = none" style={{ flex: 1 }}>
          <input name="maxDiscount" type="number" min={0} step="1" defaultValue={coupon ? (coupon.max_discount_paise ? coupon.max_discount_paise / 100 : "") : ""} style={inputStyle} />
        </Field>
        <Field label="Min bill (₹)" style={{ flex: 1 }}>
          <input name="minSubtotal" type="number" min={0} step="1" defaultValue={coupon ? (coupon.min_subtotal_paise ? coupon.min_subtotal_paise / 100 : "") : ""} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Valid from" style={{ flex: 1 }}>
          <input name="startsAt" type="date" defaultValue={coupon?.starts_at ? coupon.starts_at.slice(0, 10) : ""} style={inputStyle} />
        </Field>
        <Field label="Valid until" style={{ flex: 1 }}>
          <input name="endsAt" type="date" defaultValue={coupon?.ends_at ? coupon.ends_at.slice(0, 10) : ""} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Total uses" hint="0 = unlimited" style={{ flex: 1 }}>
          <input name="usageLimit" type="number" min={0} step="1" defaultValue={coupon?.usage_limit || ""} style={inputStyle} />
        </Field>
        <Field label="Per customer" hint="0 = unlimited" style={{ flex: 1 }}>
          <input name="perCustomerLimit" type="number" min={0} step="1" defaultValue={coupon?.per_customer_limit || ""} style={inputStyle} />
        </Field>
      </div>
    </>
  );
}

function Field({ label, hint, children, style }: { label: string; hint?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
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
