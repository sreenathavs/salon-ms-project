import Link from "next/link";
import { headers } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { waLink, invoiceText, reviewRequestText } from "@/lib/notify/whatsapp";
import { PrintButton } from "./PrintButton";

type Invoice = {
  id: string;
  number: string;
  branch_id: string;
  appointment_id: string | null;
  gstin: string | null;
  subtotal_paise: number;
  discount_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  deposit_paise: number;
  tip_paise: number;
  gift_card_paise: number;
  payment_method: string | null;
  status: string;
  created_at: string;
  customers: { name: string | null; phone: string } | null;
};

type Item = {
  id: string;
  description: string;
  hsn_sac: string | null;
  qty: number;
  gst_rate: number;
  taxable_paise: number;
  tax_paise: number;
  line_total_paise: number;
};

function invoiceDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export default async function InvoicePage({ params }: { params: { id: string } }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect(`/login?next=/staff/invoice/${params.id}`);

  const supabase = createClient();
  const { data: invRaw } = await supabase
    .from("invoices")
    .select(
      "id, number, branch_id, appointment_id, gstin, subtotal_paise, discount_paise, cgst_paise, sgst_paise, igst_paise, total_paise, deposit_paise, tip_paise, gift_card_paise, payment_method, status, created_at, customers(name, phone)",
    )
    .eq("id", params.id)
    .maybeSingle();
  if (!invRaw) notFound();
  const inv = invRaw as unknown as Invoice;

  const [{ data: itemsRaw }, { data: branch }] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("id, description, hsn_sac, qty, gst_rate, taxable_paise, tax_paise, line_total_paise")
      .eq("invoice_id", inv.id),
    supabase.from("branches").select("name, address, city, phone, gstin").eq("id", inv.branch_id).single(),
  ]);
  const items = (itemsRaw ?? []) as Item[];

  const salonName = branch?.name ?? "the salon";
  const waUrl = waLink(
    inv.customers?.phone ?? null,
    invoiceText({ salonName, number: inv.number, totalPaise: inv.total_paise }),
  );

  // Post-visit review ask — absolute link so it works from the customer's phone.
  let reviewWaUrl: string | null = null;
  if (inv.appointment_id) {
    const h = headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    const proto = h.get("x-forwarded-proto") ?? "https";
    if (host) {
      const reviewUrl = `${proto}://${host}/review/${inv.appointment_id}`;
      reviewWaUrl = waLink(
        inv.customers?.phone ?? null,
        reviewRequestText({ salonName, reviewUrl, customerName: inv.customers?.name }),
      );
    }
  }

  return (
    <main className="container">
      <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/staff/calendar" className="muted" style={{ textDecoration: "none" }}>← Calendar</Link>
        <div style={{ display: "flex", gap: 8 }}>
          <PrintButton />
          <a href={waUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ width: "auto", padding: "10px 16px", minHeight: 0 }}>
            Send on WhatsApp
          </a>
        </div>
      </div>

      {reviewWaUrl && (
        <a
          href={reviewWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="no-print btn"
          style={{ marginTop: 12, background: "transparent", color: "var(--accent)", border: "1px solid var(--border)" }}
        >
          Ask for a ⭐ review on WhatsApp
        </a>
      )}

      <div className="card" style={{ marginTop: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{branch?.name}</div>
            {branch?.address && <div className="muted" style={{ fontSize: 13 }}>{branch.address}</div>}
            {branch?.city && <div className="muted" style={{ fontSize: 13 }}>{branch.city}</div>}
            {branch?.phone && <div className="muted" style={{ fontSize: 13 }}>📞 {branch.phone}</div>}
            {(inv.gstin || branch?.gstin) && (
              <div className="muted" style={{ fontSize: 13 }}>GSTIN: {inv.gstin ?? branch?.gstin}</div>
            )}
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>
            Tax Invoice
          </span>
        </div>

        <hr style={hr} />
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
          <div>
            <div className="muted">Invoice no.</div>
            <div style={{ fontWeight: 700 }}>{inv.number}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="muted">Date</div>
            <div style={{ fontWeight: 700 }}>{invoiceDate(inv.created_at)}</div>
          </div>
        </div>

        {inv.customers && (
          <>
            <hr style={hr} />
            <div style={{ fontSize: 13 }}>
              <span className="muted">Billed to: </span>
              {inv.customers.name ? `${inv.customers.name} · ` : ""}{inv.customers.phone}
            </div>
          </>
        )}

        <hr style={hr} />
        {/* Line items */}
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--muted)" }}>
              <th style={th}>Item</th>
              <th style={{ ...th, textAlign: "right" }}>Taxable</th>
              <th style={{ ...th, textAlign: "right" }}>GST</th>
              <th style={{ ...th, textAlign: "right" }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td style={td}>
                  {it.description}
                  <div className="muted" style={{ fontSize: 11 }}>
                    HSN/SAC {it.hsn_sac ?? "—"} · GST {Number(it.gst_rate)}%
                  </div>
                </td>
                <td style={{ ...td, textAlign: "right" }}>{formatINR(it.taxable_paise)}</td>
                <td style={{ ...td, textAlign: "right" }}>{formatINR(it.tax_paise)}</td>
                <td style={{ ...td, textAlign: "right" }}>{formatINR(it.line_total_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <hr style={hr} />
        <Row label="Taxable value" value={formatINR(inv.subtotal_paise)} muted />
        {inv.discount_paise > 0 && <Row label="Discount" value={"− " + formatINR(inv.discount_paise)} muted />}
        {inv.igst_paise > 0 ? (
          <Row label="IGST" value={formatINR(inv.igst_paise)} muted />
        ) : (
          <>
            <Row label="CGST" value={formatINR(inv.cgst_paise)} muted />
            <Row label="SGST" value={formatINR(inv.sgst_paise)} muted />
          </>
        )}
        <hr style={hr} />
        <Row label="Total" value={formatINR(inv.total_paise)} strong />
        {inv.tip_paise > 0 && <Row label="Tip (not taxable)" value={formatINR(inv.tip_paise)} muted />}
        {inv.deposit_paise > 0 && <Row label="Deposit paid" value={"− " + formatINR(inv.deposit_paise)} muted />}
        {inv.gift_card_paise > 0 && <Row label="Gift card" value={"− " + formatINR(inv.gift_card_paise)} muted />}
        {(inv.tip_paise > 0 || inv.deposit_paise > 0 || inv.gift_card_paise > 0) && (
          <Row
            label="Amount paid"
            value={formatINR(Math.max(0, inv.total_paise + inv.tip_paise - inv.deposit_paise - inv.gift_card_paise))}
            strong
          />
        )}
        <div className="muted" style={{ fontSize: 12, marginTop: 6, textTransform: "capitalize" }}>
          {inv.status} · paid by {inv.payment_method ?? "—"}
          {inv.deposit_paise > 0 && <span> · incl. deposit</span>}
        </div>
      </div>

      <p className="no-print muted" style={{ fontSize: 12, textAlign: "center" }}>
        This is a computer-generated GST invoice.
      </p>
    </main>
  );
}

function Row({ label, value, muted, strong }: { label: string; value: string; muted?: boolean; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: strong ? 800 : 400, fontSize: strong ? 16 : 14 }}>
      <span className={muted ? "muted" : undefined}>{label}</span>
      <span className={muted ? "muted" : undefined}>{value}</span>
    </div>
  );
}

const hr: React.CSSProperties = { border: "none", borderTop: "1px solid var(--border)", margin: "10px 0" };
const th: React.CSSProperties = { padding: "4px 0", fontWeight: 600, fontSize: 12 };
const td: React.CSSProperties = { padding: "6px 0", verticalAlign: "top" };
