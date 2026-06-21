import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { stockStatus, inventoryValuePaise, type StockStatus } from "@/lib/inventory/engine";
import { receiveStock, adjustStock } from "./actions";

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  price_paise: number;
  cost_paise: number;
  track_stock: boolean;
  stock_qty: number;
  low_stock_level: number;
  is_active: boolean;
};

const BADGE: Record<StockStatus, { bg: string; fg: string; label: string }> = {
  ok: { bg: "#dcfce7", fg: "#166534", label: "In stock" },
  low: { bg: "#fef9c3", fg: "#854d0e", label: "Low" },
  out: { bg: "#fee2e2", fg: "#991b1b", label: "Out" },
  untracked: { bg: "#e5e7eb", fg: "#374151", label: "Untracked" },
};

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/inventory");
  if (ctx.memberships.length === 0) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Inventory</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId =
    searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
      ? searchParams.branch
      : ctx.branches[0].id;

  const supabase = createClient();
  const { data } = await supabase
    .from("products")
    .select("id, name, sku, category, price_paise, cost_paise, track_stock, stock_qty, low_stock_level, is_active")
    .eq("branch_id", selectedId)
    .eq("is_active", true)
    .order("name");
  const products = (data ?? []) as ProductRow[];

  const tracked = products.filter((p) => p.track_stock);
  const lowOrOut = tracked.filter((p) => stockStatus(p) !== "ok");
  const stockValue = inventoryValuePaise(products);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Inventory</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Stock value {formatINR(stockValue)} · {tracked.length} tracked
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/inventory?branch=${br.id}`}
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

      {lowOrOut.length > 0 && (
        <div className="card" style={{ background: "#fffbeb", borderColor: "#fde68a" }}>
          <strong>⚠️ {lowOrOut.length} item{lowOrOut.length > 1 ? "s" : ""} need re-ordering</strong>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            {lowOrOut.map((p) => p.name).join(", ")}
          </div>
        </div>
      )}

      {products.length === 0 ? (
        <div className="card">
          <span className="muted">No products yet. Add them in </span>
          <Link href="/staff/settings">Settings → Products</Link>.
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {products.map((p) => {
            const status = stockStatus(p);
            const badge = BADGE[status];
            return (
              <details key={p.id} className="card" style={{ margin: 0 }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>
                    {p.name}
                    {p.sku && <span className="muted" style={{ fontWeight: 400 }}> · {p.sku}</span>}
                  </span>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {p.track_stock && <span style={{ fontWeight: 700 }}>{p.stock_qty}</span>}
                    <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
                      {badge.label}
                    </span>
                  </span>
                </summary>

                <div className="muted" style={{ fontSize: 13, margin: "10px 0" }}>
                  Retail {formatINR(p.price_paise)} · Cost {formatINR(p.cost_paise)}
                  {p.track_stock && <> · Low-stock at {p.low_stock_level}</>}
                </div>

                <form action={receiveStock} style={{ display: "grid", gap: 8, marginBottom: 10 }}>
                  <input type="hidden" name="productId" value={p.id} />
                  <strong style={{ fontSize: 13 }}>Receive delivery</strong>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input name="qty" type="number" min={1} step="1" placeholder="Qty" style={{ ...inputStyle, flex: 1 }} required />
                    <input name="cost" type="number" min={0} step="1" placeholder="Unit cost ₹ (optional)" style={{ ...inputStyle, flex: 2 }} />
                  </div>
                  <input name="note" placeholder="Note / supplier (optional)" style={inputStyle} />
                  <button className="btn" type="submit" style={{ minHeight: 40 }}>Add to stock</button>
                </form>

                <form action={adjustStock} style={{ display: "grid", gap: 8 }}>
                  <input type="hidden" name="productId" value={p.id} />
                  <strong style={{ fontSize: 13 }}>Adjust (stock take / breakage)</strong>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input name="delta" type="number" step="1" placeholder="± qty" style={{ ...inputStyle, flex: 1 }} required />
                    <input name="note" placeholder="Reason" style={{ ...inputStyle, flex: 2 }} />
                  </div>
                  <button type="submit" style={ghostBtn}>Apply adjustment</button>
                </form>
              </details>
            );
          })}
        </div>
      )}
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "10px 12px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 14, cursor: "pointer",
};
