import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { lineOutstanding, outstandingPayablePaise } from "@/lib/purchasing/engine";
import { receivePurchaseOrder, payPurchaseOrder, cancelPurchaseOrder } from "../actions";

type POStatus = "draft" | "ordered" | "partial" | "received" | "cancelled";

const STATUS_BADGE: Record<POStatus, { bg: string; fg: string; label: string }> = {
  draft: { bg: "#e5e7eb", fg: "#374151", label: "Draft" },
  ordered: { bg: "#dbeafe", fg: "#1e40af", label: "Ordered" },
  partial: { bg: "#fef9c3", fg: "#854d0e", label: "Part-received" },
  received: { bg: "#dcfce7", fg: "#166534", label: "Received" },
  cancelled: { bg: "#fee2e2", fg: "#991b1b", label: "Cancelled" },
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export default async function PurchaseOrderDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect(`/login?next=/staff/purchase-orders/${params.id}`);
  if (ctx.memberships.length === 0) redirect("/staff");

  const supabase = createClient();
  const { data: poRaw } = await supabase
    .from("purchase_orders")
    .select("id, number, status, expected_at, ordered_at, received_at, notes, subtotal_paise, tax_paise, total_paise, amount_paid_paise, suppliers(name, phone, gstin, payment_terms_days)")
    .eq("id", params.id)
    .maybeSingle();
  if (!poRaw) notFound();
  const po = poRaw as unknown as {
    id: string; number: string; status: POStatus; expected_at: string | null;
    ordered_at: string | null; received_at: string | null; notes: string | null;
    subtotal_paise: number; tax_paise: number; total_paise: number; amount_paid_paise: number;
    suppliers: { name: string; phone: string | null; gstin: string | null; payment_terms_days: number } | null;
  };

  const { data: itemRows } = await supabase
    .from("purchase_order_items")
    .select("id, description, hsn_sac, qty_ordered, qty_received, unit_cost_paise, gst_rate")
    .eq("purchase_order_id", params.id)
    .order("created_at");
  const items = (itemRows ?? []) as {
    id: string; description: string; hsn_sac: string | null;
    qty_ordered: number; qty_received: number; unit_cost_paise: number; gst_rate: number;
  }[];

  const badge = STATUS_BADGE[po.status];
  const due = outstandingPayablePaise(po);
  const open = po.status === "ordered" || po.status === "partial";
  const canCancel = po.status === "draft" || po.status === "ordered";

  return (
    <main className="container">
      <Link href="/staff/purchase-orders" className="muted" style={{ textDecoration: "none" }}>← Purchase orders</Link>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>{po.suppliers?.name ?? "Supplier"}</h1>
        <span style={{ fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
          {badge.label}
        </span>
      </div>
      <p className="muted" style={{ marginTop: 2 }}>
        {po.number}
        {po.ordered_at && <> · ordered {fmtDate(po.ordered_at)}</>}
        {po.expected_at && po.status !== "received" && <> · ETA {fmtDate(po.expected_at)}</>}
        {po.received_at && <> · received {fmtDate(po.received_at)}</>}
      </p>
      {po.suppliers?.gstin && <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Supplier GSTIN {po.suppliers.gstin}</p>}
      {po.notes && <p style={{ marginTop: 0, fontSize: 14 }}>{po.notes}</p>}

      {/* Lines + receive */}
      <form action={receivePurchaseOrder} style={{ marginTop: 8 }}>
        <input type="hidden" name="poId" value={po.id} />
        <div style={{ display: "grid", gap: 8 }}>
          {items.map((it) => {
            const outstanding = lineOutstanding(it);
            return (
              <div key={it.id} className="card" style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{it.description}</span>
                  <span style={{ fontWeight: 700 }}>{formatINR(it.qty_ordered * it.unit_cost_paise)}</span>
                </div>
                <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  {it.qty_ordered} × {formatINR(it.unit_cost_paise)}
                  {it.hsn_sac && <> · HSN {it.hsn_sac}</>}
                  {" · "}
                  <strong style={{ color: outstanding === 0 ? "#166534" : undefined }}>
                    {it.qty_received}/{it.qty_ordered} received
                  </strong>
                </div>
                {open && outstanding > 0 && (
                  <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8, fontSize: 13 }}>
                    <span style={{ fontWeight: 600 }}>Receive now</span>
                    <input
                      name={`recv_${it.id}`}
                      type="number" min={0} max={outstanding} step="1" defaultValue={outstanding}
                      aria-label={`Receive quantity of ${it.description}`}
                      style={{ ...inputStyle, width: 80, textAlign: "center" }}
                    />
                    <span className="muted">of {outstanding} pending</span>
                  </label>
                )}
              </div>
            );
          })}
        </div>

        {/* Totals */}
        <div className="card" style={{ display: "grid", gap: 6, marginTop: 8 }}>
          <Row label="Taxable value" value={formatINR(po.subtotal_paise)} muted />
          <Row label="Input GST (ITC)" value={formatINR(po.tax_paise)} muted />
          <hr style={hr} />
          <Row label="Total payable" value={formatINR(po.total_paise)} strong />
          {po.amount_paid_paise > 0 && <Row label="Paid" value={"− " + formatINR(po.amount_paid_paise)} muted />}
          {due > 0 && po.status !== "cancelled" && <Row label="Outstanding" value={formatINR(due)} strong />}
        </div>

        {open && (
          <button className="btn" type="submit" style={{ marginTop: 12 }}>Receive delivery into stock</button>
        )}
      </form>

      {/* Pay supplier */}
      {ctx.isAdmin && due > 0 && po.status !== "cancelled" && (
        <div className="card" style={{ marginTop: 8 }}>
          <strong style={{ fontSize: 14 }}>Record a payment</strong>
          <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>
            {po.suppliers && po.suppliers.payment_terms_days > 0
              ? `Terms: net ${po.suppliers.payment_terms_days} days`
              : "Due on delivery"}
          </div>
          <form action={payPurchaseOrder} style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="hidden" name="poId" value={po.id} />
            <input name="amount" type="number" min={0} step="1" placeholder={`Amount ₹ (max ${(due / 100).toFixed(0)})`} style={{ ...inputStyle, flex: 1 }} />
            <button type="submit" style={ghostBtn}>Pay</button>
          </form>
          <form action={payPurchaseOrder} style={{ marginTop: 8 }}>
            <input type="hidden" name="poId" value={po.id} />
            <input type="hidden" name="full" value="true" />
            <button type="submit" style={ghostBtn}>Mark fully paid · {formatINR(due)}</button>
          </form>
        </div>
      )}

      {/* Cancel */}
      {ctx.isAdmin && canCancel && (
        <form action={cancelPurchaseOrder} style={{ marginTop: 12 }}>
          <input type="hidden" name="poId" value={po.id} />
          <button type="submit" style={{ ...ghostBtn, color: "#991b1b", borderColor: "#fecaca" }}>Cancel this PO</button>
        </form>
      )}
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

const hr: React.CSSProperties = { border: "none", borderTop: "1px solid var(--border)", margin: "4px 0" };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 12px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 14, cursor: "pointer",
};
