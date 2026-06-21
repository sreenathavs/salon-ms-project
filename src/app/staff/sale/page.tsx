import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { recordSale } from "./actions";

type ProductRow = {
  id: string;
  name: string;
  price_paise: number;
  track_stock: boolean;
  stock_qty: number;
};

export default async function SalePage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/sale");
  if (ctx.memberships.length === 0) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Sell products</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId =
    searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
      ? searchParams.branch
      : ctx.branches[0].id;

  const supabase = createClient();
  const [{ data }, { data: stylistRows }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, price_paise, track_stock, stock_qty")
      .eq("branch_id", selectedId)
      .eq("is_active", true)
      .eq("is_retail", true)
      .order("name"),
    supabase
      .from("stylists")
      .select("id, name")
      .eq("branch_id", selectedId)
      .eq("is_active", true)
      .order("name"),
  ]);
  const products = (data ?? []) as ProductRow[];
  const stylists = (stylistRows ?? []) as { id: string; name: string }[];

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Sell products</h1>
      <p className="muted" style={{ marginTop: 0 }}>Walk-in retail · issues a GST invoice</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/sale?branch=${br.id}`}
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

      {products.length === 0 ? (
        <div className="card">
          <span className="muted">No retail products. Add them in </span>
          <Link href="/staff/settings">Settings → Products</Link>.
        </div>
      ) : (
        <form action={recordSale} style={{ display: "grid", gap: 12 }}>
          <input type="hidden" name="branchId" value={selectedId} />

          <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, margin: 0, display: "grid", gap: 8 }}>
            <legend style={{ fontWeight: 600, fontSize: 14, padding: "0 6px" }}>Products</legend>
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
          </fieldset>

          <label style={{ display: "grid", gap: 4 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Customer mobile (optional)</span>
            <input name="phone" inputMode="numeric" placeholder="98765 43210" style={inputStyle} />
          </label>

          {stylists.length > 0 && (
            <label style={{ display: "grid", gap: 4 }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>Sold by (commission, optional)</span>
              <select name="stylistId" defaultValue="" style={inputStyle}>
                <option value="">— none —</option>
                {stylists.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </label>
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

          <label style={{ display: "grid", gap: 4 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Coupon code (optional)</span>
            <input name="couponCode" placeholder="DIWALI20" autoCapitalize="characters" style={{ ...inputStyle, fontFamily: "monospace", letterSpacing: 0.5 }} />
          </label>

          <label style={{ display: "grid", gap: 4 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Gift card code (optional)</span>
            <input name="giftCode" placeholder="GC-XXXX-XXXX" autoCapitalize="characters" style={{ ...inputStyle, fontFamily: "monospace", letterSpacing: 0.5 }} />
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
      )}
    </main>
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
  width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
