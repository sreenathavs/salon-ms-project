import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatSlotTime } from "@/lib/booking/slots";
import { formatINR } from "@/lib/billing/gst";
import { waLink, bookingConfirmationText } from "@/lib/notify/whatsapp";
import { setAppointmentStatus, createAppointment } from "./actions";

/** Today's date (YYYY-MM-DD) in IST. */
function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}
function shiftDate(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T12:00:00+05:30`);
  d.setDate(d.getDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}
function prettyDate(dateISO: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${dateISO}T12:00:00+05:30`));
}

type Appt = {
  id: string;
  starts_at: string;
  status: string;
  services: { name: string; price_paise: number } | null;
  customers: { name: string | null; phone: string } | null;
  stylists: { name: string } | null;
};

const STATUS_COLORS: Record<string, string> = {
  booked: "var(--muted)",
  confirmed: "var(--accent)",
  completed: "#16a34a",
  cancelled: "#dc2626",
  no_show: "#dc2626",
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: { date?: string; branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/calendar");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Calendar</h1>
        <div className="card">Your account isn&apos;t linked to a branch yet.</div>
      </main>
    );
  }

  const branchId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const branch = ctx.branches.find((b) => b.id === branchId)!;
  const date = searchParams.date && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.date)
    ? searchParams.date
    : istToday();

  const dayStart = `${date}T00:00:00+05:30`;
  const dayEnd = `${shiftDate(date, 1)}T00:00:00+05:30`;

  const supabase = createClient();
  const [{ data: apptsRaw }, { data: services }] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, starts_at, status, services(name, price_paise), customers(name, phone), stylists(name)")
      .eq("branch_id", branchId)
      .gte("starts_at", dayStart)
      .lt("starts_at", dayEnd)
      .order("starts_at"),
    supabase
      .from("services")
      .select("id, name, duration_min")
      .eq("branch_id", branchId)
      .eq("is_active", true)
      .order("name"),
  ]);
  const appts = (apptsRaw ?? []) as unknown as Appt[];

  const qs = (extra: Record<string, string>) =>
    "?" + new URLSearchParams({ branch: branchId, date, ...extra }).toString();

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
        <Link href={`/staff/calendar${qs({ date: shiftDate(date, -1) })}`} aria-label="Previous day" style={navArrow}>‹</Link>
        <div style={{ textAlign: "center" }}>
          <h1 style={{ fontSize: 20, margin: 0 }}>{prettyDate(date)}</h1>
          {date !== istToday() && (
            <Link href={`/staff/calendar${qs({ date: istToday() })}`} className="muted" style={{ fontSize: 12 }}>
              Jump to today
            </Link>
          )}
        </div>
        <Link href={`/staff/calendar${qs({ date: shiftDate(date, 1) })}`} aria-label="Next day" style={navArrow}>›</Link>
      </div>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {ctx.branches.map((b) => (
            <Link
              key={b.id}
              href={`/staff/calendar?branch=${b.id}&date=${date}`}
              className="card"
              style={{
                margin: 0, padding: "6px 12px", textDecoration: "none", color: "var(--fg)", fontSize: 14,
                fontWeight: b.id === branchId ? 700 : 400,
                border: b.id === branchId ? "1px solid var(--accent)" : "1px solid var(--border)",
              }}
            >
              {b.name}
            </Link>
          ))}
        </div>
      )}

      {searchParams.error && (
        <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>
      )}

      <p className="muted" style={{ marginTop: 14, marginBottom: 6 }}>
        {appts.length} appointment{appts.length === 1 ? "" : "s"}
      </p>

      {appts.length === 0 ? (
        <div className="card"><span className="muted">Nothing booked. Add one below. 📅</span></div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {appts.map((a) => {
            const open = a.status !== "completed" && a.status !== "cancelled";
            const waText = bookingConfirmationText({
              salonName: branch.name,
              serviceName: a.services?.name ?? "Your service",
              start: new Date(a.starts_at),
              customerName: a.customers?.name,
            });
            return (
              <div key={a.id} className="card" style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <strong>{formatSlotTime(new Date(a.starts_at))}</strong>
                  <span style={{ fontSize: 12, fontWeight: 700, textTransform: "capitalize", color: STATUS_COLORS[a.status] ?? "var(--muted)" }}>
                    {a.status.replace("_", " ")}
                  </span>
                </div>
                <div>
                  <div style={{ fontWeight: 600 }}>{a.services?.name ?? "Service"}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {a.customers?.name ?? a.customers?.phone ?? "Walk-in"}
                    {a.stylists?.name && <> · with {a.stylists.name}</>}
                    {a.services && <> · {formatINR(a.services.price_paise)}</>}
                  </div>
                </div>
                {open && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {a.status === "booked" && <StatusBtn id={a.id} status="confirmed" label="Confirm" />}
                    <Link href={`/staff/checkout/${a.id}`} style={primaryBtn}>Check out</Link>
                    <a href={waLink(a.customers?.phone ?? null, waText)} target="_blank" rel="noopener noreferrer" style={ghostBtn}>
                      WhatsApp
                    </a>
                    <StatusBtn id={a.id} status="no_show" label="No-show" />
                    <StatusBtn id={a.id} status="cancelled" label="Cancel" />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Front-desk booking */}
      <h2 style={{ fontSize: 16, marginTop: 26, marginBottom: 8 }}>Book a client</h2>
      {services && services.length > 0 ? (
        <form action={createAppointment} className="card" style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="branchId" value={branchId} />
          <input type="hidden" name="date" value={date} />
          <select name="serviceId" required style={inputStyle} defaultValue="">
            <option value="" disabled>Choose a service…</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>{s.name} · {s.duration_min}m</option>
            ))}
          </select>
          <div style={{ display: "flex", gap: 8 }}>
            <input name="time" type="time" required aria-label="Time" style={{ ...inputStyle, flex: 1 }} />
            <input name="phone" inputMode="numeric" required placeholder="Mobile" style={{ ...inputStyle, flex: 1 }} />
          </div>
          <input name="name" placeholder="Name (optional)" style={inputStyle} />
          <button className="btn" type="submit">Add appointment</button>
        </form>
      ) : (
        <div className="card">
          <span className="muted">No active services. Add some in </span>
          <Link href="/staff/settings">Settings</Link>.
        </div>
      )}
    </main>
  );
}

function StatusBtn({ id, status, label }: { id: string; status: string; label: string }) {
  return (
    <form action={setAppointmentStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button type="submit" style={ghostBtn}>{label}</button>
    </form>
  );
}

const navArrow: React.CSSProperties = {
  fontSize: 28, lineHeight: 1, textDecoration: "none", color: "var(--fg)", padding: "0 12px", fontWeight: 700,
};
const inputStyle: React.CSSProperties = {
  padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", padding: "8px 12px", borderRadius: 10,
  border: "1px solid var(--border)", background: "transparent", color: "var(--fg)",
  fontWeight: 600, fontSize: 13, cursor: "pointer", textDecoration: "none",
};
const primaryBtn: React.CSSProperties = {
  ...ghostBtn, border: "none", background: "var(--accent)", color: "#fff",
};
