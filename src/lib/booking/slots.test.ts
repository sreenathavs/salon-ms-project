import { describe, it, expect } from "vitest";
import { istDateTime, generateDaySlots, formatSlotTime, type TimeRange } from "@/lib/booking/slots";

const PAST = new Date("2020-01-01T00:00:00+05:30");

describe("istDateTime", () => {
  it("builds an IST wall-clock instant", () => {
    expect(istDateTime("2026-06-22", 10, 30).toISOString()).toBe(new Date("2026-06-22T10:30:00+05:30").toISOString());
  });
});

describe("generateDaySlots", () => {
  it("steps by duration within business hours", () => {
    const slots = generateDaySlots("2026-06-22", 60, [], { openHour: 10, closeHour: 13, now: PAST });
    expect(slots).toHaveLength(3); // 10:00, 11:00, 12:00 (12+1 ≤ 13)
  });
  it("excludes overlapping booked ranges", () => {
    const booked: TimeRange[] = [{ start: new Date("2026-06-22T11:00:00+05:30"), end: new Date("2026-06-22T12:00:00+05:30") }];
    const slots = generateDaySlots("2026-06-22", 60, booked, { openHour: 10, closeHour: 13, now: PAST });
    expect(slots).toHaveLength(2);
    expect(slots.some((s) => s.toISOString() === new Date("2026-06-22T11:00:00+05:30").toISOString())).toBe(false);
  });
  it("drops slots at or before now", () => {
    const slots = generateDaySlots("2026-06-22", 60, [], {
      openHour: 10, closeHour: 13, now: new Date("2026-06-22T11:30:00+05:30"),
    });
    expect(slots).toHaveLength(1); // only 12:00 is still in the future
  });
});

describe("formatSlotTime", () => {
  it("renders a 12-hour IST label", () => {
    const label = formatSlotTime(new Date("2026-06-22T14:30:00+05:30"));
    expect(label).toMatch(/2:30/);
    expect(label.toLowerCase()).toContain("pm");
  });
});
