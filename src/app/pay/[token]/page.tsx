import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatINR } from "@/lib/billing/gst";
import { upiIntentUrl } from "@/lib/billing/upi";
import { payLink } from "./actions";

export const dynamic = "force-dynamic";

export default async function PayPage({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams: { done?: string; error?: string };
}) {
  const admin = createAdminClient();
  const { data: linkRaw } = await admin
    .from("payment_links")
    .select("token, label, amount_paise, status, invoice_id, branch_id")
    .eq("token", params.token)
    .maybeSingle();
  if (!linkRaw) notFound();
  const link = linkRaw as {
    token: string; label: string | null; amount_paise: number;
    status: "pending" | "paid" | "cancelled"; invoice_id: string; branch_id: string;
  };

  const [{ data: invoice }, { data: branch }] = await Promise.all([
    admin.from("invoices").select("number, status").eq("id", link.invoice_id).maybeSingle(),
    admin.from("branches").select("name, upi_vpa").eq("id", link.branch_id).maybeSingle(),
  ]);

  const paid = link.status === "paid" || searchParams.done === "1";
  const cancelled = link.status === "cancelled";

  const upiUrl = !paid && !cancelled && branch?.upi_vpa
    ? upiIntentUrl({
        vpa: branch.upi_vpa,
        payeeName: branch.name,
        amountPaise: link.amount_paise,
        note: invoice?.number ? `Bill ${invoice.number}` : "Salon bill",
      })
    : null;

  return (
    <main className="container" style={{ maxWidth: 460 }}>
      <h1 style={{ fontSize: 22, marginTop: 24, marginBottom: 2 }}>{branch?.name ?? "Pay your bill"}</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {invoice?.number ? `Invoice ${invoice.number}` : "Salon bill"}
        {link.label ? ` · ${link.label}` : ""}
      </p>

      <div className="card" style={{ textAlign: "center", padding: "24px 16px" }}>
        <div className="muted" style={{ fontSize: 13 }}>Amount</div>
        <div style={{ fontSize: 34, fontWeight: 800, margin: "4px 0" }}>{formatINR(link.amount_paise)}</div>

        {paid ? (
          <div style={{ color: "#166534", fontWeight: 700, marginTop: 8 }}>✅ Paid — thank you!</div>
        ) : cancelled ? (
          <div className="muted" style={{ marginTop: 8 }}>This payment link was cancelled.</div>
        ) : (
          <>
            {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}
            {upiUrl && (
              <a href={upiUrl} className="btn" style={{ marginTop: 12 }}>
                Open UPI app · {formatINR(link.amount_paise)}
              </a>
            )}
            <form action={payLink} style={{ marginTop: 12 }}>
              <input type="hidden" name="token" value={link.token} />
              <button
                className="btn"
                type="submit"
                style={upiUrl ? { background: "transparent", color: "var(--accent)", border: "1px solid var(--border)" } : undefined}
              >
                I&apos;ve paid · confirm
              </button>
            </form>
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              Pay with any UPI app, then tap confirm. Your share settles instantly.
            </p>
          </>
        )}
      </div>

      <p className="muted" style={{ fontSize: 12, textAlign: "center" }}>Secured by {branch?.name ?? "the salon"} · SalonMS</p>
    </main>
  );
}
