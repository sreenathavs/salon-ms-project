import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { sessionsLeft, effectiveStatus, type PackageState } from "@/lib/packages/engine";
import { upsertTemplate, toggleTemplate, sellPackage } from "./actions";

type Template = {
  id: string;
  name: string;
  service_id: string;
  sessions: number;
  price_paise: number;
  validity_days: number;
  is_active: boolean;
  services: { name: string } | null;
};

type Sold = PackageState & {
  id: string;
  name: string;
  purchased_paise: number;
  created_at: string;
  customers: { name: string | null; phone: string } | null;
};

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  active: { bg: "#dcfce7", fg: "#166534", label: "Active" },
  used: { bg: "#e5e7eb", fg: "#374151", label: "Used up" },
  expired: { bg: "#fee2e2", fg: "#991b1b", label: "Expired" },
  void: { bg: "#e5e7eb", fg: "#374151", label: "Void" },
};

export default async function PackagesPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/packages");
  if (ctx.memberships.length === 0) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Packages</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const orgId = ctx.branches.find((b) => b.id === selectedId)!.organization_id;

  const supabase = createClient();
  const [{ data: tplData }, { data: svcData }, { data: soldData }] = await Promise.all([
    supabase
      .from("package_templates")
      .select("id, name, service_id, sessions, price_paise, validity_days, is_active, services(name)")
      .eq("branch_id", selectedId)
      .order("name"),
    supabase
      .from("services")
      .select("id, name")
      .eq("branch_id", selectedId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("customer_packages")
      .select("id, name, sessions_total, sessions_used, status, expires_at, purchased_paise, created_at, customers(name, phone)")
      .eq("branch_id", selectedId)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  const templates = (tplData ?? []) as unknown as Template[];
  const services = (svcData ?? []) as { id: string; name: string }[];
  const sold = (soldData ?? []) as unknown as Sold[];
  const activeTemplates = templates.filter((t) => t.is_active);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Packages</h1>
      <p className="muted" style={{ marginTop: 0 }}>Prepaid session bundles · redeemed at checkout</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/packages?branch=${br.id}`}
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

      {/* Sell a package */}
      {activeTemplates.length === 0 ? (
        <div className="card"><span className="muted">No packages to sell yet — create one below.</span></div>
      ) : (
        <details className="card" open>
          <summary style={{ cursor: "pointer", fontWeight: 700 }}>Sell a package</summary>
          <form action={sellPackage} style={{ display: "grid", gap: 10, marginTop: 12 }}>
            <input type="hidden" name="branchId" value={selectedId} />
            <Field label="Package">
              <select name="templateId" style={inputStyle} required>
                {activeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.sessions}× {t.services?.name ?? "service"} · {formatINR(t.price_paise)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Customer mobile">
              <input name="phone" inputMode="numeric" placeholder="98765 43210" style={inputStyle} required />
            </Field>
            <fieldset style={{ border: "none", padding: 0, margin: 0, display: "grid", gap: 8 }}>
              <legend style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>Payment method</legend>
              <Method value="upi" label="UPI" defaultChecked />
              <Method value="cash" label="Cash" />
              <Method value="card" label="Card" />
            </fieldset>
            <button className="btn" type="submit">Sell &amp; issue GST invoice</button>
          </form>
        </details>
      )}

      {/* Templates (admin) */}
      {ctx.isAdmin && (
        <>
          <h2 style={sectionStyle}>Package catalogue</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {templates.map((t) => (
              <details key={t.id} className="card" style={{ margin: 0 }}>
                <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: 600, opacity: t.is_active ? 1 : 0.5 }}>
                    {t.name} {!t.is_active && <span className="muted">(off)</span>}
                  </span>
                  <span className="muted">{t.sessions}× · {formatINR(t.price_paise)}</span>
                </summary>
                <form action={upsertTemplate} style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  <input type="hidden" name="templateId" value={t.id} />
                  <TemplateFields branchId={selectedId} services={services} template={t} />
                  <button className="btn" type="submit">Save</button>
                </form>
                <form action={toggleTemplate} style={{ marginTop: 8 }}>
                  <input type="hidden" name="templateId" value={t.id} />
                  <input type="hidden" name="active" value={(!t.is_active).toString()} />
                  <button type="submit" style={ghostBtn}>{t.is_active ? "Deactivate" : "Activate"}</button>
                </form>
              </details>
            ))}
          </div>

          <details className="card" style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ New package</summary>
            <form action={upsertTemplate} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <TemplateFields branchId={selectedId} services={services} />
              <button className="btn" type="submit">Create package</button>
            </form>
          </details>
        </>
      )}

      {/* Sold packages */}
      <h2 style={sectionStyle}>Sold packages</h2>
      {sold.length === 0 ? (
        <div className="card"><span className="muted">None sold yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {sold.map((s) => {
            const st = effectiveStatus(s);
            const badge = STATUS_STYLE[st] ?? STATUS_STYLE.active;
            return (
              <div key={s.id} className="card" style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 600 }}>{s.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
                    {badge.label}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                  {s.customers?.name ?? s.customers?.phone ?? "—"} · {sessionsLeft(s)} of {s.sessions_total} left
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

function TemplateFields({ branchId, services, template }: { branchId: string; services: { id: string; name: string }[]; template?: Template }) {
  return (
    <>
      <input type="hidden" name="branchId" value={branchId} />
      <Field label="Name">
        <input name="name" defaultValue={template?.name ?? ""} placeholder="Glow Facial ×5" required style={inputStyle} />
      </Field>
      <Field label="Service">
        <select name="serviceId" defaultValue={template?.service_id ?? ""} style={inputStyle} required>
          <option value="" disabled>Choose a service…</option>
          {services.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Sessions" style={{ flex: 1 }}>
          <input name="sessions" type="number" min={1} step="1" defaultValue={template?.sessions ?? 5} style={inputStyle} />
        </Field>
        <Field label="Price (₹, incl. GST)" style={{ flex: 1 }}>
          <input name="price" type="number" min={0} step="1" defaultValue={template ? template.price_paise / 100 : ""} style={inputStyle} />
        </Field>
        <Field label="Valid (days)" hint="0 = none" style={{ width: 100 }}>
          <input name="validityDays" type="number" min={0} step="1" defaultValue={template?.validity_days ?? 180} style={inputStyle} />
        </Field>
      </div>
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

function Method({ value, label, defaultChecked }: { value: string; label: string; defaultChecked?: boolean }) {
  return (
    <label style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: "1px solid var(--border)", borderRadius: 12 }}>
      <input type="radio" name="paymentMethod" value={value} defaultChecked={defaultChecked} />
      <span style={{ fontWeight: 600 }}>{label}</span>
    </label>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
