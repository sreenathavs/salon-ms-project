import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { upsertSupplier, toggleSupplier } from "./actions";

type Supplier = {
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  address: string | null;
  payment_terms_days: number;
  notes: string | null;
  is_active: boolean;
};

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/suppliers");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Suppliers</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const supabase = createClient();
  const { data } = await supabase
    .from("suppliers")
    .select("id, name, contact_name, phone, email, gstin, address, payment_terms_days, notes, is_active")
    .eq("branch_id", selectedId)
    .order("name");
  const suppliers = (data ?? []) as Supplier[];

  return (
    <main className="container">
      <Link href="/staff/purchase-orders" className="muted" style={{ textDecoration: "none" }}>← Purchase orders</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Suppliers</h1>
      <p className="muted" style={{ marginTop: 0 }}>Vendors you raise purchase orders on</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/suppliers?branch=${br.id}`}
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
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Add a supplier</summary>
        <form action={upsertSupplier} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <SupplierFields branchId={selectedId} />
          <button className="btn" type="submit">Add supplier</button>
        </form>
      </details>

      {suppliers.length === 0 ? (
        <div className="card"><span className="muted">No suppliers yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {suppliers.map((s) => (
            <details key={s.id} className="card" style={{ margin: 0 }}>
              <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontWeight: 700, opacity: s.is_active ? 1 : 0.5 }}>
                  {s.name} {!s.is_active && <span className="muted" style={{ fontWeight: 400 }}>(off)</span>}
                </span>
                <span className="muted" style={{ fontSize: 13 }}>
                  {s.payment_terms_days > 0 ? `Net ${s.payment_terms_days}d` : "On delivery"}
                </span>
              </summary>
              <div className="muted" style={{ fontSize: 13, margin: "10px 0", display: "grid", gap: 2 }}>
                {s.contact_name && <span>👤 {s.contact_name}</span>}
                {s.phone && <span>📞 {s.phone}</span>}
                {s.email && <span>✉️ {s.email}</span>}
                {s.gstin && <span>GSTIN {s.gstin}</span>}
                {s.address && <span>{s.address}</span>}
                {s.notes && <span>{s.notes}</span>}
              </div>
              <details style={{ marginBottom: 8 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Edit</summary>
                <form action={upsertSupplier} style={{ display: "grid", gap: 10, marginTop: 10 }}>
                  <SupplierFields branchId={selectedId} supplier={s} />
                  <button className="btn" type="submit">Save</button>
                </form>
              </details>
              <form action={toggleSupplier}>
                <input type="hidden" name="supplierId" value={s.id} />
                <input type="hidden" name="active" value={(!s.is_active).toString()} />
                <button type="submit" style={ghostBtn}>{s.is_active ? "Deactivate" : "Activate"}</button>
              </form>
            </details>
          ))}
        </div>
      )}
    </main>
  );
}

function SupplierFields({ branchId, supplier }: { branchId: string; supplier?: Supplier }) {
  return (
    <>
      <input type="hidden" name="branchId" value={branchId} />
      {supplier && <input type="hidden" name="supplierId" value={supplier.id} />}
      <Field label="Supplier name">
        <input name="name" defaultValue={supplier?.name ?? ""} placeholder="Wella Professionals" required style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Contact person" style={{ flex: 1 }}>
          <input name="contactName" defaultValue={supplier?.contact_name ?? ""} placeholder="Sales rep" style={inputStyle} />
        </Field>
        <Field label="Phone" style={{ flex: 1 }}>
          <input name="phone" defaultValue={supplier?.phone ?? ""} placeholder="+91…" style={inputStyle} />
        </Field>
      </div>
      <Field label="Email">
        <input name="email" type="email" defaultValue={supplier?.email ?? ""} placeholder="orders@vendor.in" style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="GSTIN" hint="For input-tax credit" style={{ flex: 2 }}>
          <input name="gstin" defaultValue={supplier?.gstin ?? ""} placeholder="36ABCDE1234F1Z5"
            style={{ ...inputStyle, textTransform: "uppercase" }} />
        </Field>
        <Field label="Terms (days)" hint="0 = on delivery" style={{ flex: 1 }}>
          <input name="paymentTermsDays" type="number" min={0} step="1" defaultValue={supplier?.payment_terms_days || ""} style={inputStyle} />
        </Field>
      </div>
      <Field label="Address">
        <input name="address" defaultValue={supplier?.address ?? ""} style={inputStyle} />
      </Field>
      <Field label="Notes">
        <input name="notes" defaultValue={supplier?.notes ?? ""} style={inputStyle} />
      </Field>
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
