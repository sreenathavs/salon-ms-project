import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { createKey, revokeKey, deleteKey, dismissReveal } from "./actions";

const REVEAL_COOKIE = "slm_new_api_key";

type KeyRow = {
  id: string;
  label: string;
  key_prefix: string;
  scopes: string[];
  is_active: boolean;
  branch_id: string | null;
  last_used_at: string | null;
  created_at: string;
};

function fmtWhen(iso: string | null): string {
  if (!iso) return "never";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export default async function ApiKeysPage({
  searchParams,
}: {
  searchParams: { error?: string; created?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/api");
  if (!ctx.isAdmin) redirect("/staff");

  const supabase = createClient();
  const { data } = await supabase
    .from("api_keys")
    .select("id, label, key_prefix, scopes, is_active, branch_id, last_used_at, created_at")
    .order("created_at", { ascending: false });
  const keys = (data ?? []) as KeyRow[];

  const branchName = (id: string | null) =>
    id ? ctx.branches.find((b) => b.id === id)?.name ?? "—" : "All branches";

  const revealed = cookies().get(REVEAL_COOKIE)?.value ?? null;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>API keys</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Let your website or a marketplace partner read your menu &amp; availability and push bookings
        through the SalonMS API.
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {/* One-time reveal of a freshly minted key */}
      {revealed && (
        <div className="card" style={{ background: "#f0fdf4", borderColor: "#bbf7d0" }}>
          <strong style={{ fontSize: 14 }}>✅ Key created — copy it now</strong>
          <p className="muted" style={{ fontSize: 13, margin: "6px 0" }}>
            This is the only time we&apos;ll show the full key. Store it somewhere safe; we keep only a hash.
          </p>
          <input
            readOnly
            value={revealed}
            style={{ width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--fg)", fontFamily: "monospace", fontSize: 14 }}
          />
          <form action={dismissReveal} style={{ marginTop: 10 }}>
            <button className="btn" type="submit">Done — I&apos;ve copied it</button>
          </form>
        </div>
      )}

      {/* Existing keys */}
      <h2 style={sectionStyle}>Your keys</h2>
      {keys.length === 0 ? (
        <div className="card"><span className="muted">No API keys yet — create one below.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {keys.map((k) => (
            <div key={k.id} className="card" style={{ margin: 0, opacity: k.is_active ? 1 : 0.55 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {k.label}{" "}
                    {!k.is_active && <span style={{ color: "#dc2626", fontSize: 12, fontWeight: 700 }}>· revoked</span>}
                  </div>
                  <div className="muted" style={{ fontSize: 13, fontFamily: "monospace" }}>{k.key_prefix}…</div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {k.scopes.join(" + ")} · {branchName(k.branch_id)} · last used {fmtWhen(k.last_used_at)}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  {k.is_active && (
                    <form action={revokeKey}>
                      <input type="hidden" name="keyId" value={k.id} />
                      <button type="submit" style={ghostBtn}>Revoke</button>
                    </form>
                  )}
                  <form action={deleteKey}>
                    <input type="hidden" name="keyId" value={k.id} />
                    <button type="submit" style={{ ...ghostBtn, color: "#dc2626" }}>Delete</button>
                  </form>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create a key */}
      <h2 style={sectionStyle}>Create a key</h2>
      <form action={createKey} className="card" style={{ margin: 0, display: "grid", gap: 12 }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Name</span>
          <input name="label" placeholder="Marketplace partner" required style={inputStyle} />
        </label>

        {ctx.branches.length > 1 && (
          <label style={{ display: "grid", gap: 4 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Branch scope</span>
            <select name="branchId" defaultValue="" style={inputStyle}>
              <option value="">All branches</option>
              {ctx.branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
        )}

        <fieldset style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, margin: 0, display: "grid", gap: 8 }}>
          <legend style={{ fontWeight: 600, fontSize: 14, padding: "0 6px" }}>Scopes</legend>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" name="scope" value="read" defaultChecked /> Read — services &amp; availability
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" name="scope" value="write" /> Write — create bookings
          </label>
        </fieldset>

        <button className="btn" type="submit">Create key</button>
      </form>

      {/* Docs */}
      <h2 style={sectionStyle}>Endpoints</h2>
      <div className="card" style={{ margin: 0 }}>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
          Authenticate with <code>Authorization: Bearer &lt;key&gt;</code>. Rate limit: 120 requests/min per key.
        </p>
        <pre style={pre}>
{`GET  /api/v1/services
GET  /api/v1/availability?service=<id>&date=YYYY-MM-DD
POST /api/v1/bookings
     { "service": "<id>", "start": "<ISO>",
       "customer": { "phone": "+9198…", "name": "…" } }`}
        </pre>
      </div>

      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
        Bookings created via the API confirm immediately and send the usual WhatsApp confirmation;
        any required deposit is returned for the partner to collect.
      </p>
    </main>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "7px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
const pre: React.CSSProperties = {
  margin: 0, padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 12.5, whiteSpace: "pre-wrap", overflowX: "auto",
};
