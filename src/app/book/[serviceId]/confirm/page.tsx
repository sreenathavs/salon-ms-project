import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatSlotTime } from "@/lib/booking/slots";
import { loadPricingRules } from "@/lib/pricing/load";
import { priceForSlot, adjustLabel } from "@/lib/pricing/dynamic";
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

  // A logged-in customer isn't an org member, so the public service + pricing
  // reads go through the service-role client (server-only), like the rest of
  // the guest funnel. The RLS client above stays the source of truth for auth.
  const admin = createAdminClient();
  let service:
    | { id: string; name: string; price_paise: number; duration_min: number; branch_id: string }
    | null = null;
  try {
    const { data } = await admin
      .from("services")
      .select("id, name, price_paise, duration_min, branch_id")
      .eq("id", params.serviceId)
      .single();
    service = data;
  } catch {
    service = null;
  }

  // Dynamic pricing for the chosen slot — quote the price they'll actually pay.
  const slotPrice = service
    ? priceForSlot(service.price_paise, start, await loadPricingRules(admin, service.branch_id))
    : null;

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
        {service && slotPrice && (
          <div style={{ marginTop: 10, fontWeight: 600 }}>
            {slotPrice.deltaPaise !== 0 && (
              <span className="muted" style={{ fontWeight: 400, fontSize: 14, textDecoration: "line-through", marginRight: 8 }}>
                {formatINR(service.price_paise)}
              </span>
            )}
            {formatINR(slotPrice.pricePaise)}{" "}
            <span className="muted" style={{ fontWeight: 400, fontSize: 13 }}>
              (incl. GST)
            </span>
            {slotPrice.rule && slotPrice.deltaPaise !== 0 && (
              <div className="muted" style={{ fontWeight: 400, fontSize: 12, marginTop: 4 }}>
                {slotPrice.deltaPaise < 0
                  ? `🏷️ ${slotPrice.rule.label} — ${adjustLabel(slotPrice.rule.adjustPct)} off-peak price for this slot`
                  : `🔆 ${slotPrice.rule.label} — ${adjustLabel(slotPrice.rule.adjustPct)} for this time slot`}
              </div>
            )}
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
