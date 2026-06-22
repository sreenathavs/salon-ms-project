import { describe, it, expect } from "vitest";
import {
  istWeekdayHour,
  ruleApplies,
  matchRule,
  applyAdjustment,
  priceForSlot,
  adjustLabel,
  maskToDays,
  hourRangeLabel,
  type PricingRule,
} from "@/lib/pricing/dynamic";

const weekendPeak: PricingRule = { id: "r1", label: "Weekend peak", weekdayMask: 0b1100000, startHour: 17, endHour: 21, adjustPct: 15, priority: 10 };
const weekdayLull: PricingRule = { id: "r2", label: "Weekday lull", weekdayMask: 0b0011111, startHour: 12, endHour: 16, adjustPct: -20, priority: 0 };

describe("istWeekdayHour", () => {
  it("returns IST weekday (Mon=0) and hour", () => {
    expect(istWeekdayHour("2026-06-20T18:00:00+05:30")).toEqual({ weekday: 5, hour: 18 });
    expect(istWeekdayHour("2026-06-22T13:00:00+05:30")).toEqual({ weekday: 0, hour: 13 });
  });
});

describe("ruleApplies", () => {
  it("checks the weekday mask and hour window", () => {
    expect(ruleApplies(weekendPeak, 5, 18)).toBe(true);
    expect(ruleApplies(weekendPeak, 0, 18)).toBe(false); // Monday not in mask
    expect(ruleApplies(weekendPeak, 5, 16)).toBe(false); // before window
    expect(ruleApplies(weekendPeak, 5, 21)).toBe(false); // end is exclusive
  });
});

describe("matchRule", () => {
  it("matches the right rule for the slot", () => {
    expect(matchRule([weekendPeak, weekdayLull], "2026-06-20T18:00:00+05:30")?.id).toBe("r1");
    expect(matchRule([weekendPeak, weekdayLull], "2026-06-22T13:00:00+05:30")?.id).toBe("r2");
    expect(matchRule([weekendPeak, weekdayLull], "2026-06-22T09:00:00+05:30")).toBeNull();
  });
  it("higher priority wins on overlap", () => {
    const a: PricingRule = { ...weekdayLull, id: "low", priority: 1, adjustPct: -10 };
    const b: PricingRule = { ...weekdayLull, id: "high", priority: 5, adjustPct: -20 };
    expect(matchRule([a, b], "2026-06-22T13:00:00+05:30")?.id).toBe("high");
  });
});

describe("applyAdjustment & priceForSlot", () => {
  it("adjusts to the nearest whole rupee", () => {
    expect(applyAdjustment(118000, 15)).toBe(135700);
    expect(applyAdjustment(100000, -20)).toBe(80000);
    expect(applyAdjustment(99950, 0)).toBe(100000); // rounds to nearest rupee
    expect(applyAdjustment(100, -200)).toBe(0); // never negative
  });
  it("resolves a slot price with the winning rule", () => {
    const p = priceForSlot(118000, "2026-06-20T18:00:00+05:30", [weekendPeak]);
    expect(p.pricePaise).toBe(135700);
    expect(p.deltaPaise).toBe(17700);
    expect(p.rule?.id).toBe("r1");
  });
  it("returns the base price when no rule matches", () => {
    const p = priceForSlot(118000, "2026-06-22T09:00:00+05:30", [weekendPeak]);
    expect(p).toEqual({ basePaise: 118000, pricePaise: 118000, deltaPaise: 0, rule: null });
  });
});

describe("display helpers", () => {
  it("labels adjustments with a true minus sign", () => {
    expect(adjustLabel(15)).toBe("+15%");
    expect(adjustLabel(-20)).toBe("−20%");
    expect(adjustLabel(0)).toBe("0%");
  });
  it("describes day masks and hour ranges", () => {
    expect(maskToDays(0b1111111)).toBe("Every day");
    expect(maskToDays(0b0011111)).toBe("Mon–Fri");
    expect(maskToDays(0b1100000)).toBe("Sat, Sun");
    expect(hourRangeLabel(17, 21)).toBe("5p–9p");
    expect(hourRangeLabel(9, 13)).toBe("9a–1p");
  });
});
