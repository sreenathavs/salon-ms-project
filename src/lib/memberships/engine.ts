// Membership math — pure functions, no I/O (mirrors the gift card / package engines).
// Money is in paise. A membership grants a standing % discount on the member's
// future service and retail spend for a validity window.

export type MembershipState = {
  service_discount_pct: number;
  product_discount_pct: number;
  status: "active" | "expired" | "cancelled";
  expires_at: string | null;
};

/** A membership is live if active and not past its expiry. */
export function isActiveMembership(m: MembershipState, now: Date = new Date()): boolean {
  if (m.status !== "active") return false;
  if (m.expires_at && new Date(m.expires_at).getTime() <= now.getTime()) return false;
  return true;
}

/** Display status, surfacing expiry that hasn't been swept to the DB yet. */
export function effectiveStatus(m: MembershipState, now: Date = new Date()): "active" | "expired" | "cancelled" {
  if (m.status === "cancelled") return "cancelled";
  if (m.expires_at && new Date(m.expires_at).getTime() <= now.getTime()) return "expired";
  return m.status;
}

/** Percentage off an inclusive amount (rounded to whole paise). */
export function pctOffPaise(inclPaise: number, pct: number): number {
  if (inclPaise <= 0 || pct <= 0) return 0;
  return Math.round((inclPaise * pct) / 100);
}

/**
 * Standing discount a membership grants on a bill, given the GST-inclusive
 * subtotals of its service and retail lines. Returned in paise.
 */
export function membershipDiscountPaise(
  serviceInclPaise: number,
  productInclPaise: number,
  m: { service_discount_pct: number; product_discount_pct: number },
): number {
  return (
    pctOffPaise(serviceInclPaise, Number(m.service_discount_pct)) +
    pctOffPaise(productInclPaise, Number(m.product_discount_pct))
  );
}

/** Short label for a plan's benefit, e.g. "15% off services · 10% off retail". */
export function benefitLabel(m: { service_discount_pct: number; product_discount_pct: number }): string {
  const parts: string[] = [];
  if (Number(m.service_discount_pct) > 0) parts.push(`${Number(m.service_discount_pct)}% off services`);
  if (Number(m.product_discount_pct) > 0) parts.push(`${Number(m.product_discount_pct)}% off retail`);
  return parts.join(" · ") || "Member perks";
}

/**
 * Pick the most valuable active membership from a list (highest service discount,
 * then product discount). Returns null if none are active.
 */
export function bestActiveMembership<T extends MembershipState>(memberships: T[], now: Date = new Date()): T | null {
  const active = memberships.filter((m) => isActiveMembership(m, now));
  if (active.length === 0) return null;
  return active.reduce((best, m) =>
    Number(m.service_discount_pct) > Number(best.service_discount_pct) ||
    (Number(m.service_discount_pct) === Number(best.service_discount_pct) &&
      Number(m.product_discount_pct) > Number(best.product_discount_pct))
      ? m
      : best,
  );
}
