import { describe, it, expect } from "vitest";
import {
  pairRedemptions,
  branchPositions,
  totalToSettlePaise,
  estimatePaisePerPoint,
  pointsValuePaise,
  type Redemption,
} from "@/lib/settlement/engine";

describe("pairRedemptions", () => {
  it("sums cross-branch redemptions into directed pairs, dropping noise", () => {
    const rows: Redemption[] = [
      { issuingBranchId: "A", redeemingBranchId: "B", amountPaise: 10000 },
      { issuingBranchId: "A", redeemingBranchId: "B", amountPaise: 5000 },
      { issuingBranchId: "A", redeemingBranchId: "A", amountPaise: 9999 }, // same branch — dropped
      { issuingBranchId: null, redeemingBranchId: "B", amountPaise: 9999 }, // missing — dropped
      { issuingBranchId: "B", redeemingBranchId: "A", amountPaise: -1 }, // non-positive — dropped
    ];
    const pairs = pairRedemptions(rows);
    expect(pairs).toEqual([{ issuingBranchId: "A", redeemingBranchId: "B", amountPaise: 15000 }]);
  });
});

describe("branchPositions", () => {
  it("computes receivable − payable per branch", () => {
    const pos = branchPositions([
      { issuingBranchId: "A", redeemingBranchId: "B", amountPaise: 15000 },
      { issuingBranchId: "B", redeemingBranchId: "A", amountPaise: 5000 },
    ]);
    const a = pos.find((p) => p.branchId === "A")!;
    const b = pos.find((p) => p.branchId === "B")!;
    expect(a.payablePaise).toBe(15000);
    expect(a.receivablePaise).toBe(5000);
    expect(a.netPaise).toBe(-10000);
    expect(b.netPaise).toBe(10000);
  });
});

describe("totals & loyalty liability", () => {
  it("sums the pairs to settle", () => {
    expect(totalToSettlePaise([{ issuingBranchId: "A", redeemingBranchId: "B", amountPaise: 15000 }])).toBe(15000);
  });
  it("derives ₹/point from active cash rewards, else null", () => {
    expect(estimatePaisePerPoint([
      { kind: "discount_amount", cost_points: 100, value: 10000 },
      { kind: "discount_amount", cost_points: 100, value: 20000 },
      { kind: "freebie", cost_points: 50, value: 99999 }, // ignored
    ])).toBeCloseTo(150, 5); // (10000+20000)/(100+100)
    expect(estimatePaisePerPoint([])).toBeNull();
    expect(estimatePaisePerPoint([{ kind: "freebie", cost_points: 50, value: 1 }])).toBeNull();
  });
  it("values a point balance", () => {
    expect(pointsValuePaise(200, 150)).toBe(30000);
  });
});
