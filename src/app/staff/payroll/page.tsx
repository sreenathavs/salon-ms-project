import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR, financialYear } from "@/lib/billing/gst";
import { istDateTime } from "@/lib/booking/slots";
import { summariseEarnings, type EarningKind } from "@/lib/commissions/engine";

function istYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(d);
}
function monthLabel(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
}

type Entry = {
  stylist_id: string;
  kind: EarningKind;
  amount_paise: number;
  stylists: { name: string } | null;
};

export default async function PayrollPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/payroll");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Payroll</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const now = new Date();
  const monthYmd = istYmd(now).slice(0, 7) + "-01";
  const monthStart = istDateTime(monthYmd, 0).toISOString();

  const supabase = createClient();
  const { data } = await supabase
    .from("commission_entries")
    .select("stylist_id, kind, amount_paise, stylists(name)")
    .eq("branch_id", selectedId)
    .gte("created_at", monthStart);
  const entries = (data ?? []) as unknown as Entry[];

  // Group by stylist.
  const byStylist = new Map<string, { name: string; rows: Entry[] }>();
  for (const e of entries) {
    const cur = byStylist.get(e.stylist_id) ?? { name: e.stylists?.name ?? "—", rows: [] };
    cur.rows.push(e);
    byStylist.set(e.stylist_id, cur);
  }
  const rows = [...byStylist.values()]
    .map((s) => ({ name: s.name, sum: summariseEarnings(s.rows) }))
    .sort((a, b) => b.sum.totalPaise - a.sum.totalPaise);

  const grand = summariseEarnings(entries);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Payroll</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Commission &amp; tips · {monthLabel(now)} · FY {financialYear(now)}
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/payroll?branch=${br.id}`}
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

      <div className="card" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <Tot label="Service commission" value={formatINR(grand.servicePaise)} />
        <Tot label="Retail commission" value={formatINR(grand.productPaise)} />
        <Tot label="Tips" value={formatINR(grand.tipsPaise)} />
        <Tot label="Total payable" value={formatINR(grand.totalPaise)} strong />
      </div>

      {rows.length === 0 ? (
        <div className="card">
          <span className="muted">No commission or tips this month yet. Set rates in </span>
          <Link href="/staff/settings">Settings</Link>
          <span className="muted"> and attribute a stylist at checkout.</span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.map((r) => (
            <div key={r.name} className="card" style={{ margin: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700 }}>{r.name}</span>
                <span style={{ fontWeight: 800 }}>{formatINR(r.sum.totalPaise)}</span>
              </div>
              <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
                Service {formatINR(r.sum.servicePaise)} · Retail {formatINR(r.sum.productPaise)} · Tips {formatINR(r.sum.tipsPaise)}
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
        Commission is computed on the ex-GST, post-discount value of each line and booked
        at checkout. Tips are passed through in full. This is a working payroll summary.
      </p>
    </main>
  );
}

function Tot({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: strong ? 800 : 400 }}>
      <span className={strong ? undefined : "muted"}>{label}</span>
      <span>{value}</span>
    </div>
  );
}
