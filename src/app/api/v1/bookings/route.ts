import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticate, json, apiError } from "@/lib/api/auth";
import { awardBookingPoints } from "@/lib/loyalty/award";
import { enqueueMessage } from "@/lib/notify/outbox";
import { bookingConfirmationText } from "@/lib/notify/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Normalise a mobile number to E.164-ish "+<digits>"; null if implausible. */
function normalisePhone(raw: unknown): string | null {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  return "+" + digits;
}

/**
 * POST /api/v1/bookings — create a booking from a marketplace/partner.
 * Body: { service: <id>, start: <ISO>, customer: { phone, name? } }
 */
export async function POST(req: NextRequest) {
  const auth = await authenticate(req, "write");
  if (!auth.ok) return apiError(auth.status, auth.error);

  let body: { service?: string; serviceId?: string; start?: string; customer?: { phone?: string; name?: string } };
  try {
    body = await req.json();
  } catch {
    return apiError(400, "Body must be valid JSON.");
  }

  const serviceId = body.service ?? body.serviceId ?? "";
  const startIso = body.start ?? "";
  const phone = normalisePhone(body.customer?.phone);
  const name = (body.customer?.name ?? "").trim() || null;

  if (!serviceId) return apiError(400, "Missing 'service'.");
  if (!phone) return apiError(400, "Missing or invalid 'customer.phone'.");
  const start = new Date(startIso);
  if (Number.isNaN(start.getTime())) return apiError(400, "Missing or invalid 'start' (ISO 8601).");
  if (start <= new Date()) return apiError(409, "That start time is in the past.");

  const admin = createAdminClient();
  const { data: service } = await admin
    .from("services")
    .select("id, name, organization_id, branch_id, duration_min, price_paise, is_active")
    .eq("id", serviceId)
    .maybeSingle();
  if (
    !service ||
    !service.is_active ||
    service.organization_id !== auth.ctx.organizationId ||
    (auth.ctx.branchId && service.branch_id !== auth.ctx.branchId)
  ) {
    return apiError(404, "Service not found.");
  }

  const end = new Date(start.getTime() + service.duration_min * 60_000);

  // Guard against double-booking the branch for this slot.
  const { data: clash } = await admin
    .from("appointments")
    .select("id")
    .eq("branch_id", service.branch_id)
    .neq("status", "cancelled")
    .lt("starts_at", end.toISOString())
    .gt("ends_at", start.toISOString())
    .limit(1);
  if (clash && clash.length > 0) return apiError(409, "That slot is no longer available.");

  // Find or create the customer (per org, keyed by phone). Backfill a name if new.
  const { data: existing } = await admin
    .from("customers")
    .select("id, name")
    .eq("organization_id", service.organization_id)
    .eq("phone", phone)
    .maybeSingle();

  let customerId = existing?.id;
  if (!customerId) {
    const { data: created } = await admin
      .from("customers")
      .insert({ organization_id: service.organization_id, phone, name })
      .select("id")
      .single();
    if (!created) return apiError(500, "Could not create the customer.");
    customerId = created.id;
  } else if (name && !existing?.name) {
    await admin.from("customers").update({ name }).eq("id", customerId);
  }

  const { data: appt } = await admin
    .from("appointments")
    .insert({
      organization_id: service.organization_id,
      branch_id: service.branch_id,
      customer_id: customerId,
      service_id: service.id,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: "booked",
    })
    .select("id, starts_at, ends_at, status")
    .single();
  if (!appt) return apiError(500, "Could not create the booking.");

  // Loyalty points — best-effort, idempotent per appointment; never fail the booking.
  try {
    await awardBookingPoints(admin, {
      organizationId: service.organization_id,
      customerId,
      appointmentId: appt.id,
      amountPaise: service.price_paise,
      visitInstant: start,
    });
  } catch {
    // swallow
  }

  // Queue the WhatsApp confirmation (best-effort). A deposit-gated branch still
  // confirms here; collection is the partner's responsibility (deposit surfaced below).
  const { data: branch } = await admin
    .from("branches")
    .select("name, deposit_paise")
    .eq("id", service.branch_id)
    .single();
  try {
    await enqueueMessage(admin, {
      organizationId: service.organization_id,
      branchId: service.branch_id,
      appointmentId: appt.id,
      toPhone: phone,
      template: "booking_confirmation",
      body: bookingConfirmationText({ salonName: branch?.name ?? "the salon", serviceName: service.name, start, customerName: name }),
      payload: { appointmentId: appt.id },
    });
  } catch {
    // swallow
  }

  return json(
    {
      booking: {
        id: appt.id,
        service_id: service.id,
        branch_id: service.branch_id,
        customer_id: customerId,
        starts_at: appt.starts_at,
        ends_at: appt.ends_at,
        status: appt.status,
        deposit_due_paise: branch?.deposit_paise ?? 0,
      },
    },
    201,
  );
}
