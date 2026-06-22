import { describe, it, expect } from "vitest";
import {
  daysSince,
  isLapsed,
  isRecent,
  inSegment,
  segmentLabel,
  istMonthDay,
  isBirthdayToday,
  renderTemplate,
} from "@/lib/marketing/segments";

const now = new Date("2026-06-22T12:00:00+05:30");

describe("daysSince", () => {
  it("counts whole days, null for no date", () => {
    expect(daysSince("2026-06-12T12:00:00+05:30", now)).toBe(10);
    expect(daysSince(null, now)).toBeNull();
  });
});

describe("segments", () => {
  it("lapsed = ≥60 days; recent = ≤30 days", () => {
    expect(isLapsed("2026-04-01T12:00:00+05:30", now)).toBe(true);
    expect(isLapsed("2026-06-01T12:00:00+05:30", now)).toBe(false);
    expect(isRecent("2026-06-10T12:00:00+05:30", now)).toBe(true);
    expect(isRecent("2026-01-01T12:00:00+05:30", now)).toBe(false);
    expect(isRecent(null, now)).toBe(false);
  });
  it("inSegment routes by id", () => {
    expect(inSegment("all", null, now)).toBe(true);
    expect(inSegment("lapsed", "2026-01-01T12:00:00+05:30", now)).toBe(true);
    expect(inSegment("recent", "2026-06-20T12:00:00+05:30", now)).toBe(true);
  });
  it("labels segments", () => {
    expect(segmentLabel("all")).toContain("All");
    expect(segmentLabel("lapsed")).toContain("Lapsed");
  });
});

describe("birthday helpers", () => {
  it("matches today's IST month-day", () => {
    expect(istMonthDay(now)).toBe("06-22");
    expect(isBirthdayToday("1998-06-22", now)).toBe(true);
    expect(isBirthdayToday("1995-11-09", now)).toBe(false);
    expect(isBirthdayToday(null, now)).toBe(false);
  });
});

describe("renderTemplate", () => {
  it("fills name/salon with sensible fallbacks", () => {
    expect(renderTemplate("Hi {name} at {salon}", { name: "Asha", salon: "Glow" })).toBe("Hi Asha at Glow");
    expect(renderTemplate("Hi {name}", { name: "  " })).toBe("Hi there");
    expect(renderTemplate("at {salon}", {})).toBe("at us");
  });
});
