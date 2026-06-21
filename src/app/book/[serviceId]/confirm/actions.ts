"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { awardBookingPoints } from "@/lib/loyalty/award";
import { rewardReferralIfEligible } from "@/lib/loyalty/referral";
import { enqueueMessage } from "@/lib/notify/outbox";
import { bookingConfirmationText } from "@/lib/notify/whatsapp";

/** Bounce back to the slot picker with a user-facing error message. */
function failBooking(serviceId: string, message: string): never {
  redirect(`/book/${serviceId}?error=${encodeURIComponent(message)}`);
}

/**
 * Create an appointment for the logged-in client.
 * Validates the slot server-side, then writes via the service-role client
 * (the client is not an org member, so RLS would otherwise block the insert).
 */
export async function createBooking(formData: FormData): Promise<void> {
  const serviceId = String(formData.get("serviceId") ?? "");
  const startIso = String(formData.get("start") ?? "");
  const stylistId = String(formData.get("stylistId") ?? "") || null;

  // 1. Require an authenticated client.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=/book/${serviceId}/confirm?start=${encodeURIComponent(startIso)}`);
  }
  const phone = user.phone ? `+${user.phone.replace(/^\+/, "")}` : null;
  if (!phone) failBooking(serviceId, "No verified mobile number on your account.");

  const start = new Date(startIso);
  if (Number.isNaN(start.getTime()) || start <= new Date()) {
    failBooking(serviceId, "That time is no longer available. Please pick another slot.");
  }

  const admin = createAdminClient();

  // 2. Load the service to get org/branch/duration.
  const { data: service } = await admin
    .from("services")
    .select("id, name, organization_id, branch_id, duration_min, price_paise")
    .eq("id", serviceId)
    .eq("is_active", true)
    .single();
  if (!service) failBooking(serviceId, "This service is no longer available.");

  const end = new Date(start.getTime() + service.duration_min * 60_000);

  // 3. Re-check the slot is free (guard against double-booking). When a specific
  //    stylist is requested, check that stylist's calendar; otherwise the branch.
  let clashQuery = admin
    .from("appointments")
    .select("id")
    .eq("branch_id", service.branch_id)
    .neq("status", "cancelled")
    .lt("starts_at", end.toISOString())
    .gt("ends_at", start.toISOString());
  if (stylistId) clashQuery = clashQuery.eq("stylist_id", stylistId);
  const { data: clash } = await clashQuery.limit(1);
  if (clash && clash.length > 0) {
    failBooking(serviceId, "Someone just took that slot. Please pick another time.");
  }

  // 4. Find or create the customer (per organization, keyed by phone).
  const { data: existing } = await admin
    .from("customers")
    .select("id")
    .eq("organization_id", service.organization_id)
    .eq("phone", phone)
    .maybeSingle();

  let customerId = existing?.id;
  const isNewCustomer = !customerId;
  if (!customerId) {
    const { data: created } = await admin
      .from("customers")
      .insert({ organization_id: service.organization_id, phone })
      .select("id")
      .single();
    if (!created) failBooking(serviceId, "Could not create your profile. Try again.");
    customerId = created.id;
  }

  // 5. Create the appointment (optionally with a chosen stylist).
  const { data: appt } = await admin
    .from("appointments")
    .insert({
      organization_id: service.organization_id,
      branch_id: service.branch_id,
      customer_id: customerId,
      service_id: service.id,
      stylist_id: stylistId,
      starts_at: start.toISOString(),
      ends_at: end.toISOString(),
      status: "booked",
    })
    .select("id")
    .single();
  if (!appt) failBooking(serviceId, "Could not confirm your booking. Try again.");

  // 6. Award loyalty points (Phase 2). Best-effort — a loyalty hiccup must never
  //    fail a confirmed booking; the award is idempotent per appointment.
  try {
    await awardBookingPoints(admin, {
      organizationId: service.organization_id,
      customerId,
      appointmentId: appt.id,
      amountPaise: service.price_paise,
      visitInstant: start,
    });
  } catch {
    // swallow — booking is already committed; points can be reconciled later.
  }

  // 7. Referral: if this is the customer's first visit and they arrived via a
  //    referral code, reward both sides. Best-effort, never blocks the booking.
  if (isNewCustomer) {
    const refCode = cookies().get("salonms_ref")?.value ?? null;
    try {
      await rewardReferralIfEligible(admin, {
        organizationId: service.organization_id,
        refereeCustomerId: customerId,
        refCode,
        qualifyingAppointmentId: appt.id,
      });
    } catch {
      // swallow — referral can be reconciled later.
    }
  }

  // 8. No-show deposit gate. If the branch requires a deposit, route the client
  //    to pay it before the booking is treated as confirmed (it stays 'booked'
  //    until then). Otherwise, queue the WhatsApp confirmation and finish.
  const { data: branch } = await admin
    .from("branches")
    .select("name, deposit_paise")
    .eq("id", service.branch_id)
    .single();

  if (branch && branch.deposit_paise > 0) {
    redirect(`/book/deposit/${appt.id}`);
  }

  try {
    await enqueueMessage(admin, {
      organizationId: service.organization_id,
      branchId: service.branch_id,
      appointmentId: appt.id,
      toPhone: phone,
      template: "booking_confirmation",
      body: bookingConfirmationText({
        salonName: branch?.name ?? "the salon",
        serviceName: service.name,
        start,
      }),
      payload: { appointmentId: appt.id },
    });
  } catch {
    // swallow — booking is committed; messaging is best-effort.
  }

  redirect(`/book/confirmed?id=${appt.id}`);
}
