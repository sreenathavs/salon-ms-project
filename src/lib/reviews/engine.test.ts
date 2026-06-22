import { describe, it, expect } from "vitest";
import { summariseRatings, stars, displayRating } from "@/lib/reviews/engine";

describe("summariseRatings", () => {
  it("handles an empty set", () => {
    const s = summariseRatings([]);
    expect(s.count).toBe(0);
    expect(s.average).toBe(0);
    expect(s.averageLabel).toBe("0.0");
    expect(s.histogram).toEqual([0, 0, 0, 0, 0]);
  });

  it("averages and buckets ratings", () => {
    const s = summariseRatings([{ rating: 5 }, { rating: 4 }, { rating: 5 }]);
    expect(s.count).toBe(3);
    expect(s.average).toBeCloseTo(14 / 3, 5);
    expect(s.averageLabel).toBe("4.7");
    expect(s.histogram).toEqual([0, 0, 0, 1, 2]);
  });

  it("clamps out-of-range ratings into 1..5", () => {
    const s = summariseRatings([{ rating: 0 }, { rating: 9 }]);
    expect(s.histogram[0]).toBe(1); // 0 → 1★
    expect(s.histogram[4]).toBe(1); // 9 → 5★
  });
});

describe("stars", () => {
  it("renders filled/empty stars", () => {
    expect(stars(4)).toBe("★★★★☆");
    expect(stars(0)).toBe("☆☆☆☆☆");
    expect(stars(4.6)).toBe("★★★★★");
  });
});

describe("displayRating", () => {
  it("prefers live reviews when present", () => {
    const summary = summariseRatings([{ rating: 5 }]);
    expect(displayRating(3.0, summary)).toEqual({ value: 5, source: "reviews" });
  });
  it("falls back to the seeded rating", () => {
    const summary = summariseRatings([]);
    expect(displayRating(4.5, summary)).toEqual({ value: 4.5, source: "seeded" });
  });
});
