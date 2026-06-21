import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatSlotTime } from "@/lib/booking/slots";
import { createBooking } from "./actions";

function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

function formatDay(d: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export default async function ConfirmPage({
  params,
  searchParams,
}: {
  params: { serviceId: string };
  searchParams: { start?: string; stylist?: string };
}) {
  const startIso = searchParams.start ?? "";
  const stylistId = searchParams.stylist || null;
  const stylistParam = stylistId ? `&stylist=${stylistId}` : "";
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) redirect(`/book/${params.serviceId}`);

  // Require login before confirming.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/login?next=/book/${params.serviceId}/confirm?start=${encodeURIComponent(startIso)}${encodeURIComponent(stylistParam)}`
    );
  }

  let service:
    | { id: string; name: string; price_paise: number; duration_min: number }
    | null = null;
  try {
    const { data } = await supabase
      .from("services")
      .select("id, name, price_paise, duration_min")
      .eq("id", params.serviceId)
      .single();
    service = data;
  } catch {
    service = null;
  }

  return (
    <main className="container">
      <Link
        href={`/book/${params.serviceId}?date=${new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Kolkata",
        }).format(start)}${stylistParam}`}
        className="muted"
        style={{ textDecoration: "none" }}
      >
        ← Change time
      </Link>

      <h1 style={{ fontSize: 22, marginTop: 12 }}>Confirm booking</h1>

      <div className="card">
        <div style={{ fontSize: 18, fontWeight: 700 }}>
          {service ? service.name : "Selected service"}
        </div>
        <div className="muted" style={{ marginTop: 6 }}>
          {formatDay(start)}
        </div>
        <div className="muted">at {formatSlotTime(start)} (IST)</div>
        {service && (
          <div style={{ marginTop: 10, fontWeight: 600 }}>
            {formatINR(service.price_paise)}{" "}
            <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
              (incl. GST)
            </span>
          </div>
        )}
      </div>

      <form action={createBooking}>
        <input type="hidden" name="serviceId" value={params.serviceId} />
        <input type="hidden" name="start" value={startIso} />
        {stylistId && <input type="hidden" name="stylistId" value={stylistId} />}
        <button className="btn" type="submit">
          Confirm booking
        </button>
      </form>

      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
        You&apos;ll get a confirmation on WhatsApp. Free cancellation up to 2 hours before.
      </p>
    </main>
  );
}
