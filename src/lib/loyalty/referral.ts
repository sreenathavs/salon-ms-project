// =============================================================================
// SalonMS — referral helpers (server-side, service-role).
// =============================================================================
// A customer shares their referral code; when a NEW customer books their first
// visit via that code, both sides earn points. Booking is the qualifying event,
// so we record + reward in one step. Idempotent: the `referrals` unique index on
// referee_customer_id stops a friend being rewarded twice.
// =============================================================================

import type { createAdminClient } from "@/lib/supabase/admin";
import { creditPoints } from "@/lib/loyalty/award";
import {
  referralCode,
  REFERRAL_REFERRER_POINTS,
  REFERRAL_REFEREE_POINTS,
} from "@/lib/loyalty/engine";

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Ensure a customer has a referral code, generating + persisting one if absent.
 * Retries a couple of times on the (rare) unique collision. Returns the code,
 * or null if it couldn't be set.
 */
export async function ensureReferralCode(
  admin: Admin,
  customer: { id: string; referral_code: string | null }
): Promise<string | null> {
  if (customer.referral_code) return customer.referral_code;

  for (let attempt = 0; attempt < 3; attempt++) {
    const code = referralCode();
    const { error } = await admin
      .from("customers")
      .update({ referral_code: code })
      .eq("id", customer.id)
      .is("referral_code", null);
    if (!error) return code;
  }
  return null;
}

/**
 * Attribute + reward a referral when `refereeCustomerId` (a brand-new customer)
 * books their first visit having arrived via `refCode`. No-ops cleanly when the
 * code is missing/invalid, self-referral, or the friend was already referred.
 */
export async function rewardReferralIfEligible(
  admin: Admin,
  args: {
    organizationId: string;
    refereeCustomerId: string;
    refCode: string | null;
    qualifyingAppointmentId: string;
  }
): Promise<void> {
  const code = args.refCode?.trim().toUpperCase();
  if (!code) return;

  // Only a freshly-created customer (no prior referral) qualifies.
  const { data: alreadyReferred } = await admin
    .from("referrals")
    .select("id")
    .eq("referee_customer_id", args.refereeCustomerId)
    .maybeSingle();
  if (alreadyReferred) return;

  // Resolve the referrer by code within the same brand.
  const { data: referrer } = await admin
    .from("customers")
    .select("id")
    .eq("organization_id", args.organizationId)
    .eq("referral_code", code)
    .maybeSingle();
  if (!referrer || referrer.id === args.refereeCustomerId) return;

  // Record the referral (unique on referee guards against races).
  const { error: insertError } = await admin.from("referrals").insert({
    organization_id: args.organizationId,
    referrer_customer_id: referrer.id,
    referee_customer_id: args.refereeCustomerId,
    status: "rewarded",
    referrer_points: REFERRAL_REFERRER_POINTS,
    referee_points: REFERRAL_REFEREE_POINTS,
    qualifying_appointment_id: args.qualifyingAppointmentId,
    rewarded_at: new Date().toISOString(),
  });
  if (insertError) return; // lost a race; the other writer credits.

  // Link the referee, then credit both sides.
  await admin
    .from("customers")
    .update({ referred_by: referrer.id })
    .eq("id", args.refereeCustomerId);

  await creditPoints(admin, {
    organizationId: args.organizationId,
    customerId: referrer.id,
    points: REFERRAL_REFERRER_POINTS,
    reason: "Referral bonus — your friend booked 🎉",
  });
  await creditPoints(admin, {
    organizationId: args.organizationId,
    customerId: args.refereeCustomerId,
    points: REFERRAL_REFEREE_POINTS,
    reason: "Welcome bonus — referred by a friend",
  });
}
