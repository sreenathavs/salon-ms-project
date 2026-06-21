// =============================================================================
// SalonMS — award loyalty points for a visit (server-side, service-role).
// =============================================================================
// Customers aren't org members, so this runs through the admin (service-role)
// client, same as the booking write. Idempotent per appointment: the unique
// index `loyalty_txn_one_earn_per_appt` means a retry can't double-credit.
//
// Phase 2 note: with no POS/checkout yet, we award on booking confirmation
// using the service price as the spend basis. When checkout lands, the award
// should move to the "completed" transition and use the actual bill total.
// =============================================================================

import type { createAdminClient } from "@/lib/supabase/admin";
import { computeEarn, tierFor, type AccountState, type EarnResult } from "@/lib/loyalty/engine";

type Admin = ReturnType<typeof createAdminClient>;

const ACCOUNT_COLS =
  "id, points_balance, lifetime_points, current_streak, longest_streak, last_visit_date";

/** Load the customer's loyalty account, creating an empty one if needed. */
async function loadOrCreateAccount(admin: Admin, organizationId: string, customerId: string) {
  const { data: account } = await admin
    .from("loyalty_accounts")
    .select(ACCOUNT_COLS)
    .eq("organization_id", organizationId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (account) return account;

  const { data: created } = await admin
    .from("loyalty_accounts")
    .insert({ organization_id: organizationId, customer_id: customerId })
    .select(ACCOUNT_COLS)
    .single();
  return created;
}

/**
 * Credit a positive `bonus`/`adjust` amount (e.g. referral rewards) outside the
 * per-visit earn path. Bonus points are "earned", so they raise lifetime points
 * and can promote a tier. Returns the new balance, or null on failure.
 */
export async function creditPoints(
  admin: Admin,
  args: {
    organizationId: string;
    customerId: string;
    points: number;
    reason: string;
    type?: "bonus" | "adjust";
  }
): Promise<number | null> {
  if (args.points <= 0) return null;
  const account = await loadOrCreateAccount(admin, args.organizationId, args.customerId);
  if (!account) return null;

  const { error } = await admin.from("loyalty_transactions").insert({
    organization_id: args.organizationId,
    account_id: account.id,
    customer_id: args.customerId,
    type: args.type ?? "bonus",
    points: args.points,
    reason: args.reason,
  });
  if (error) return null;

  const newLifetime = account.lifetime_points + args.points;
  await admin
    .from("loyalty_accounts")
    .update({
      points_balance: account.points_balance + args.points,
      lifetime_points: newLifetime,
      tier: tierFor(newLifetime),
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id);

  return account.points_balance + args.points;
}

/** IST calendar date (YYYY-MM-DD) for a given instant. */
function istDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
}

export type AwardOutcome = (EarnResult & { awarded: true }) | { awarded: false; reason: string };

/**
 * Credit points for one appointment. Loads-or-creates the customer's loyalty
 * account, computes the earn (tier multiplier + streak), writes the ledger
 * entry, and updates the account snapshot. Safe to call more than once.
 */
export async function awardBookingPoints(
  admin: Admin,
  args: {
    organizationId: string;
    customerId: string;
    appointmentId: string;
    amountPaise: number;
    visitInstant?: Date;
  }
): Promise<AwardOutcome> {
  const visitDate = istDate(args.visitInstant ?? new Date());

  // 1. Load or create the account.
  const account = await loadOrCreateAccount(admin, args.organizationId, args.customerId);
  if (!account) return { awarded: false, reason: "Could not open a loyalty account." };

  // 2. Idempotency: already credited for this appointment?
  const { data: existing } = await admin
    .from("loyalty_transactions")
    .select("id")
    .eq("appointment_id", args.appointmentId)
    .eq("type", "earn")
    .maybeSingle();
  if (existing) return { awarded: false, reason: "Already credited for this visit." };

  // 3. Compute the earn.
  const state: AccountState = {
    lifetimePoints: account.lifetime_points,
    currentStreak: account.current_streak,
    longestStreak: account.longest_streak,
    lastVisitDate: account.last_visit_date,
  };
  const earn = computeEarn(state, args.amountPaise, visitDate);

  // 4. Write the ledger entry (the unique index is the real double-credit guard).
  const reason =
    `+${earn.basePoints} base` +
    (earn.tierBonus ? ` · +${earn.tierBonus} tier` : "") +
    (earn.streakBonus ? ` · +${earn.streakBonus} streak` : "");
  const { error: txnError } = await admin.from("loyalty_transactions").insert({
    organization_id: args.organizationId,
    account_id: account.id,
    customer_id: args.customerId,
    type: "earn",
    points: earn.totalPoints,
    reason,
    appointment_id: args.appointmentId,
  });
  // Unique-violation = a concurrent retry already credited; treat as no-op.
  if (txnError) return { awarded: false, reason: "Already credited for this visit." };

  // 5. Update the account snapshot.
  await admin
    .from("loyalty_accounts")
    .update({
      points_balance: account.points_balance + earn.totalPoints,
      lifetime_points: earn.newLifetime,
      tier: earn.newTier,
      current_streak: earn.newStreak,
      longest_streak: earn.newLongestStreak,
      last_visit_date: visitDate,
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id);

  return { ...earn, awarded: true };
}
