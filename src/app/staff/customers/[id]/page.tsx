import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { effectiveStatus, type GiftCardState } from "@/lib/giftcards/engine";
import { sessionsLeft, effectiveStatus as packageStatus, type PackageState } from "@/lib/packages/engine";
import { effectiveStatus as membershipStatus, benefitLabel, type MembershipState } from "@/lib/memberships/engine";
import { setCustomerDob } from "./actions";

const STATUS_LABEL: Record<string, string> = {
  booked: "Booked", confirmed: "Confirmed", completed: "Completed",
  cancelled: "Cancelled", no_show: "No-show",
};

function fmtDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
    hour12: true, timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export default async function CustomerDetailPage({ params }: { params: { id: string } }) {
  const ctx = await getStaffContext();
  if (!ctx) redirect(`/login?next=/staff/customers/${params.id}`);
  if (ctx.memberships.length === 0) redirect("/staff");

  const supabase = createClient();
  const { data: customer } = await supabase
    .from("customers")
    .select("id, name, phone, organization_id, created_at, dob")
    .eq("id", params.id)
    .maybeSingle();
  if (!customer) notFound();

  const [{ data: acct }, { data: apptRaw }, { data: invData }, { data: cardData }, { data: pkgData }, { data: memData }] = await Promise.all([
    supabase
      .from("loyalty_accounts")
      .select("points_balance, lifetime_points, tier, current_streak")
      .eq("customer_id", customer.id)
      .maybeSingle(),
    supabase
      .from("appointments")
      .select("id, status, starts_at, services(name), stylists(name), branches(name)")
      .eq("customer_id", customer.id)
      .order("starts_at", { ascending: false })
      .limit(50),
    supabase
      .from("invoices")
      .select("id, number, total_paise, status, created_at, branches(name)")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("gift_cards")
      .select("code, balance_paise, status, expires_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("customer_packages")
      .select("id, name, sessions_total, sessions_used, status, expires_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("customer_memberships")
      .select("id, name, service_discount_pct, product_discount_pct, status, expires_at")
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false }),
  ]);

  const appts = (apptRaw ?? []) as unknown as {
    id: string; status: string; starts_at: string;
    services: { name: string } | null; stylists: { name: string } | null; branches: { name: string } | null;
  }[];
  const invoices = (invData ?? []) as unknown as {
    id: string; number: string; total_paise: number; status: string; created_at: string; branches: { name: string } | null;
  }[];
  const giftCards = (cardData ?? []) as (GiftCardState & { code: string })[];
  const packages = (pkgData ?? []) as (PackageState & { id: string; name: string })[];
  const memberships = (memData ?? []) as (MembershipState & { id: string; name: string })[];

  const completed = appts.filter((a) => a.status === "completed").length;
  const spend = invoices.filter((i) => i.status === "paid").reduce((s, i) => s + i.total_paise, 0);

  // Branches this customer has visited (shared profile across the chain).
  const branchesVisited = [
    ...new Set([...appts, ...invoices].map((r) => r.branches?.name).filter((n): n is string => !!n)),
  ];

  return (
    <main className="container">
      <Link href="/staff/customers" className="muted" style={{ textDecoration: "none" }}>← Customers</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>{customer.name ?? customer.phone}</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {customer.phone} · since {new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(customer.created_at))}
      </p>

      {/* Snapshot */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <Stat label="Visits" value={String(completed)} />
        <Stat label="Spent" value={formatINR(spend)} />
        <Stat label="Points" value={acct ? String(acct.points_balance) : "0"} />
      </div>
      {acct && (
        <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontWeight: 700, textTransform: "capitalize" }}>{acct.tier} tier</span>
          <span className="muted" style={{ fontSize: 13 }}>
            {acct.lifetime_points} lifetime pts{acct.current_streak > 0 ? ` · 🔥 ${acct.current_streak}-visit streak` : ""}
          </span>
        </div>
      )}

      {/* Date of birth — powers the birthday automation */}
      <form action={setCustomerDob} className="card" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="hidden" name="customerId" value={customer.id} />
        <span style={{ fontWeight: 600, fontSize: 13, whiteSpace: "nowrap" }}>🎂 Birthday</span>
        <input name="dob" type="date" defaultValue={customer.dob ?? ""} style={{ flex: 1, padding: "9px 11px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg)", color: "var(--fg)", fontSize: 15 }} />
        <button type="submit" style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer" }}>Save</button>
      </form>

      {branchesVisited.length > 1 && (
        <div className="card" style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          <span className="muted" style={{ fontSize: 13 }}>Visited across the chain:</span>
          {branchesVisited.map((name) => (
            <span key={name} style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 999, background: "var(--bg)", border: "1px solid var(--border)" }}>
              {name}
            </span>
          ))}
        </div>
      )}

      {/* Memberships */}
      {memberships.length > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Memberships</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {memberships.map((m) => (
              <div key={m.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>
                  <div style={{ fontWeight: 600 }}>{m.name}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{benefitLabel(m)}</div>
                </span>
                <span className="muted" style={{ fontSize: 12, textTransform: "capitalize" }}>{membershipStatus(m)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Gift cards */}
      {giftCards.length > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Gift cards</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {giftCards.map((c) => (
              <div key={c.code} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontFamily: "monospace", fontWeight: 700, letterSpacing: 0.5 }}>{c.code}</span>
                <span>
                  <strong>{formatINR(c.balance_paise)}</strong>
                  <span className="muted" style={{ fontSize: 12, textTransform: "capitalize" }}> · {effectiveStatus(c)}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Packages */}
      {packages.length > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Packages</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {packages.map((p) => (
              <div key={p.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 600 }}>{p.name}</span>
                <span>
                  <strong>{sessionsLeft(p)}</strong>
                  <span className="muted" style={{ fontSize: 12 }}> / {p.sessions_total} left · {packageStatus(p)}</span>
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Visit history */}
      <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Visit history</h2>
      {appts.length === 0 ? (
        <div className="card"><span className="muted">No appointments yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {appts.map((a) => (
            <div key={a.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>
                <div style={{ fontWeight: 600 }}>{a.services?.name ?? "Service"}</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {fmtDateTime(a.starts_at)}{a.stylists?.name ? ` · ${a.stylists.name}` : ""}
                  {branchesVisited.length > 1 && a.branches?.name ? ` · ${a.branches.name}` : ""}
                </div>
              </span>
              <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{STATUS_LABEL[a.status] ?? a.status}</span>
            </div>
          ))}
        </div>
      )}

      {/* Invoices */}
      {invoices.length > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>Invoices</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {invoices.map((i) => (
              <Link
                key={i.id}
                href={`/staff/invoice/${i.id}`}
                className="card"
                style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none", color: "var(--fg)" }}
              >
                <span>
                  <div style={{ fontWeight: 600 }}>{i.number}</div>
                  <div className="muted" style={{ fontSize: 13, textTransform: "capitalize" }}>
                    {i.status}{branchesVisited.length > 1 && i.branches?.name ? ` · ${i.branches.name}` : ""}
                  </div>
                </span>
                <span style={{ fontWeight: 700 }}>{formatINR(i.total_paise)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ margin: "12px 0 0", textAlign: "center", padding: "12px 8px" }}>
      <div style={{ fontWeight: 800, fontSize: 18 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}
