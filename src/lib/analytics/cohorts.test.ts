import { describe, it, expect } from "vitest";
import {
  monthsEndingAt,
  firstVisitMonth,
  cohortMatrix,
  retentionPct,
  retentionSummary,
  type Visit,
} from "@/lib/analytics/cohorts";

const v = (customerId: string, month: string, at: string, spendPaise = 100000): Visit => ({ customerId, month, at, spendPaise });

describe("monthsEndingAt", () => {
  it("lists ascending months, crossing a year boundary", () => {
    expect(monthsEndingAt("2026-06", 3)).toEqual(["2026-04", "2026-05", "2026-06"]);
    expect(monthsEndingAt("2026-01", 2)).toEqual(["2025-12", "2026-01"]);
  });
});

describe("firstVisitMonth", () => {
  it("picks the earliest month per customer", () => {
    const m = firstVisitMonth([v("A", "2026-03", "x"), v("A", "2026-01", "x"), v("B", "2026-02", "x")]);
    expect(m.get("A")).toBe("2026-01");
    expect(m.get("B")).toBe("2026-02");
  });
});

describe("cohortMatrix & retentionPct", () => {
  it("builds the triangular retention grid", () => {
    const months = ["2026-01", "2026-02", "2026-03"];
    const visits = [
      v("A", "2026-01", "2026-01-05T10:00:00+05:30"),
      v("A", "2026-03", "2026-03-05T10:00:00+05:30"),
      v("B", "2026-01", "2026-01-06T10:00:00+05:30"),
      v("C", "2026-02", "2026-02-06T10:00:00+05:30"),
    ];
    const rows = cohortMatrix(visits, months);
    const jan = rows.find((r) => r.month === "2026-01")!;
    expect(jan.size).toBe(2);
    expect(jan.retained).toEqual([2, 0, 1]); // M0 both, M1 none, M2 only A
    expect(retentionPct(jan)).toEqual([1, 0, 0.5]);
    const feb = rows.find((r) => r.month === "2026-02")!;
    expect(feb.retained).toEqual([1, 0]);
  });
});

describe("retentionSummary", () => {
  it("computes new/returning/lapsed/repeat over the window", () => {
    const now = new Date("2026-06-22T12:00:00+05:30");
    const visits = [
      v("A", "2026-05", "2026-05-10T10:00:00+05:30"),
      v("A", "2026-06", "2026-06-10T10:00:00+05:30"),
      v("B", "2026-06", "2026-06-12T10:00:00+05:30"),
      v("C", "2026-01", "2026-01-10T10:00:00+05:30"),
    ];
    const s = retentionSummary(visits, { thisMonth: "2026-06", now, lapseDays: 90 });
    expect(s.totalCustomers).toBe(3);
    expect(s.repeatCustomers).toBe(1); // A
    expect(s.repeatRate).toBeCloseTo(1 / 3, 5);
    expect(s.newThisMonth).toBe(1); // B
    expect(s.returningThisMonth).toBe(1); // A
    expect(s.activeThisMonth).toBe(2);
    expect(s.lapsed).toBe(1); // C
    expect(s.avgVisits).toBeCloseTo(4 / 3, 5);
    expect(s.avgSpendPaise).toBe(Math.round(400000 / 3));
  });
});
