import { describe, it, expect } from "vitest";
import { daysSince, cadence, tierRank, type Visit } from "@/lib/predict/rebook";

const monthly: Visit[] = [
  { at: "2026-01-01T10:00:00+05:30", serviceName: "Facial" },
  { at: "2026-02-01T10:00:00+05:30", serviceName: "Facial" },
  { at: "2026-03-01T10:00:00+05:30", serviceName: "Cut" },
  { at: "2026-04-01T10:00:00+05:30", serviceName: "Facial" },
];

describe("daysSince", () => {
  it("counts days, null for no date", () => {
    expect(daysSince("2026-06-12T12:00:00+05:30", new Date("2026-06-22T12:00:00+05:30"))).toBe(10);
    expect(daysSince(null)).toBeNull();
  });
});

describe("cadence", () => {
  it("can't predict from fewer than two visits", () => {
    const c = cadence([{ at: "2026-01-01T10:00:00+05:30", serviceName: "Cut" }]);
    expect(c.tier).toBe("new");
    expect(c.avgIntervalDays).toBeNull();
    expect(c.confidence).toBe("low");
  });

  it("learns a ~monthly cadence and its usual service", () => {
    const c = cadence(monthly, new Date("2026-04-10T10:00:00+05:30"));
    expect(c.visits).toBe(4);
    expect(c.avgIntervalDays).toBe(30);
    expect(c.usualService).toBe("Facial"); // most frequent
    expect(c.confidence).toBe("high"); // regular + ≥4 visits
  });

  it("tiers by how overdue the next visit is", () => {
    expect(cadence(monthly, new Date("2026-04-10T10:00:00+05:30")).tier).toBe("on_track");
    expect(cadence(monthly, new Date("2026-05-03T10:00:00+05:30")).tier).toBe("due_soon");
    expect(cadence(monthly, new Date("2026-05-20T10:00:00+05:30")).tier).toBe("overdue");
    expect(cadence(monthly, new Date("2026-07-15T10:00:00+05:30")).tier).toBe("at_risk");
  });
});

describe("tierRank", () => {
  it("orders actionable tiers most-urgent first", () => {
    expect(tierRank("due_soon")).toBeGreaterThan(tierRank("overdue"));
    expect(tierRank("overdue")).toBeGreaterThan(tierRank("at_risk"));
    expect(tierRank("at_risk")).toBeGreaterThan(tierRank("on_track"));
    expect(tierRank("new")).toBe(0);
  });
});
