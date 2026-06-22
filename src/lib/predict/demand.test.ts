import { describe, it, expect } from "vitest";
import {
  istParts,
  demandGrid,
  dayStats,
  peakHourByDay,
  rankCells,
  forecastNext,
  staffingPressure,
  type Appt,
} from "@/lib/predict/demand";

// 3 Mondays @ 10:00 + 1 Saturday @ 18:00, over a 4-week window.
const appts: Appt[] = [
  { at: "2026-06-22T10:00:00+05:30" }, // Mon
  { at: "2026-06-15T10:00:00+05:30" }, // Mon
  { at: "2026-06-08T10:00:00+05:30" }, // Mon
  { at: "2026-06-20T18:00:00+05:30" }, // Sat
];

describe("istParts", () => {
  it("returns IST weekday (Mon=0) and hour", () => {
    expect(istParts("2026-06-22T10:30:00+05:30")).toEqual({ weekday: 0, hour: 10 });
    expect(istParts("2026-06-20T18:00:00+05:30")).toEqual({ weekday: 5, hour: 18 });
  });
});

describe("demandGrid", () => {
  const grid = demandGrid(appts, 4);
  it("buckets demand into weekday × hour cells with weekly averages", () => {
    expect(grid.byCell.get("0:10")!.count).toBe(3);
    expect(grid.byCell.get("0:10")!.perWeek).toBeCloseTo(0.75, 5);
    expect(grid.byCell.get("5:18")!.count).toBe(1);
    expect(grid.minHour).toBe(10);
    expect(grid.maxHour).toBe(18);
    expect(grid.total).toBe(4);
    expect(grid.peakPerWeek).toBeCloseTo(0.75, 5);
  });
});

describe("dayStats / peakHourByDay / rankCells", () => {
  const grid = demandGrid(appts, 4);
  it("totals per weekday", () => {
    const stats = dayStats(appts, 4);
    expect(stats[0].count).toBe(3); // Mon
    expect(stats[5].count).toBe(1); // Sat
  });
  it("finds each day's peak hour", () => {
    expect(peakHourByDay(grid)[0]!.hour).toBe(10);
    expect(peakHourByDay(grid)[5]!.hour).toBe(18);
    expect(peakHourByDay(grid)[1]).toBeNull(); // Tue — no demand
  });
  it("ranks busiest and quietest open cells", () => {
    const { busiest, quietest } = rankCells(grid, 2);
    expect(busiest[0].count).toBe(3); // Mon 10
    expect(quietest[0].count).toBe(1); // Sat 18
  });
});

describe("forecastNext & staffingPressure", () => {
  it("projects the next 7 days from weekday averages", () => {
    const fc = forecastNext(appts, "2026-06-22", 7, 4);
    expect(fc).toHaveLength(7);
    expect(fc[0].weekday).toBe(0); // starts Monday
    expect(fc[0].expected).toBe(1); // round(0.75)
    expect(fc[0].date).toBe("2026-06-22");
    expect(fc[6].date).toBe("2026-06-28");
  });
  it("compares peak demand to the roster", () => {
    const peak = peakHourByDay(demandGrid(appts, 4))[0]!;
    expect(staffingPressure(peak, 2)).toBeCloseTo(0.375, 5);
    expect(staffingPressure(peak, 0)).toBeNull();
    expect(staffingPressure(null, 3)).toBeNull();
  });
});
