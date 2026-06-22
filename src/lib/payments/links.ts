// Split-the-bill math — pure functions, no I/O. Money is in paise (integers), so a
// split must distribute every last paise: the remainder is spread one-per-share
// across the first shares, so the parts always sum back to the total exactly.

export type PaymentLinkState = {
  amount_paise: number;
  status: "pending" | "paid" | "cancelled";
};

/**
 * Split a total into `ways` parts that sum exactly to it. The base is floor-divided
 * and the leftover paise are handed to the earliest shares (so part 1 may be a
 * paise larger than part N). Always returns `ways` parts (ways >= 1).
 */
export function splitEqually(totalPaise: number, ways: number): number[] {
  const n = Math.max(1, Math.floor(ways));
  const total = Math.max(0, Math.round(totalPaise));
  const base = Math.floor(total / n);
  const remainder = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
}

/** Total settled across a set of links (paid shares only). */
export function linksPaidPaise(links: PaymentLinkState[]): number {
  return links.reduce((s, l) => s + (l.status === "paid" ? l.amount_paise : 0), 0);
}

/** Amount still to collect (pending shares only). */
export function linksOutstandingPaise(links: PaymentLinkState[]): number {
  return links.reduce((s, l) => s + (l.status === "pending" ? l.amount_paise : 0), 0);
}

/** True once no share is still pending (every link is paid or cancelled). */
export function allLinksSettled(links: PaymentLinkState[]): boolean {
  return links.length > 0 && links.every((l) => l.status !== "pending");
}

/** Clamp a requested split count to a sane range for the UI / actions. */
export function clampWays(raw: unknown): number {
  const n = parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 10);
}
