// Smart re-booking & churn prediction — pure, deterministic, on-device. No LLM,
// no external service: a customer's own visit history gives their cadence, and
// the cadence predicts when they're due back and how at-risk they are. All date
// reasoning is in IST via ISO instants.

const DAY = 86_400_000;

export type Visit = {
  at: string; // ISO instant of a completed visit
  serviceName: string | null;
};

export type RebookTier = "new" | "on_track" | "due_soon" | "overdue" | "at_risk";

export type Cadence = {
  visits: number;
  lastVisit: string | null;
  avgIntervalDays: number | null; // null when fewer than 2 visits
  regularity: number; // 0..1, higher = more consistent spacing
  predictedDue: string | null; // ISO date the next visit is expected
  daysOverdue: number | null; // >0 past due, <0 not yet due
  usualService: string | null; // most-frequent service (ties → most recent)
  tier: RebookTier;
  confidence: "low" | "medium" | "high";
};

/** Whole days between an ISO instant and now. */
export function daysSince(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  return Math.floor((now.getTime() - new Date(iso).getTime()) / DAY);
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

/** Most-frequent service name; ties broken by most recent occurrence. */
function usualService(visits: Visit[]): string | null {
  const count = new Map<string, number>();
  const lastSeen = new Map<string, string>();
  for (const v of visits) {
    if (!v.serviceName) continue;
    count.set(v.serviceName, (count.get(v.serviceName) ?? 0) + 1);
    const prev = lastSeen.get(v.serviceName);
    if (!prev || v.at > prev) lastSeen.set(v.serviceName, v.at);
  }
  let best: string | null = null;
  let bestN = 0;
  let bestSeen = "";
  for (const [name, n] of count) {
    const seen = lastSeen.get(name) ?? "";
    if (n > bestN || (n === bestN && seen > bestSeen)) {
      best = name;
      bestN = n;
      bestSeen = seen;
    }
  }
  return best;
}

/**
 * Derive a customer's booking cadence and re-book status from their visit
 * history. The actionable window scales with the customer's own interval, so a
 * fortnightly client and a quarterly client are each nudged at the right time.
 */
export function cadence(visits: Visit[], now: Date = new Date()): Cadence {
  const sorted = [...visits].sort((a, b) => a.at.localeCompare(b.at));
  const n = sorted.length;
  const lastVisit = n > 0 ? sorted[n - 1].at : null;
  const service = usualService(sorted);

  // Fewer than two visits → no personal cadence to learn from yet.
  if (n < 2) {
    return {
      visits: n,
      lastVisit,
      avgIntervalDays: null,
      regularity: 0,
      predictedDue: null,
      daysOverdue: null,
      usualService: service,
      tier: "new",
      confidence: "low",
    };
  }

  const gaps: number[] = [];
  for (let i = 1; i < n; i++) {
    gaps.push((new Date(sorted[i].at).getTime() - new Date(sorted[i - 1].at).getTime()) / DAY);
  }
  const avg = mean(gaps);

  // Regularity = 1 − coefficient of variation (needs ≥2 gaps); clamp to [0,1].
  let regularity = 0.5; // neutral when we only have a single interval
  if (gaps.length >= 2 && avg > 0) {
    const variance = mean(gaps.map((g) => (g - avg) ** 2));
    const cv = Math.sqrt(variance) / avg;
    regularity = Math.max(0, Math.min(1, 1 - cv));
  }

  const predictedDue = new Date(new Date(lastVisit!).getTime() + avg * DAY).toISOString();
  const daysOverdue = Math.floor((now.getTime() - new Date(predictedDue).getTime()) / DAY);

  // Nudge window scales with the interval (min floors for very short cadences).
  const before = Math.max(3, Math.round(avg * 0.15));
  const after = Math.max(7, Math.round(avg * 0.25));
  let tier: RebookTier;
  if (daysOverdue < -before) tier = "on_track";
  else if (daysOverdue <= after) tier = "due_soon";
  else if (daysOverdue <= avg) tier = "overdue";
  else tier = "at_risk"; // missed a whole cycle

  const confidence: Cadence["confidence"] =
    n >= 4 && regularity >= 0.6 ? "high" : n >= 3 ? "medium" : "low";

  return {
    visits: n,
    lastVisit,
    avgIntervalDays: Math.round(avg),
    regularity,
    predictedDue,
    daysOverdue,
    usualService: service,
    tier,
    confidence,
  };
}

export const TIER_LABEL: Record<RebookTier, string> = {
  new: "First-timer",
  on_track: "On track",
  due_soon: "Due now",
  overdue: "Overdue",
  at_risk: "At risk",
};

/** Rank actionable tiers for sorting (higher = surface first). */
export function tierRank(t: RebookTier): number {
  switch (t) {
    case "due_soon": return 3;
    case "overdue": return 2;
    case "at_risk": return 1;
    default: return 0;
  }
}
