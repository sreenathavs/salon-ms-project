import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";

type CustomerRow = { id: string; name: string | null; phone: string; created_at: string };

type Stat = { visits: number; lastVisit: string | null; spendPaise: number };

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/customers");
  if (ctx.memberships.length === 0) redirect("/staff");

  const supabase = createClient();
  // RLS scopes every read to the staff member's org/branch automatically.
  const [{ data: custData }, { data: apptData }, { data: invData }] = await Promise.all([
    supabase.from("customers").select("id, name, phone, created_at"),
    supabase.from("appointments").select("customer_id, status, starts_at"),
    supabase.from("invoices").select("customer_id, total_paise, status"),
  ]);

  const customers = (custData ?? []) as CustomerRow[];

  // Aggregate visits + spend per customer in-app (MVP volumes).
  const stats = new Map<string, Stat>();
  const get = (id: string): Stat => {
    let s = stats.get(id);
    if (!s) { s = { visits: 0, lastVisit: null, spendPaise: 0 }; stats.set(id, s); }
    return s;
  };
  for (const a of (apptData ?? []) as { customer_id: string; status: string; starts_at: string }[]) {
    if (a.status === "completed") {
      const s = get(a.customer_id);
      s.visits += 1;
      if (!s.lastVisit || a.starts_at > s.lastVisit) s.lastVisit = a.starts_at;
    }
  }
  for (const i of (invData ?? []) as { customer_id: string | null; total_paise: number; status: string }[]) {
    if (i.customer_id && i.status === "paid") get(i.customer_id).spendPaise += i.total_paise;
  }

  // Search filter (name / phone).
  const q = (searchParams.q ?? "").trim().toLowerCase();
  const filtered = q
    ? customers.filter((c) => (c.name ?? "").toLowerCase().includes(q) || c.phone.includes(q))
    : customers;

  // Most recent visitors first, then newest customers.
  filtered.sort((a, b) => {
    const la = stats.get(a.id)?.lastVisit ?? a.created_at;
    const lb = stats.get(b.id)?.lastVisit ?? b.created_at;
    return lb.localeCompare(la);
  });

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12 }}>Customers</h1>
      <p className="muted" style={{ marginTop: 0 }}>{customers.length} total</p>

      <form style={{ marginBottom: 12 }}>
        <input
          name="q"
          defaultValue={searchParams.q ?? ""}
          placeholder="Search name or mobile…"
          style={{
            width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
            background: "var(--bg)", color: "var(--fg)", fontSize: 16,
          }}
        />
      </form>

      {filtered.length === 0 ? (
        <div className="card"><span className="muted">No customers{q ? " match that search" : " yet"}.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {filtered.map((c) => {
            const s = stats.get(c.id);
            return (
              <Link
                key={c.id}
                href={`/staff/customers/${c.id}`}
                className="card"
                style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none", color: "var(--fg)" }}
              >
                <span>
                  <div style={{ fontWeight: 700 }}>{c.name ?? c.phone}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {c.name ? c.phone + " · " : ""}{s?.visits ?? 0} visit{(s?.visits ?? 0) === 1 ? "" : "s"} · last {fmtDate(s?.lastVisit ?? null)}
                  </div>
                </span>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{formatINR(s?.spendPaise ?? 0)}</span>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}
