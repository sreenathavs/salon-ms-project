import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { generateDaySlots, formatSlotTime, type TimeRange } from "@/lib/booking/slots";

function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

// Next 7 days as YYYY-MM-DD (IST), with a short label.
function upcomingDays(count = 7) {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
  const label = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  });
  const days: { iso: string; label: string }[] = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(Date.now() + i * 86_400_000);
    days.push({ iso: fmt.format(d), label: i === 0 ? "Today" : label.format(d) });
  }
  return days;
}

export default async function SlotPicker({
  params,
  searchParams,
}: {
  params: { serviceId: string };
  searchParams: { date?: string; error?: string; stylist?: string };
}) {
  const days = upcomingDays();
  const selectedDate = searchParams.date ?? days[0].iso;
  const stylistId = searchParams.stylist || null;
  const stylistParam = stylistId ? `&stylist=${stylistId}` : "";

  let service:
    | { id: string; name: string; price_paise: number; duration_min: number; branch_id: string }
    | null = null;
  let booked: TimeRange[] = [];

  try {
    // Public availability read — service-role on the server (see /book).
    const supabase = createAdminClient();
    const { data: svc } = await supabase
      .from("services")
      .select("id, name, price_paise, duration_min, branch_id")
      .eq("id", params.serviceId)
      .single();
    service = svc;

    if (svc) {
      const dayStart = `${selectedDate}T00:00:00+05:30`;
      const dayEnd = `${selectedDate}T23:59:59+05:30`;
      // When a specific stylist is chosen, show that stylist's availability;
      // otherwise show the branch's (chair-agnostic) booked slots.
      let apptQuery = supabase
        .from("appointments")
        .select("starts_at, ends_at")
        .eq("branch_id", svc.branch_id)
        .gte("starts_at", dayStart)
        .lte("starts_at", dayEnd)
        .neq("status", "cancelled");
      if (stylistId) apptQuery = apptQuery.eq("stylist_id", stylistId);
      const { data: appts } = await apptQuery;
      booked = (appts ?? []).map((a) => ({
        start: new Date(a.starts_at),
        end: new Date(a.ends_at),
      }));
    }
  } catch {
    service = null;
  }

  // Without a configured backend, demo with a default 45-min service.
  const durationMin = service?.duration_min ?? 45;
  const slots = generateDaySlots(selectedDate, durationMin, booked);

  return (
    <main className="container">
      <Link href="/book" className="muted" style={{ textDecoration: "none" }}>
        ← Services
      </Link>

      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 4 }}>
        {service ? service.name : "Pick a time"}
      </h1>
      {service && (
        <p className="muted" style={{ marginTop: 0 }}>
          {service.duration_min} min · {formatINR(service.price_paise)} (incl. GST)
        </p>
      )}

      {searchParams.error && (
        <div
          role="alert"
          className="card"
          style={{ background: "#fef2f2", color: "#b91c1c" }}
        >
          {searchParams.error}
        </div>
      )}

      {/* Date selector — horizontal, thumb-scrollable */}
      <div style={{ display: "flex", gap: 8, overflowX: "auto", padding: "8px 0" }}>
        {days.map((d) => {
          const active = d.iso === selectedDate;
          return (
            <Link
              key={d.iso}
              href={`/book/${params.serviceId}?date=${d.iso}${stylistParam}`}
              style={{
                flex: "0 0 auto",
                padding: "10px 14px",
                borderRadius: 12,
                textDecoration: "none",
                fontWeight: 600,
                background: active ? "var(--accent)" : "var(--card)",
                color: active ? "#fff" : "var(--fg)",
              }}
            >
              {d.label}
            </Link>
          );
        })}
      </div>

      {/* Slots */}
      <h2 style={{ fontSize: 15 }} className="muted">
        Available times
      </h2>
      {slots.length > 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
          {slots.map((s) => {
            const iso = s.toISOString();
            return (
              <Link
                key={iso}
                href={`/book/${params.serviceId}/confirm?start=${encodeURIComponent(iso)}${stylistParam}`}
                style={{
                  padding: "12px 0",
                  textAlign: "center",
                  borderRadius: 12,
                  background: "var(--card)",
                  color: "var(--fg)",
                  textDecoration: "none",
                  fontWeight: 600,
                }}
              >
                {formatSlotTime(s)}
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="card">
          <span className="muted">No slots left for this day. Try another date.</span>
        </div>
      )}

      {/* Walk-in safety net — join the queue if nothing fits. */}
      <Link
        href={`/book/${params.serviceId}/waitlist`}
        className="muted"
        style={{ display: "block", textAlign: "center", marginTop: 16, fontWeight: 600 }}
      >
        Can&apos;t find a time? Join the waitlist →
      </Link>
    </main>
  );
}
