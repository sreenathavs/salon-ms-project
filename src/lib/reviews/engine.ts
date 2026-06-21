// Reviews & ratings — pure helpers (no I/O), mirroring the loyalty/gst engines.

export type ReviewRow = {
  rating: number;
  comment: string | null;
  created_at: string;
};

export type RatingSummary = {
  /** Number of reviews. */
  count: number;
  /** Mean rating, 0 when there are none. */
  average: number;
  /** average rounded to 1 dp, e.g. 4.8. */
  averageLabel: string;
  /** Count per star (index 0 = 1★ … index 4 = 5★). */
  histogram: [number, number, number, number, number];
};

export function summariseRatings(reviews: { rating: number }[]): RatingSummary {
  const histogram: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const r of reviews) {
    const n = Math.min(5, Math.max(1, Math.round(r.rating)));
    histogram[n - 1] += 1;
    sum += n;
  }
  const count = reviews.length;
  const average = count > 0 ? sum / count : 0;
  return { count, average, averageLabel: average.toFixed(1), histogram };
}

/** "★★★★☆" for a 0–5 rating (rounded). Pure, deterministic. */
export function stars(rating: number, max = 5): string {
  const filled = Math.min(max, Math.max(0, Math.round(rating)));
  return "★".repeat(filled) + "☆".repeat(max - filled);
}

/**
 * Pick the rating to display for a stylist: prefer the live review average
 * (once there's at least one review) and fall back to the seeded/manual
 * `rating` field otherwise, so freshly-onboarded profiles still show a number.
 */
export function displayRating(
  seeded: number | null,
  summary: RatingSummary,
): { value: number | null; source: "reviews" | "seeded" } {
  if (summary.count > 0) return { value: summary.average, source: "reviews" };
  return { value: seeded, source: "seeded" };
}
