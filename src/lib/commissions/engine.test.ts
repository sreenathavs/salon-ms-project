import { describe, it, expect } from "vitest";
import { effectiveRate, commissionPaise, summariseEarnings } from "@/lib/commissions/engine";

describe("effectiveRate", () => {
  it("uses the override when set, else the branch default", () => {
    expect(effectiveRate(30, 20)).toBe(30);
    expect(effectiveRate(null, 20)).toBe(20);
    expect(effectiveRate(undefined, 20)).toBe(20);
    expect(effectiveRate(0, 20)).toBe(0); // explicit 0 override is honoured
  });
});

describe("commissionPaise", () => {
  it("computes commission, guarding non-positive inputs", () => {
    expect(commissionPaise(100000, 20)).toBe(20000);
    expect(commissionPaise(0, 20)).toBe(0);
    expect(commissionPaise(100000, 0)).toBe(0);
    expect(commissionPaise(12345, 10)).toBe(1235); // rounds
  });
});

describe("summariseEarnings", () => {
  it("buckets rows by kind and totals them", () => {
    const s = summariseEarnings([
      { kind: "service_commission", amount_paise: 5000 },
      { kind: "product_commission", amount_paise: 2000 },
      { kind: "tip", amount_paise: 1000 },
      { kind: "service_commission", amount_paise: 500 },
    ]);
    expect(s.servicePaise).toBe(5500);
    expect(s.productPaise).toBe(2000);
    expect(s.tipsPaise).toBe(1000);
    expect(s.totalPaise).toBe(8500);
  });
  it("is all-zero for no rows", () => {
    expect(summariseEarnings([])).toEqual({ servicePaise: 0, productPaise: 0, tipsPaise: 0, totalPaise: 0 });
  });
});
