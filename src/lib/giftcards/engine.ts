// Gift card helpers — pure functions, no I/O. Money in paise. A gift card is a
// tender at redemption (it never changes the taxable value of the bill).

export type GiftCardState = {
  status: "active" | "void" | "expired";
  balance_paise: number;
  expires_at: string | null;
};

/** Is the card spendable right now (active, in-credit, not past expiry)? */
export function isRedeemable(card: GiftCardState, now: Date = new Date()): boolean {
  if (card.status !== "active") return false;
  if (card.balance_paise <= 0) return false;
  if (card.expires_at && new Date(card.expires_at) < now) return false;
  return true;
}

/** Amount a card can cover against an outstanding due (never more than balance). */
export function applicableAmount(balancePaise: number, duePaise: number): number {
  return Math.max(0, Math.min(balancePaise, duePaise));
}

/** Display label for a card's effective status (treats lapsed cards as expired). */
export function effectiveStatus(card: GiftCardState, now: Date = new Date()): GiftCardState["status"] {
  if (card.status === "active" && card.expires_at && new Date(card.expires_at) < now) return "expired";
  return card.status;
}
