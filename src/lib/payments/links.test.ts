import { describe, it, expect } from "vitest";
import {
  splitEqually,
  linksPaidPaise,
  linksOutstandingPaise,
  allLinksSettled,
  clampWays,
  type PaymentLinkState,
} from "@/lib/payments/links";

describe("splitEqually", () => {
  it("distributes every paise, remainder to the earliest shares", () => {
    expect(splitEqually(100000, 3)).toEqual([33334, 33333, 33333]);
    expect(splitEqually(100000, 3).reduce((a, b) => a + b, 0)).toBe(100000);
  });
  it("handles even splits and degenerate inputs", () => {
    expect(splitEqually(100000, 4)).toEqual([25000, 25000, 25000, 25000]);
    expect(splitEqually(100000, 0)).toEqual([100000]); // ways floored to 1
    expect(splitEqually(-5, 2)).toEqual([0, 0]);
  });
});

describe("links roll-ups", () => {
  const links: PaymentLinkState[] = [
    { amount_paise: 30000, status: "paid" },
    { amount_paise: 30000, status: "pending" },
    { amount_paise: 40000, status: "cancelled" },
  ];
  it("sums paid and outstanding correctly", () => {
    expect(linksPaidPaise(links)).toBe(30000);
    expect(linksOutstandingPaise(links)).toBe(30000);
  });
  it("settles only when no share is still pending", () => {
    expect(allLinksSettled(links)).toBe(false);
    expect(allLinksSettled([{ amount_paise: 1, status: "paid" }, { amount_paise: 1, status: "cancelled" }])).toBe(true);
    expect(allLinksSettled([])).toBe(false);
  });
});

describe("clampWays", () => {
  it("clamps to 1..10", () => {
    expect(clampWays("3")).toBe(3);
    expect(clampWays("0")).toBe(1);
    expect(clampWays("99")).toBe(10);
    expect(clampWays("abc")).toBe(1);
    expect(clampWays(null)).toBe(1);
  });
});
