// =============================================================================
// SalonMS — loyalty engine (pure rules, no DB / no I/O)
// =============================================================================
// Keeping the maths here makes the reward economy auditable and testable in
// isolation. The award/redeem server actions call into these functions and
// only handle persistence.
// =============================================================================

export type Tier = "bronze" | "silver" | "gold" | "platinum";

// Base earn rate: 1 point per ₹10 spent. Money is in paise, so ₹10 = 1000 paise.
const PAISE_PER_POINT = 1000;

// Tier thresholds keyed on LIFETIME points (never decreases on redeem).
export const TIERS: { tier: Tier; minLifetime: number; multiplier: number; label: string }[] = [
  { tier: "bronze", minLifetime: 0, multiplier: 1.0, label: "Bronze" },
  { tier: "silver", minLifetime: 500, multiplier: 1.1, label: "Silver" },
  { tier: "gold", minLifetime: 1500, multiplier: 1.25, label: "Gold" },
  { tier: "platinum", minLifetime: 4000, multiplier: 1.5, label: "Platinum" },
];

// A visit counts toward a streak if it's within this many days of the last one.
// Wide enough for a monthly salon cadence, tight enough to feel like a habit.
export const STREAK_WINDOW_DAYS = 45;

// Bonus points awarded when a streak hits a milestone (every Nth visit).
export const STREAK_MILESTONE_EVERY = 3;
export const STREAK_MILESTONE_BONUS = 50;

/** Tier reached for a given lifetime-points total. */
export function tierFor(lifetimePoints: number): Tier {
  let result: Tier = "bronze";
  for (const t of TIERS) {
    if (lifetimePoints >= t.minLifetime) result = t.tier;
  }
  return result;
}

export function tierInfo(tier: Tier) {
  return TIERS.find((t) => t.tier === tier) ?? TIERS[0];
}

/** Progress toward the next tier, for the rewards UI. Null when at the top. */
export function nextTierProgress(lifetimePoints: number): {
  next: Tier;
  pointsToNext: number;
  fraction: number;
} | null {
  const current = tierFor(lifetimePoints);
  const idx = TIERS.findIndex((t) => t.tier === current);
  const next = TIERS[idx + 1];
  if (!next) return null;
  const floor = TIERS[idx].minLifetime;
  const span = next.minLifetime - floor;
  const earned = lifetimePoints - floor;
  return {
    next: next.tier,
    pointsToNext: next.minLifetime - lifetimePoints,
    fraction: Math.min(1, Math.max(0, earned / span)),
  };
}

/** Whole days between two IST calendar dates (YYYY-MM-DD). */
export function daysBetween(fromISODate: string, toISODate: string): number {
  const a = Date.parse(`${fromISODate}T00:00:00Z`);
  const b = Date.parse(`${toISODate}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export type AccountState = {
  lifetimePoints: number;
  currentStreak: number;
  longestStreak: number;
  lastVisitDate: string | null; // YYYY-MM-DD (IST)
};

export type EarnResult = {
  basePoints: number; // from spend, before tier multiplier
  tierBonus: number; // extra from tier multiplier
  streakBonus: number; // milestone bonus
  totalPoints: number; // points to credit for this visit
  newStreak: number;
  newLongestStreak: number;
  newLifetime: number;
  newTier: Tier;
  tierChanged: boolean;
};

/**
 * Compute the points to award for a completed visit of `amountPaise`, applying
 * the customer's current tier multiplier and updating their visit streak.
 *
 * `visitDate` is the IST calendar date of the visit (YYYY-MM-DD).
 */
export function computeEarn(
  account: AccountState,
  amountPaise: number,
  visitDate: string
): EarnResult {
  const prevTier = tierFor(account.lifetimePoints);
  const multiplier = tierInfo(prevTier).multiplier;

  const basePoints = Math.floor(Math.max(0, amountPaise) / PAISE_PER_POINT);
  const tierBonus = Math.round(basePoints * (multiplier - 1));

  // Streak: same day = no change; within window = +1; otherwise reset to 1.
  let newStreak: number;
  if (account.lastVisitDate === null) {
    newStreak = 1;
  } else {
    const gap = daysBetween(account.lastVisitDate, visitDate);
    if (gap <= 0) newStreak = Math.max(1, account.currentStreak);
    else if (gap <= STREAK_WINDOW_DAYS) newStreak = account.currentStreak + 1;
    else newStreak = 1;
  }

  const hitMilestone = newStreak > 0 && newStreak % STREAK_MILESTONE_EVERY === 0;
  const streakBonus = hitMilestone ? STREAK_MILESTONE_BONUS : 0;

  const totalPoints = basePoints + tierBonus + streakBonus;
  const newLifetime = account.lifetimePoints + totalPoints;
  const newTier = tierFor(newLifetime);

  return {
    basePoints,
    tierBonus,
    streakBonus,
    totalPoints,
    newStreak,
    newLongestStreak: Math.max(account.longestStreak, newStreak),
    newLifetime,
    newTier,
    tierChanged: newTier !== prevTier,
  };
}

/** Whether a customer can redeem a reward right now. */
export function canRedeem(
  pointsBalance: number,
  lifetimePoints: number,
  reward: { cost_points: number; min_tier: Tier; is_active: boolean }
): { ok: boolean; reason?: string } {
  if (!reward.is_active) return { ok: false, reason: "This reward is no longer available." };
  if (pointsBalance < reward.cost_points) {
    return { ok: false, reason: `You need ${reward.cost_points - pointsBalance} more points.` };
  }
  const tierRank = (t: Tier) => TIERS.findIndex((x) => x.tier === t);
  if (tierRank(tierFor(lifetimePoints)) < tierRank(reward.min_tier)) {
    return { ok: false, reason: `Unlocks at ${tierInfo(reward.min_tier).label} tier.` };
  }
  return { ok: true };
}

/** Short, human-friendly voucher code, e.g. "GLOW-7F3A9C". */
export function voucherCode(prefix = "GLOW"): string {
  return `${prefix}-${randomCode(6)}`;
}

// -----------------------------------------------------------------------------
// Referrals — both sides earn points when a referred friend books their first
// visit. Reuses the loyalty ledger (credited as a `bonus` transaction).
// -----------------------------------------------------------------------------
export const REFERRAL_REFERRER_POINTS = 150; // the inviter
export const REFERRAL_REFEREE_POINTS = 100; // the friend who joined

/** A shareable per-customer referral code, e.g. "GLOWAB23". */
export function referralCode(prefix = "GLOW"): string {
  return `${prefix}${randomCode(4)}`;
}

function randomCode(len: number): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous 0/O/1/I
  let body = "";
  for (let i = 0; i < len; i++) body += chars[Math.floor(Math.random() * chars.length)];
  return body;
}
