import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { computeInvoice, formatINR } from "@/lib/billing/gst";
import { upiIntentUrl } from "@/lib/billing/upi";
import { isUsable, sessionsLeft, type PackageState } from "@/lib/packages/engine";
import { bestActiveMembership, benefitLabel, type MembershipState } from "@/lib/memberships/engine";
import { loadPricingRules } from "@/lib/pricing/load";
import { priceForSlot, adjustLabel } from "@/lib/pricing/dynamic";
import { issueInvoice } from "./actions";

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: { appointmentId: string };
  searchParams: { error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect(`/login?next=/staff/checkout/${params.appointmentId}`);

  const supabase = createClient();

  // If already invoiced, jump straight to the bill.
  const { data: existing } = await supabase
    .from("invoices")
    .select("id")
    .eq("appointment_id", params.appointmentId)
    .maybeSingle();
  if (existing) redirect(`/staff/invoice/${existing.id}`);

  const { data: apptRaw } = await supabase
    .from("appointments")
    .select("id, branch_id, service_id, status, stylist_id, customer_id, starts_at, customers(name, phone)")
    .eq("id", params.appointmentId)
    .maybeSingle();
  if (!apptRaw) notFound();
  const appt = apptRaw as unknown as {
    branch_id: string;
    service_id: string;
    stylist_id: string | null;
    customer_id: string;
    starts_at: string;
    customers: { name: string | null; phone: string } | null;
  };

  const { data: service } = await supabase
    .from("services")
    .select("name, price_paise, gst_rate, hsn_sac")
    .eq("id", appt.service_id)
    .single();
  if (!service) notFound();

  const { data: branch } = await supabase
    .from("branches")
    .select("name, upi_vpa")
    .eq("id", appt.branch_id)
    .single();

  // Retail products that can be added to this bill.
  const { data: productRows } = await supabase
    .from("products")
    .select("id, name, price_paise, track_stock, stock_qty")
    .eq("branch_id", appt.branch_id)
    .eq("is_active", true)
    .eq("is_retail", true)
    .order("name");
  const products = (productRows ?? []) as {
    id: string;
    name: string;
    price_paise: number;
    track_stock: boolean;
    stock_qty: number;
  }[];

  // Active stylists, so the front desk can attribute commission + tip.
  const { data: stylistRows } = await supabase
    .from("stylists")
    .select("id, name")
    .eq("branch_id", appt.branch_id)
    .eq("is_active", true)
    .order("name");
  const stylists = (stylistRows ?? []) as { id: string; name: string }[];

  // Prepaid packages this customer can redeem for this exact service.
  const { data: pkgRows } = await supabase
    .from("customer_packages")
    .select("id, name, sessions_total, sessions_used, status, expires_at")
    .eq("customer_id", appt.customer_id)
    .eq("service_id", appt.service_id)
    .eq("status", "active");
  const packages = ((pkgRows ?? []) as (PackageState & { id: string; name: string })[]).filter((p) => isUsable(p));

  // Standing membership benefit — applied automatically when the invoice is issued.
  const { data: memRows } = await supabase
    .from("customer_memberships")
    .select("name, service_discount_pct, product_discount_pct, status, expires_at")
    .eq("customer_id", appt.customer_id)
    .eq("status", "active");
  const membership = bestActiveMembership((memRows ?? []) as (MembershipState & { name: string })[]);

  // Deposit already collected for this booking (credited against the bill).
  const { data: deposit } = await supabase
    .from("payments")
    .select("amount_paise")
    .eq("appointment_id", params.appointmentId)
    .eq("purpose", "deposit")
    .eq("state", "paid")
    .maybeSingle();
  const depositPaise = deposit?.amount_paise ?? 0;

  const customer = appt.customers;

  // Dynamic pricing preview for this slot (peak/off-peak); matches the action.
  const pricingRules = await loadPricingRules(supabase, appt.branch_id);
  const slotPrice = priceForSlot(service.price_paise, appt.starts_at, pricingRules);

  const { lines, totals } = computeInvoice([
    {
      description: service.name,
      hsnSac: service.hsn_sac,
      qty: 1,
      unitInclPaise: slotPrice.pricePaise,
      gstRatePct: Number(service.gst_rate),
    },
  ]);

  const balancePaise = Math.max(0, totals.totalPaise - depositPaise);

  const upiUrl = branch?.upi_vpa
    ? upiIntentUrl({
        vpa: branch.upi_vpa,
        payeeName: branch.name,
        amountPaise: balancePaise,
        note: "Salon bill",
      })
    : null;

  return (
    <main className="container">
      <Link href="/staff/calendar" className="muted" style={{ textDecoration: "none" }}>← Calendar</Link>
      <h1 style={{ fontSize: 22, marginTop: 12 }}>Checkout</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {customer?.name ?? customer?.phone ?? "Walk-in"} · {service.name}
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {membership && (
        <div className="card" style={{ margin: "0 0 12px", background: "#f0fdf4", borderColor: "#bbf7d0" }}>
          <strong style={{ fontSize: 14 }}>⭐ Member · {membership.name}</strong>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            {benefitLabel(membership)} — applied automatically on this bill.
          </div>
        </div>
      )}

      {slotPrice.rule && (
        <div className="card" style={{ margin: "0 0 12px", background: "#fff7ed", borderColor: "#fed7aa" }}>
          <strong style={{ fontSize: 14 }}>
            {slotPrice.deltaPaise >= 0 ? "🔆" : "🏷️"} {slotPrice.rule.label} · {adjustLabel(slotPrice.rule.adjustPct)}
          </strong>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            {service.name} {slotPrice.deltaPaise >= 0 ? "raised" : "lowered"} for this time slot:{" "}
            {formatINR(service.price_paise)} → <strong>{formatINR(slotPrice.pricePaise)}</strong>.
          </div>
        </div>
      )}

      {/* Bill preview (before discount) */}
      <div className="card" style={{ display: "grid", gap: 6 }}>
        {lines.map((l, i) => (
          <Row key={i} label={l.description} value={formatINR(l.grossInclPaise)} />
        ))}
        <hr style={hr} />
        <Row label="Taxable value" value={formatINR(totals.subtotalPaise)} muted />
        {totals.igstPaise > 0 ? (
          <Row label="IGST" value={formatINR(totals.igstPaise)} muted />
        ) : (
          <>
            <Row label="CGST" value={formatINR(totals.cgstPaise)} muted />
            <Row label="SGST" value={formatINR(totals.sgstPaise)} muted />
          </>
        )}
        <hr style={hr} />
        <Row label="Total payable" value={formatINR(totals.totalPaise)} strong />
        {depositPaise > 0 && (
          <>
            <Row label="Deposit paid" value={"− " + formatINR(depositPaise)} muted />
            <Row label="Balance due now" value={formatINR(balancePaise)} strong />
          </>
        )}
        <span className="muted" style={{ fontSize: 12 }}>GST-inclusive · apply a discount below if needed</span>
      </div>

      {upiUrl && (
        <a href={upiUrl} className="btn" style={{ marginTop: 12 }}>
          Open UPI app · {formatINR(balancePaise)}
        </a>
      )}

      <form action={issueInvoice} style={{ display: "grid", gap: 12, marginTop: 16 }}>
        <input type="hidden" name="appointmentId" value={params.appointmentId} />

        {packages.length > 0 && (
          <div className="card" style={{ margin: 0, background: "#f0fdf4", borderColor: "#bbf7d0" }}>
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>🎟️ Prepaid package</span>
              <select name="usePackageId" defaultValue="" style={inputStyle}>
                <option value="">Don&apos;t use a package — bill normally</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    Redeem 1 session · {p.name} ({sessionsLeft(p)} left)
                  </option>
                ))}
              </select>
              <span className="muted" style={{ fontSize: 12 }}>The service is then billed at ₹0 (already paid in the package).</span>
            </label>
          </div>
        )}

        {products.length > 0 && (
          <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, margin: 0, display: "grid", gap: 8 }}>
            <legend style={{ fontWeight: 600, fontSize: 14, padding: "0 6px" }}>Add retail products</legend>
            {products.map((p) => {
              const soldOut = p.track_stock && p.stock_qty <= 0;
              return (
                <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 14, opacity: soldOut ? 0.5 : 1 }}>
                    {p.name}
                    <span className="muted"> · {formatINR(p.price_paise)}</span>
                    {p.track_stock && (
                      <span className="muted" style={{ fontSize: 12 }}> · {soldOut ? "out of stock" : `${p.stock_qty} left`}</span>
                    )}
                  </span>
                  <input
                    name={`product_qty_${p.id}`}
                    type="number"
                    min={0}
                    max={p.track_stock ? p.stock_qty : undefined}
                    step="1"
                    defaultValue={0}
                    disabled={soldOut}
                    aria-label={`Quantity of ${p.name}`}
                    style={{ ...inputStyle, width: 72, textAlign: "center" }}
                  />
                </div>
              );
            })}
            <span className="muted" style={{ fontSize: 12 }}>Products are added to the invoice on checkout.</span>
          </fieldset>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Discount (₹)</span>
            <input name="discount" type="number" min={0} step="1" defaultValue={0} style={inputStyle} />
          </label>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Tip (₹)</span>
            <input name="tip" type="number" min={0} step="1" defaultValue={0} style={inputStyle} />
          </label>
        </div>

        {stylists.length > 0 && (
          <label style={{ display: "grid", gap: 4 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Stylist (commission &amp; tip)</span>
            <select name="stylistId" defaultValue={appt.stylist_id ?? ""} style={inputStyle}>
              <option value="">— none —</option>
              {stylists.map((st) => (
                <option key={st.id} value={st.id}>{st.name}</option>
              ))}
            </select>
          </label>
        )}

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Coupon code (optional)</span>
          <input name="couponCode" placeholder="DIWALI20" autoCapitalize="characters" style={{ ...inputStyle, fontFamily: "monospace", letterSpacing: 0.5 }} />
          <span className="muted" style={{ fontSize: 12 }}>Discount is applied to the bill before GST is split out.</span>
        </label>

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Gift card code (optional)</span>
          <input name="giftCode" placeholder="GC-XXXX-XXXX" autoCapitalize="characters" style={{ ...inputStyle, fontFamily: "monospace", letterSpacing: 0.5 }} />
          <span className="muted" style={{ fontSize: 12 }}>Applied as a tender against the balance (after any deposit).</span>
        </label>

        <fieldset style={{ border: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
          <legend style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Payment method</legend>
          <Method value="upi" label="UPI" defaultChecked />
          <Method value="cash" label="Cash" />
          <Method value="card" label="Card" />
          <Method value="link" label="Pay by link / split the bill" />
        </fieldset>

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Split into (people)</span>
          <input name="splitWays" type="number" min={1} max={10} step="1" defaultValue={1} style={inputStyle} />
          <span className="muted" style={{ fontSize: 12 }}>
            Only for &ldquo;Pay by link&rdquo;: issues the bill unpaid and creates that many shareable links.
          </span>
        </label>

        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" name="interState" value="true" />
          Inter-state supply (IGST instead of CGST/SGST)
        </label>

        <button className="btn" type="submit">Collect &amp; issue GST invoice</button>
      </form>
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

function Method({ value, label, defaultChecked }: { value: string; label: string; defaultChecked?: boolean }) {
  return (
    <label style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12 }}>
      <input type="radio" name="paymentMethod" value={value} defaultChecked={defaultChecked} />
      <span style={{ fontWeight: 600 }}>{label}</span>
    </label>
  );
}

const hr: React.CSSProperties = { border: "none", borderTop: "1px solid var(--border)", margin: "4px 0" };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
