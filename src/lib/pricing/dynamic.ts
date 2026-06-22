// Dynamic pricing by demand/time — pure, deterministic. A service's GST-inclusive
// rate is adjusted up (peak) or down (off-peak) by the rule matching the slot's
// IST weekday + hour. Adjusting the *inclusive* price keeps GST correct: the tax
// is still backed out of the final amount downstream (lib/billing/gst.ts).

const WD_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const ALL_DAYS_MASK = 0b1111111; // 127

export type PricingRule = {
  id: string;
  label: string;
  weekdayMask: number; // bit i set ⇒ applies on weekday i (Mon=0 … Sun=6)
  startHour: number; // inclusive, 0–23 (IST)
  endHour: number; // exclusive, 1–24 (IST)
  adjustPct: number; // +15 = peak surcharge, −20 = off-peak discount
  priority: number; // higher wins when windows overlap
};

export type SlotPrice = {
  basePaise: number;
  pricePaise: number; // adjusted, rounded to the nearest rupee
  deltaPaise: number; // pricePaise − basePaise (signed)
  rule: PricingRule | null;
};

/** IST weekday (Mon=0 … Sun=6) and hour (0–23) of an instant. */
export function istWeekdayHour(at: Date | string): { weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", hour12: false,
  }).formatToParts(typeof at === "string" ? new Date(at) : at);
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  let hour = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
  if (hour === 24) hour = 0;
  return { weekday: WD_INDEX[wd] ?? 0, hour };
}

/** Does a rule cover this weekday + hour? */
export function ruleApplies(rule: PricingRule, weekday: number, hour: number): boolean {
  const onDay = (rule.weekdayMask & (1 << weekday)) !== 0;
  return onDay && hour >= rule.startHour && hour < rule.endHour;
}

/** The winning rule for an instant: highest priority, then biggest swing. */
export function matchRule(rules: PricingRule[], at: Date | string): PricingRule | null {
  const { weekday, hour } = istWeekdayHour(at);
  const hits = rules.filter((r) => ruleApplies(r, weekday, hour));
  if (hits.length === 0) return null;
  hits.sort(
    (a, b) =>
      b.priority - a.priority ||
      Math.abs(b.adjustPct) - Math.abs(a.adjustPct) ||
      a.id.localeCompare(b.id),
  );
  return hits[0];
}

/** Apply a rule's percentage to a base price, rounded to the nearest whole rupee. */
export function applyAdjustment(basePaise: number, adjustPct: number): number {
  const adjusted = (basePaise * (100 + adjustPct)) / 100;
  return Math.max(0, Math.round(adjusted / 100) * 100);
}

/** Resolve the price a service should carry for a given slot time. */
export function priceForSlot(basePaise: number, at: Date | string, rules: PricingRule[]): SlotPrice {
  const rule = matchRule(rules, at);
  if (!rule) return { basePaise, pricePaise: basePaise, deltaPaise: 0, rule: null };
  const pricePaise = applyAdjustment(basePaise, rule.adjustPct);
  return { basePaise, pricePaise, deltaPaise: pricePaise - basePaise, rule };
}

/** "+15%" / "−20%" (true minus sign), for display. */
export function adjustLabel(adjustPct: number): string {
  if (adjustPct === 0) return "0%";
  return (adjustPct > 0 ? "+" : "−") + Math.abs(adjustPct) + "%";
}

/** Human list of the days a mask covers, e.g. "Mon–Fri" or "Sat, Sun". */
export function maskToDays(mask: number): string {
  const days = WEEKDAY_LABELS.filter((_, i) => (mask & (1 << i)) !== 0);
  if (days.length === 0) return "—";
  if (days.length === 7) return "Every day";
  // Collapse a single contiguous run into a range.
  const idxs = WEEKDAY_LABELS.map((_, i) => i).filter((i) => (mask & (1 << i)) !== 0);
  const contiguous = idxs.every((v, k) => k === 0 || v === idxs[k - 1] + 1);
  if (contiguous && days.length > 2) return `${days[0]}–${days[days.length - 1]}`;
  return days.join(", ");
}

/** "9a–1p" style window label. */
export function hourRangeLabel(startHour: number, endHour: number): string {
  const h = (n: number) => {
    const v = n % 24;
    const ampm = v < 12 ? "a" : "p";
    const h12 = v % 12 === 0 ? 12 : v % 12;
    return `${h12}${ampm}`;
  };
  return `${h(startHour)}–${h(endHour)}`;
}
