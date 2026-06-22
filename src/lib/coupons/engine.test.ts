import { describe, it, expect } from "vitest";
import { couponDiscountPaise, evaluateCoupon, type Coupon, type CouponContext } from "@/lib/coupons/engine";

const now = new Date("2026-06-22T12:00:00+05:30");

const coupon = (o: Partial<Coupon> = {}): Coupon => ({
  kind: "percent", percent_off: 10, amount_off_paise: 0, max_discount_paise: 0,
  min_subtotal_paise: 0, starts_at: null, ends_at: null, usage_limit: 0,
  per_customer_limit: 0, is_active: true, ...o,
});

const ctx = (o: Partial<CouponContext> = {}): CouponContext => ({
  subtotalInclPaise: 100000, now, totalUsage: 0, customerUsage: 0, hasCustomer: true, ...o,
});

describe("couponDiscountPaise", () => {
  it("computes a percentage discount", () => {
    expect(couponDiscountPaise(coupon(), 100000)).toBe(10000);
  });
  it("caps a percentage discount", () => {
    expect(couponDiscountPaise(coupon({ percent_off: 50, max_discount_paise: 5000 }), 100000)).toBe(5000);
  });
  it("applies a flat amount, never exceeding the subtotal", () => {
    expect(couponDiscountPaise(coupon({ kind: "amount", amount_off_paise: 3000 }), 100000)).toBe(3000);
    expect(couponDiscountPaise(coupon({ kind: "amount", amount_off_paise: 999999 }), 100000)).toBe(100000);
  });
});

describe("evaluateCoupon", () => {
  it("accepts a valid coupon", () => {
    const r = evaluateCoupon(coupon(), ctx());
    expect(r).toEqual({ ok: true, discountPaise: 10000 });
  });
  it("rejects inactive / not-yet / expired windows", () => {
    expect(evaluateCoupon(coupon({ is_active: false }), ctx()).ok).toBe(false);
    expect(evaluateCoupon(coupon({ starts_at: "2026-07-01T00:00:00+05:30" }), ctx()).ok).toBe(false);
    expect(evaluateCoupon(coupon({ ends_at: "2026-01-01T00:00:00+05:30" }), ctx()).ok).toBe(false);
  });
  it("enforces minimum subtotal", () => {
    expect(evaluateCoupon(coupon({ min_subtotal_paise: 200000 }), ctx()).ok).toBe(false);
  });
  it("enforces total and per-customer usage limits", () => {
    expect(evaluateCoupon(coupon({ usage_limit: 5 }), ctx({ totalUsage: 5 })).ok).toBe(false);
    expect(evaluateCoupon(coupon({ per_customer_limit: 1 }), ctx({ customerUsage: 1 })).ok).toBe(false);
    // no customer → per-customer limit doesn't apply
    expect(evaluateCoupon(coupon({ per_customer_limit: 1 }), ctx({ customerUsage: 9, hasCustomer: false })).ok).toBe(true);
  });
  it("rejects when the discount rounds to nothing", () => {
    expect(evaluateCoupon(coupon({ kind: "amount", amount_off_paise: 0 }), ctx()).ok).toBe(false);
  });
});
