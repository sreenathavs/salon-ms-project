import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import {
  updateBranch,
  upsertService,
  toggleService,
  upsertProduct,
  toggleProduct,
  setStylistCommission,
  inviteStaff,
  cancelInvite,
  removeStaff,
} from "./actions";

type BranchRow = {
  id: string;
  organization_id: string;
  name: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  gstin: string | null;
  upi_vpa: string | null;
  invoice_prefix: string | null;
  open_hour: number;
  close_hour: number;
  deposit_paise: number;
  default_service_commission_pct: number;
  default_product_commission_pct: number;
};

type StylistRow = {
  id: string;
  name: string;
  title: string | null;
  service_commission_pct: number | null;
  product_commission_pct: number | null;
};

type ServiceRow = {
  id: string;
  name: string;
  category: string | null;
  price_paise: number;
  gst_rate: number;
  hsn_sac: string | null;
  duration_min: number;
  is_active: boolean;
  master_service_id: string | null;
  master_services: { price_locked: boolean } | { price_locked: boolean }[] | null;
};

type ProductRow = {
  id: string;
  name: string;
  sku: string | null;
  category: string | null;
  hsn_sac: string | null;
  price_paise: number;
  cost_paise: number;
  gst_rate: number;
  track_stock: boolean;
  stock_qty: number;
  low_stock_level: number;
  is_retail: boolean;
  is_active: boolean;
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/settings");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>
          ← Front desk
        </Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Settings</h1>
        <div className="card">No branch to configure yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const orgId = ctx.branches.find((b) => b.id === selectedId)!.organization_id;

  const supabase = createClient();
  const [{ data: branch }, { data: services }, { data: products }, { data: stylists }, { data: memberships }, { data: invites }] =
    await Promise.all([
      supabase.from("branches").select("*").eq("id", selectedId).single(),
      supabase
        .from("services")
        .select("id, name, category, price_paise, gst_rate, hsn_sac, duration_min, is_active, master_service_id, master_services(price_locked)")
        .eq("branch_id", selectedId)
        .order("name"),
      supabase
        .from("products")
        .select("id, name, sku, category, hsn_sac, price_paise, cost_paise, gst_rate, track_stock, stock_qty, low_stock_level, is_retail, is_active")
        .eq("branch_id", selectedId)
        .order("name"),
      supabase
        .from("stylists")
        .select("id, name, title, service_commission_pct, product_commission_pct")
        .eq("branch_id", selectedId)
        .eq("is_active", true)
        .order("name"),
      supabase
        .from("memberships")
        .select("id, role, branch_id, user_id")
        .eq("organization_id", orgId),
      supabase
        .from("staff_invites")
        .select("id, phone, role, branch_id")
        .eq("organization_id", orgId)
        .is("claimed_at", null),
    ]);

  const b = branch as BranchRow | null;
  const svc = (services ?? []) as ServiceRow[];
  const prods = (products ?? []) as ProductRow[];
  const team = (stylists ?? []) as StylistRow[];

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>
        ← Front desk
      </Link>
      <h1 style={{ fontSize: 22, marginTop: 12 }}>Settings</h1>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/settings?branch=${br.id}`}
              className="card"
              style={{
                margin: 0,
                padding: "8px 12px",
                textDecoration: "none",
                color: "var(--fg)",
                fontWeight: br.id === selectedId ? 700 : 400,
                border: br.id === selectedId ? "1px solid var(--accent)" : "1px solid var(--border)",
              }}
            >
              {br.name}
            </Link>
          ))}
        </div>
      )}

      {/* ---------------- Branch / GST / UPI ---------------- */}
      <h2 style={sectionStyle}>Salon & GST</h2>
      {b && (
        <form action={updateBranch} className="card" style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="branchId" value={b.id} />
          <Field label="Branch name">
            <input name="name" defaultValue={b.name} style={inputStyle} />
          </Field>
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="City" style={{ flex: 1 }}>
              <input name="city" defaultValue={b.city ?? ""} style={inputStyle} />
            </Field>
            <Field label="Contact mobile" style={{ flex: 1 }}>
              <input name="phone" defaultValue={b.phone ?? ""} style={inputStyle} />
            </Field>
          </div>
          <Field label="Address">
            <input name="address" defaultValue={b.address ?? ""} style={inputStyle} />
          </Field>
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="GSTIN" style={{ flex: 1 }}>
              <input name="gstin" defaultValue={b.gstin ?? ""} style={inputStyle} />
            </Field>
            <Field label="Invoice prefix" style={{ width: 120 }}>
              <input name="invoicePrefix" defaultValue={b.invoice_prefix ?? ""} style={inputStyle} />
            </Field>
          </div>
          <Field label="UPI VPA" hint="Used for the UPI QR / pay link at checkout">
            <input name="upiVpa" defaultValue={b.upi_vpa ?? ""} placeholder="glowandco@upi" style={inputStyle} />
          </Field>
          <Field label="No-show deposit (₹)" hint="0 = off. Collected at online booking, credited at checkout.">
            <input name="deposit" type="number" min={0} step="1" defaultValue={b.deposit_paise / 100} style={inputStyle} />
          </Field>
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="Default service commission (%)" hint="Per-stylist overrides below" style={{ flex: 1 }}>
              <input name="svcCommission" type="number" min={0} max={100} step="0.5" defaultValue={b.default_service_commission_pct} style={inputStyle} />
            </Field>
            <Field label="Default retail commission (%)" style={{ flex: 1 }}>
              <input name="prodCommission" type="number" min={0} max={100} step="0.5" defaultValue={b.default_product_commission_pct} style={inputStyle} />
            </Field>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="Opens (hour)" style={{ flex: 1 }}>
              <input name="openHour" type="number" min={0} max={23} defaultValue={b.open_hour} style={inputStyle} />
            </Field>
            <Field label="Closes (hour)" style={{ flex: 1 }}>
              <input name="closeHour" type="number" min={0} max={23} defaultValue={b.close_hour} style={inputStyle} />
            </Field>
          </div>
          <button className="btn" type="submit">Save salon settings</button>
        </form>
      )}

      {/* ---------------- Services ---------------- */}
      <h2 style={sectionStyle}>Services</h2>
      {svc.length === 0 && <p className="muted">No services yet — add your first below.</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {svc.map((s) => {
          const priceLocked = !!(Array.isArray(s.master_services) ? s.master_services[0]?.price_locked : s.master_services?.price_locked);
          return (
          <details key={s.id} className="card" style={{ margin: 0 }}>
            <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 600, opacity: s.is_active ? 1 : 0.5 }}>
                {s.name} {!s.is_active && <span className="muted">(hidden)</span>}
                {s.master_service_id && <span title="From the HQ catalog" style={{ fontSize: 11, marginLeft: 6 }}>🔗</span>}
              </span>
              <span className="muted">{formatINR(s.price_paise)} · {s.duration_min}m{priceLocked && " · 🔒"}</span>
            </summary>
            <form action={upsertService} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <input type="hidden" name="serviceId" value={s.id} />
              <ServiceFields service={s} orgId={orgId} branchId={selectedId} priceLocked={priceLocked} />
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn" type="submit" style={{ flex: 1 }}>Save</button>
              </div>
            </form>
            <form action={toggleService} style={{ marginTop: 8 }}>
              <input type="hidden" name="serviceId" value={s.id} />
              <input type="hidden" name="active" value={(!s.is_active).toString()} />
              <button type="submit" style={ghostBtn}>
                {s.is_active ? "Hide from booking" : "Show in booking"}
              </button>
            </form>
          </details>
          );
        })}
      </div>

      <details className="card" style={{ marginTop: 8 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Add a service</summary>
        <form action={upsertService} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <ServiceFields orgId={orgId} branchId={selectedId} />
          <button className="btn" type="submit">Add service</button>
        </form>
      </details>

      {/* ---------------- Products (retail / back-bar) ---------------- */}
      <h2 style={sectionStyle}>Products</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Retail goods & back-bar stock. Manage stock levels on the{" "}
        <Link href="/staff/inventory">Inventory</Link> page.
      </p>
      {prods.length === 0 && <p className="muted">No products yet — add your first below.</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {prods.map((p) => (
          <details key={p.id} className="card" style={{ margin: 0 }}>
            <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between" }}>
              <span style={{ fontWeight: 600, opacity: p.is_active ? 1 : 0.5 }}>
                {p.name} {!p.is_active && <span className="muted">(hidden)</span>}
              </span>
              <span className="muted">
                {formatINR(p.price_paise)}
                {p.track_stock ? ` · ${p.stock_qty} in stock` : " · untracked"}
              </span>
            </summary>
            <form action={upsertProduct} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <input type="hidden" name="productId" value={p.id} />
              <ProductFields product={p} orgId={orgId} branchId={selectedId} />
              <button className="btn" type="submit">Save</button>
            </form>
            <form action={toggleProduct} style={{ marginTop: 8 }}>
              <input type="hidden" name="productId" value={p.id} />
              <input type="hidden" name="active" value={(!p.is_active).toString()} />
              <button type="submit" style={ghostBtn}>
                {p.is_active ? "Hide from sale" : "Show in sale"}
              </button>
            </form>
          </details>
        ))}
      </div>

      <details className="card" style={{ marginTop: 8 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Add a product</summary>
        <form action={upsertProduct} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <ProductFields orgId={orgId} branchId={selectedId} />
          <button className="btn" type="submit">Add product</button>
        </form>
      </details>

      {/* ---------------- Commissions (per stylist) ---------------- */}
      {team.length > 0 && (
        <>
          <h2 style={sectionStyle}>Stylist commission</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            Override the branch default per stylist (blank = use default:{" "}
            {b?.default_service_commission_pct ?? 0}% service / {b?.default_product_commission_pct ?? 0}% retail).
            See earnings on the <Link href="/staff/payroll">Payroll</Link> page.
          </p>
          <div style={{ display: "grid", gap: 8 }}>
            {team.map((st) => (
              <form
                key={st.id}
                action={setStylistCommission}
                className="card"
                style={{ margin: 0, display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}
              >
                <input type="hidden" name="stylistId" value={st.id} />
                <div style={{ flex: "1 1 140px", minWidth: 120 }}>
                  <div style={{ fontWeight: 600 }}>{st.name}</div>
                  {st.title && <div className="muted" style={{ fontSize: 12 }}>{st.title}</div>}
                </div>
                <Field label="Service %" style={{ width: 90 }}>
                  <input
                    name="svcPct"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    defaultValue={st.service_commission_pct ?? ""}
                    placeholder={String(b?.default_service_commission_pct ?? 0)}
                    style={inputStyle}
                  />
                </Field>
                <Field label="Retail %" style={{ width: 90 }}>
                  <input
                    name="prodPct"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    defaultValue={st.product_commission_pct ?? ""}
                    placeholder={String(b?.default_product_commission_pct ?? 0)}
                    style={inputStyle}
                  />
                </Field>
                <button className="btn" type="submit" style={{ width: "auto", padding: "10px 16px", minHeight: 0 }}>Save</button>
              </form>
            ))}
          </div>
        </>
      )}

      {/* ---------------- Staff ---------------- */}
      <h2 style={sectionStyle}>Team</h2>
      <div style={{ display: "grid", gap: 8 }}>
        {(memberships ?? []).map((m) => (
          <div key={m.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span>
              <strong style={{ textTransform: "capitalize" }}>{m.role}</strong>
              {m.user_id === ctx.userId && <span className="muted"> (you)</span>}
              <span className="muted"> · {m.branch_id ? "branch" : "org-wide"}</span>
            </span>
            {m.user_id !== ctx.userId && (
              <form action={removeStaff}>
                <input type="hidden" name="membershipId" value={m.id} />
                <button type="submit" style={ghostBtn}>Remove</button>
              </form>
            )}
          </div>
        ))}
      </div>

      {(invites ?? []).length > 0 && (
        <>
          <h3 style={{ ...sectionStyle, fontSize: 14 }}>Pending invites</h3>
          <div style={{ display: "grid", gap: 8 }}>
            {(invites ?? []).map((iv) => (
              <div key={iv.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>
                  <strong>{iv.phone}</strong>
                  <span className="muted" style={{ textTransform: "capitalize" }}> · {iv.role}</span>
                </span>
                <form action={cancelInvite}>
                  <input type="hidden" name="inviteId" value={iv.id} />
                  <button type="submit" style={ghostBtn}>Cancel</button>
                </form>
              </div>
            ))}
          </div>
        </>
      )}

      <details className="card" style={{ marginTop: 8 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Invite a team member</summary>
        <form action={inviteStaff} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <input type="hidden" name="orgId" value={orgId} />
          <input type="hidden" name="branchId" value={selectedId} />
          <Field label="Mobile number" hint="They're added when they next log in">
            <input name="phone" inputMode="numeric" placeholder="98765 43210" style={inputStyle} required />
          </Field>
          <Field label="Role">
            <select name="role" defaultValue="receptionist" style={inputStyle}>
              <option value="receptionist">Receptionist</option>
              <option value="stylist">Stylist</option>
              <option value="manager">Manager</option>
              <option value="owner">Owner</option>
            </select>
          </Field>
          <button className="btn" type="submit">Send invite</button>
        </form>
      </details>
    </main>
  );
}

function ServiceFields({
  service,
  orgId,
  branchId,
  priceLocked,
}: {
  service?: ServiceRow;
  orgId: string;
  branchId: string;
  priceLocked?: boolean;
}) {
  return (
    <>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="branchId" value={branchId} />
      <Field label="Name">
        <input name="name" defaultValue={service?.name ?? ""} required style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Category" style={{ flex: 1 }}>
          <input name="category" defaultValue={service?.category ?? ""} placeholder="Hair" style={inputStyle} />
        </Field>
        <Field label="Price (₹, incl. GST)" hint={priceLocked ? "🔒 Locked by HQ catalog" : undefined} style={{ flex: 1 }}>
          <input
            name="price"
            type="number"
            min={0}
            step="1"
            defaultValue={service ? service.price_paise / 100 : ""}
            readOnly={priceLocked}
            style={{ ...inputStyle, ...(priceLocked ? { opacity: 0.6, cursor: "not-allowed" } : {}) }}
          />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="GST %" style={{ flex: 1 }}>
          <input name="gstRate" type="number" min={0} max={28} step="0.01" defaultValue={service?.gst_rate ?? 18} style={inputStyle} />
        </Field>
        <Field label="HSN/SAC" style={{ flex: 1 }}>
          <input name="hsnSac" defaultValue={service?.hsn_sac ?? "999721"} style={inputStyle} />
        </Field>
        <Field label="Mins" style={{ width: 80 }}>
          <input name="durationMin" type="number" min={5} step="5" defaultValue={service?.duration_min ?? 30} style={inputStyle} />
        </Field>
      </div>
    </>
  );
}

function ProductFields({
  product,
  orgId,
  branchId,
}: {
  product?: ProductRow;
  orgId: string;
  branchId: string;
}) {
  return (
    <>
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="branchId" value={branchId} />
      <Field label="Name">
        <input name="name" defaultValue={product?.name ?? ""} required style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Category" style={{ flex: 1 }}>
          <input name="category" defaultValue={product?.category ?? ""} placeholder="Hair care" style={inputStyle} />
        </Field>
        <Field label="SKU / barcode" style={{ flex: 1 }}>
          <input name="sku" defaultValue={product?.sku ?? ""} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Retail price (₹, incl. GST)" style={{ flex: 1 }}>
          <input
            name="price"
            type="number"
            min={0}
            step="1"
            defaultValue={product ? product.price_paise / 100 : ""}
            style={inputStyle}
          />
        </Field>
        <Field label="Cost (₹, incl.)" hint="For margin & stock value" style={{ flex: 1 }}>
          <input
            name="cost"
            type="number"
            min={0}
            step="1"
            defaultValue={product ? product.cost_paise / 100 : ""}
            style={inputStyle}
          />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="GST %" style={{ flex: 1 }}>
          <input name="gstRate" type="number" min={0} max={28} step="0.01" defaultValue={product?.gst_rate ?? 18} style={inputStyle} />
        </Field>
        <Field label="HSN" style={{ flex: 1 }}>
          <input name="hsnSac" defaultValue={product?.hsn_sac ?? "3305"} style={inputStyle} />
        </Field>
        <Field label="Low-stock at" style={{ width: 110 }}>
          <input name="lowStock" type="number" min={0} step="1" defaultValue={product?.low_stock_level ?? 5} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" name="trackStock" value="true" defaultChecked={product ? product.track_stock : true} />
          Track stock
        </label>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" name="isRetail" value="true" defaultChecked={product ? product.is_retail : true} />
          Sell at POS
        </label>
      </div>
    </>
  );
}

function Field({
  label,
  hint,
  children,
  style,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
    </label>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 26, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "11px 13px",
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--bg)",
  color: "var(--fg)",
  fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 12px",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--fg)",
  fontWeight: 600,
  fontSize: 13,
  cursor: "pointer",
};
