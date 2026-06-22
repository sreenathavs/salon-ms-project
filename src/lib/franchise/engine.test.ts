import { describe, it, expect } from "vitest";
import { royaltyPaise, feeBreakdown, statementOutstandingPaise } from "@/lib/franchise/engine";

describe("royaltyPaise", () => {
  it("computes a percentage of net sales, guarding inputs", () => {
    expect(royaltyPaise(1000000, 6)).toBe(60000);
    expect(royaltyPaise(0, 6)).toBe(0);
    expect(royaltyPaise(1000000, 0)).toBe(0);
  });
});

describe("feeBreakdown", () => {
  it("adds GST on top of royalty + brand fee", () => {
    const b = feeBreakdown(1000000, 6, 50000, 18);
    expect(b.royaltyPaise).toBe(60000);
    expect(b.brandFeePaise).toBe(50000);
    expect(b.feeSubtotalPaise).toBe(110000);
    expect(b.gstPaise).toBe(19800);
    expect(b.totalPaise).toBe(129800);
  });
  it("defaults GST to 18%", () => {
    expect(feeBreakdown(0, 0, 100000).gstPaise).toBe(18000);
  });
});

describe("statementOutstandingPaise", () => {
  it("never goes negative", () => {
    expect(statementOutstandingPaise({ total_paise: 129800, amount_paid_paise: 29800 })).toBe(100000);
    expect(statementOutstandingPaise({ total_paise: 100, amount_paid_paise: 999 })).toBe(0);
  });
});
