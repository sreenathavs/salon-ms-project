import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { upsertMasterService, toggleMasterService, pushCatalog } from "./actions";

type MasterRow = {
  id: string;
  name: string;
  category: string | null;
  price_paise: number;
  gst_rate: number;
  hsn_sac: string | null;
  duration_min: number;
  price_locked: boolean;
  is_active: boolean;
};

function parsePushed(raw?: string): { created: number; updated: number; branches: number } | null {
  if (!raw) return null;
  const [c, u, b] = raw.split(".").map((n) => parseInt(n, 10));
  if ([c, u, b].some((n) => !Number.isFinite(n))) return null;
  return { created: c, updated: u, branches: b };
}

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: { error?: string; pushed?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/catalog");
  if (!ctx.isAdmin) redirect("/staff");

  // HQ = an org-wide admin (owner/manager, branch_id null). Only HQ owns a master catalog.
  const hqOrgIds = new Set(
    ctx.memberships
      .filter((m) => m.branch_id === null && (m.role === "owner" || m.role === "manager"))
      .map((m) => m.organization_id),
  );
  const hqOrgId = [...hqOrgIds][0] ?? null;

  if (!hqOrgId) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Master catalog</h1>
        <div className="card" style={{ background: "#fffbeb", borderColor: "#fde68a" }}>
          <span className="muted" style={{ fontSize: 13 }}>
            The brand-wide service catalog is managed by HQ (an org-wide owner/manager). Manage this
            branch&apos;s own services on the <Link href="/staff/settings">Settings</Link> page.
          </span>
        </div>
      </main>
    );
  }

  const supabase = createClient();
  const { data: msData } = await supabase
    .from("master_services")
    .select("id, name, category, price_paise, gst_rate, hsn_sac, duration_min, price_locked, is_active")
    .eq("organization_id", hqOrgId)
    .order("name");
  const masters = (msData ?? []) as MasterRow[];
  const active = masters.filter((m) => m.is_active);

  const branches = ctx.branches.filter((b) => b.organization_id === hqOrgId);
  const pushed = parsePushed(searchParams.pushed);

  return (
    <main className="container">
      <Link href="/staff/chain" className="muted" style={{ textDecoration: "none" }}>← Chain overview</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Master catalog</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {active.length} live service{active.length === 1 ? "" : "s"} · {branches.length} branch{branches.length === 1 ? "" : "es"} to keep in sync
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}
      {pushed && (
        <div className="card" style={{ background: "#dcfce7", borderColor: "#86efac" }}>
          <strong style={{ fontSize: 14 }}>Pushed to {pushed.branches} branch{pushed.branches === 1 ? "" : "es"}.</strong>
          <div className="muted" style={{ fontSize: 13 }}>
            {pushed.created} created · {pushed.updated} updated. Locked prices were enforced; local
            price overrides were preserved.
          </div>
        </div>
      )}

      {/* Push */}
      <h2 style={sectionStyle}>Push to branches</h2>
      {active.length === 0 ? (
        <div className="card"><span className="muted">Add a master service below, then push it out.</span></div>
      ) : (
        <form action={pushCatalog} className="card" style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="orgId" value={hqOrgId} />
          <span className="muted" style={{ fontSize: 13 }}>
            Leave all unticked to push to every branch. Brand details always sync; prices follow the
            lock below.
          </span>
          <div style={{ display: "grid", gap: 6 }}>
            {branches.map((b) => (
              <label key={b.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                <input type="checkbox" name="branch" value={b.id} />
                {b.name}
              </label>
            ))}
          </div>
          <button className="btn" type="submit">Push catalog to branches</button>
        </form>
      )}

      {/* Master services */}
      <h2 style={sectionStyle}>Services</h2>
      {masters.length === 0 && <p className="muted">No master services yet — add your first below.</p>}
      <div style={{ display: "grid", gap: 8 }}>
        {masters.map((m) => (
          <details key={m.id} className="card" style={{ margin: 0 }}>
            <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontWeight: 600, opacity: m.is_active ? 1 : 0.5 }}>
                {m.name} {!m.is_active && <span className="muted">(archived)</span>}
              </span>
              <span className="muted">
                {formatINR(m.price_paise)} · {m.duration_min}m
                {m.price_locked && <span title="Price locked"> · 🔒</span>}
              </span>
            </summary>
            <form action={upsertMasterService} style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <input type="hidden" name="masterId" value={m.id} />
              <MasterFields master={m} orgId={hqOrgId} />
              <button className="btn" type="submit">Save</button>
            </form>
            <form action={toggleMasterService} style={{ marginTop: 8 }}>
              <input type="hidden" name="masterId" value={m.id} />
              <input type="hidden" name="orgId" value={hqOrgId} />
              <input type="hidden" name="active" value={(!m.is_active).toString()} />
              <button type="submit" style={ghostBtn}>{m.is_active ? "Archive" : "Restore"}</button>
            </form>
          </details>
        ))}
      </div>

      <details className="card" style={{ marginTop: 8 }}>
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Add a master service</summary>
        <form action={upsertMasterService} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <MasterFields orgId={hqOrgId} />
          <button className="btn" type="submit">Add to catalog</button>
        </form>
      </details>

      <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
        A push updates each branch&apos;s matching service in place — existing bookings and invoices are
        untouched. Branches can still localise an unlocked price; lock it here to enforce one price brand-wide.
      </p>
    </main>
  );
}

function MasterFields({ master, orgId }: { master?: MasterRow; orgId: string }) {
  return (
    <>
      <input type="hidden" name="orgId" value={orgId} />
      <Field label="Name">
        <input name="name" defaultValue={master?.name ?? ""} required style={inputStyle} />
      </Field>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="Category" style={{ flex: 1 }}>
          <input name="category" defaultValue={master?.category ?? ""} placeholder="Hair" style={inputStyle} />
        </Field>
        <Field label="Price (₹, incl. GST)" style={{ flex: 1 }}>
          <input name="price" type="number" min={0} step="1" defaultValue={master ? master.price_paise / 100 : ""} style={inputStyle} />
        </Field>
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <Field label="GST %" style={{ flex: 1 }}>
          <input name="gstRate" type="number" min={0} max={28} step="0.01" defaultValue={master?.gst_rate ?? 18} style={inputStyle} />
        </Field>
        <Field label="SAC" style={{ flex: 1 }}>
          <input name="hsnSac" defaultValue={master?.hsn_sac ?? "999721"} style={inputStyle} />
        </Field>
        <Field label="Mins" style={{ width: 80 }}>
          <input name="durationMin" type="number" min={5} step="5" defaultValue={master?.duration_min ?? 30} style={inputStyle} />
        </Field>
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
        <input type="checkbox" name="priceLocked" value="true" defaultChecked={master?.price_locked ?? false} />
        Lock price brand-wide (branches can&apos;t change it)
      </label>
    </>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
    </label>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 26, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
