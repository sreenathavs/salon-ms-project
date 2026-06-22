import { describe, it, expect } from "vitest";
import { stockStatus, needsReorder, inventoryValuePaise, marginPct } from "@/lib/inventory/engine";

describe("stockStatus", () => {
  it("classifies tracked stock levels", () => {
    expect(stockStatus({ track_stock: false, stock_qty: 0, low_stock_level: 5 })).toBe("untracked");
    expect(stockStatus({ track_stock: true, stock_qty: 0, low_stock_level: 5 })).toBe("out");
    expect(stockStatus({ track_stock: true, stock_qty: 5, low_stock_level: 5 })).toBe("low");
    expect(stockStatus({ track_stock: true, stock_qty: 6, low_stock_level: 5 })).toBe("ok");
  });
});

describe("needsReorder", () => {
  it("is true for low/out, false otherwise", () => {
    expect(needsReorder({ track_stock: true, stock_qty: 0, low_stock_level: 5 })).toBe(true);
    expect(needsReorder({ track_stock: true, stock_qty: 3, low_stock_level: 5 })).toBe(true);
    expect(needsReorder({ track_stock: true, stock_qty: 10, low_stock_level: 5 })).toBe(false);
    expect(needsReorder({ track_stock: false, stock_qty: 0, low_stock_level: 5 })).toBe(false);
  });
});

describe("inventoryValuePaise", () => {
  it("sums cost × on-hand for tracked products only", () => {
    expect(inventoryValuePaise([
      { track_stock: true, stock_qty: 3, cost_paise: 10000 },
      { track_stock: false, stock_qty: 99, cost_paise: 99999 },
      { track_stock: true, stock_qty: -2, cost_paise: 10000 }, // clamps negative
    ])).toBe(30000);
  });
});

describe("marginPct", () => {
  it("computes ex-GST gross margin", () => {
    // price ₹1180 incl, cost ₹708 incl, both @18% → ex-GST 1000 vs 600 → 40%
    expect(marginPct(118000, 70800, 18)).toBeCloseTo(40, 5);
  });
  it("returns null for unknown cost", () => {
    expect(marginPct(118000, 0, 18)).toBeNull();
  });
});
