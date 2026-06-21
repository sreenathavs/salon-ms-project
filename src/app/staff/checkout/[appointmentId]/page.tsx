import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { computeInvoice, formatINR } from "@/lib/billing/gst";
import { upiIntentUrl } from "@/lib/billing/upi";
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
    .select("id, branch_id, service_id, status, customers(name, phone)")
    .eq("id", params.appointmentId)
    .maybeSingle();
  if (!apptRaw) notFound();
  const appt = apptRaw as unknown as {
    branch_id: string;
    service_id: string;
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

  const { lines, totals } = computeInvoice([
    {
      description: service.name,
      hsnSac: service.hsn_sac,
      qty: 1,
      unitInclPaise: service.price_paise,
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

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Discount (₹)</span>
          <input name="discount" type="number" min={0} step="1" defaultValue={0} style={inputStyle} />
        </label>

        <fieldset style={{ border: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
          <legend style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Payment method</legend>
          <Method value="upi" label="UPI" defaultChecked />
          <Method value="cash" label="Cash" />
          <Method value="card" label="Card" />
        </fieldset>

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
