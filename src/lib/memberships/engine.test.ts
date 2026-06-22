import { describe, it, expect } from "vitest";
import {
  isActiveMembership,
  effectiveStatus,
  pctOffPaise,
  membershipDiscountPaise,
  benefitLabel,
  bestActiveMembership,
  type MembershipState,
} from "@/lib/memberships/engine";

const now = new Date("2026-06-22T12:00:00+05:30");
const mem = (o: Partial<MembershipState> = {}): MembershipState => ({
  service_discount_pct: 15, product_discount_pct: 10, status: "active", expires_at: null, ...o,
});

describe("isActiveMembership / effectiveStatus", () => {
  it("is active only when status active and unexpired", () => {
    expect(isActiveMembership(mem(), now)).toBe(true);
    expect(isActiveMembership(mem({ status: "cancelled" }), now)).toBe(false);
    expect(isActiveMembership(mem({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe(false);
  });
  it("surfaces expiry in the display status", () => {
    expect(effectiveStatus(mem({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe("expired");
    expect(effectiveStatus(mem({ status: "cancelled" }), now)).toBe("cancelled");
    expect(effectiveStatus(mem(), now)).toBe("active");
  });
});

describe("pctOffPaise & membershipDiscountPaise", () => {
  it("computes per-bucket discounts", () => {
    expect(pctOffPaise(100000, 15)).toBe(15000);
    expect(pctOffPaise(0, 15)).toBe(0);
    expect(membershipDiscountPaise(100000, 50000, { service_discount_pct: 15, product_discount_pct: 10 })).toBe(15000 + 5000);
  });
});

describe("benefitLabel", () => {
  it("describes the perks, with a fallback", () => {
    expect(benefitLabel({ service_discount_pct: 15, product_discount_pct: 10 })).toBe("15% off services · 10% off retail");
    expect(benefitLabel({ service_discount_pct: 0, product_discount_pct: 0 })).toBe("Member perks");
  });
});

describe("bestActiveMembership", () => {
  it("picks the highest service then product discount among active plans", () => {
    const best = bestActiveMembership([
      mem({ service_discount_pct: 10 }),
      mem({ service_discount_pct: 20, product_discount_pct: 5 }),
      mem({ service_discount_pct: 20, product_discount_pct: 15 }),
      mem({ service_discount_pct: 99, status: "expired" }),
    ], now);
    expect(best?.service_discount_pct).toBe(20);
    expect(best?.product_discount_pct).toBe(15);
  });
  it("returns null when none are active", () => {
    expect(bestActiveMembership([mem({ status: "cancelled" })], now)).toBeNull();
  });
});
