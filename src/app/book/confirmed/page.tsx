import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatSlotTime } from "@/lib/booking/slots";
import { waLink, bookingConfirmationText } from "@/lib/notify/whatsapp";

function formatDay(d: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export default async function ConfirmedPage({
  searchParams,
}: {
  searchParams: { id?: string };
}) {
  const id = searchParams.id;

  // Verify the booking belongs to the logged-in client before showing it.
  let detail: { name: string; start: Date; salonName: string } | null = null;
  if (id) {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const phone = user?.phone ? `+${user.phone.replace(/^\+/, "")}` : null;

    if (phone) {
      const admin = createAdminClient();
      const { data: appt } = await admin
        .from("appointments")
        .select("starts_at, services(name), branches(name), customers(phone)")
        .eq("id", id)
        .single();
      // @ts-expect-error nested select typing is loose without generated types
      if (appt && appt.customers?.phone === phone) {
        detail = {
          // @ts-expect-error nested select typing is loose without generated types
          name: appt.services?.name ?? "Your service",
          start: new Date(appt.starts_at),
          // @ts-expect-error nested select typing is loose without generated types
          salonName: appt.branches?.name ?? "the salon",
        };
      }
    }
  }

  const shareUrl = detail
    ? waLink(
        null,
        bookingConfirmationText({
          salonName: detail.salonName,
          serviceName: detail.name,
          start: detail.start,
        }),
      )
    : null;

  return (
    <main className="container" style={{ textAlign: "center" }}>
      <div style={{ fontSize: 56, marginTop: 24 }}>🎉</div>
      <h1 style={{ fontSize: 26 }}>You&apos;re booked!</h1>

      {detail ? (
        <div className="card" style={{ textAlign: "left" }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{detail.name}</div>
          <div className="muted" style={{ marginTop: 6 }}>
            {formatDay(detail.start)} at {formatSlotTime(detail.start)} (IST)
          </div>
        </div>
      ) : (
        <p className="muted">Your appointment is confirmed.</p>
      )}

      <p className="muted" style={{ fontSize: 13 }}>
        See you soon! 💜 Save your booking to WhatsApp so you don&apos;t forget.
      </p>

      {shareUrl && (
        <a href={shareUrl} target="_blank" rel="noopener noreferrer" className="btn" style={{ marginTop: 4 }}>
          Save to WhatsApp
        </a>
      )}

      <Link href="/" className="btn" style={{ marginTop: 12, background: "transparent", color: "var(--accent)", border: "1px solid var(--border)" }}>
        Done
      </Link>
    </main>
  );
}
