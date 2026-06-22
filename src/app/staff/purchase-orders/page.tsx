import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { stockStatus } from "@/lib/inventory/engine";
import { createPurchaseOrder } from "./actions";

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

export default async function PurchaseOrdersPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/purchase-orders");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Purchase orders</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const supabase = createClient();
  const [{ data: supRows }, { data: poRows }, { data: prodRows }] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("branch_id", selectedId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("purchase_orders")
      .select("id, number, status, total_paise, amount_paid_paise, expected_at, created_at, suppliers(name)")
      .eq("branch_id", selectedId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("products")
      .select("id, name, sku, cost_paise, track_stock, stock_qty, low_stock_level")
      .eq("branch_id", selectedId)
      .eq("is_active", true)
      .order("name"),
  ]);

  const suppliers = (supRows ?? []) as { id: string; name: string }[];
  const orders = (poRows ?? []) as unknown as {
    id: string; number: string; status: POStatus; total_paise: number;
    amount_paid_paise: number; expected_at: string | null; created_at: string;
    suppliers: { name: string } | null;
  }[];
  const products = (prodRows ?? []) as {
    id: string; name: string; sku: string | null; cost_paise: number;
    track_stock: boolean; stock_qty: number; low_stock_level: number;
  }[];

  const reorder = products.filter((p) => p.track_stock && stockStatus(p) !== "ok");
  const payable = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((s, o) => s + Math.max(0, o.total_paise - o.amount_paid_paise), 0);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Purchase orders</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Outstanding to suppliers {formatINR(payable)} · <Link href={`/staff/suppliers?branch=${selectedId}`}>manage suppliers</Link>
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/purchase-orders?branch=${br.id}`}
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

      {reorder.length > 0 && (
        <div className="card" style={{ background: "#fffbeb", borderColor: "#fde68a" }}>
          <strong>⚠️ {reorder.length} item{reorder.length > 1 ? "s" : ""} low or out</strong>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            {reorder.map((p) => p.name).join(", ")} — add quantities below to re-order.
          </div>
        </div>
      )}

      {suppliers.length === 0 ? (
        <div className="card">
          <span className="muted">Add a supplier first in </span>
          <Link href={`/staff/suppliers?branch=${selectedId}`}>Suppliers</Link>.
        </div>
      ) : products.length === 0 ? (
        <div className="card">
          <span className="muted">No products to order. Add them in </span>
          <Link href="/staff/settings">Settings → Products</Link>.
        </div>
      ) : (
        <details className="card">
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Raise a purchase order</summary>
          <form action={createPurchaseOrder} style={{ display: "grid", gap: 12, marginTop: 12 }}>
            <input type="hidden" name="branchId" value={selectedId} />
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 13 }}>Supplier</span>
              <select name="supplierId" required defaultValue="" style={inputStyle}>
                <option value="" disabled>Choose a supplier…</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <div style={{ display: "flex", gap: 10 }}>
              <label style={{ display: "grid", gap: 4, flex: 1 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>Expected delivery</span>
                <input name="expectedAt" type="date" style={inputStyle} />
              </label>
              <label style={{ display: "grid", gap: 4, flex: 1 }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>Notes</span>
                <input name="notes" placeholder="Optional" style={inputStyle} />
              </label>
            </div>

            <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, margin: 0, display: "grid", gap: 10 }}>
              <legend style={{ fontWeight: 600, fontSize: 13, padding: "0 6px" }}>What to order</legend>
              {products.map((p) => {
                const low = p.track_stock && stockStatus(p) !== "ok";
                return (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 14 }}>
                      {p.name}
                      {p.track_stock && (
                        <span className="muted" style={{ fontSize: 12 }}> · {p.stock_qty} on hand{low ? " ⚠️" : ""}</span>
                      )}
                    </span>
                    <span style={{ display: "flex", gap: 6 }}>
                      <input
                        name={`product_qty_${p.id}`}
                        type="number" min={0} step="1" defaultValue={0}
                        aria-label={`Order qty of ${p.name}`}
                        style={{ ...inputStyle, width: 72, textAlign: "center" }}
                      />
                      <input
                        name={`product_cost_${p.id}`}
                        type="number" min={0} step="1"
                        defaultValue={p.cost_paise ? p.cost_paise / 100 : ""}
                        aria-label={`Unit cost of ${p.name}`}
                        title="Unit cost ₹ (incl. GST)"
                        style={{ ...inputStyle, width: 96, textAlign: "center" }}
                      />
                    </span>
                  </div>
                );
              })}
              <span className="muted" style={{ fontSize: 12 }}>Qty × unit cost (₹, GST-inclusive). Leave qty 0 to skip an item.</span>
            </fieldset>

            <button className="btn" type="submit">Create purchase order</button>
          </form>
        </details>
      )}

      <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Recent orders</h2>
      {orders.length === 0 ? (
        <div className="card"><span className="muted">No purchase orders yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {orders.map((o) => {
            const badge = STATUS_BADGE[o.status];
            const due = Math.max(0, o.total_paise - o.amount_paid_paise);
            return (
              <Link
                key={o.id}
                href={`/staff/purchase-orders/${o.id}`}
                className="card"
                style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none", color: "var(--fg)" }}
              >
                <span>
                  <div style={{ fontWeight: 700 }}>{o.suppliers?.name ?? "Supplier"}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {o.number} · {fmtDate(o.created_at)}
                    {o.expected_at && o.status !== "received" && <> · ETA {fmtDate(o.expected_at)}</>}
                  </div>
                </span>
                <span style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 700 }}>{formatINR(o.total_paise)}</div>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
                    {badge.label}
                  </span>
                  {due > 0 && o.status !== "cancelled" && (
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{formatINR(due)} due</div>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
