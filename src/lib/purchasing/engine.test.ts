import { describe, it, expect } from "vitest";
import {
  lineOutstanding,
  isFullyReceived,
  hasAnyReceipt,
  receiptStatus,
  lineTotalInclPaise,
  exGstPaise,
  poTotals,
  outstandingPayablePaise,
} from "@/lib/purchasing/engine";

describe("line receipt helpers", () => {
  it("computes outstanding units and receipt flags", () => {
    expect(lineOutstanding({ qty_ordered: 10, qty_received: 4 })).toBe(6);
    expect(lineOutstanding({ qty_ordered: 10, qty_received: 12 })).toBe(0);
    expect(isFullyReceived([{ qty_ordered: 5, qty_received: 5 }])).toBe(true);
    expect(isFullyReceived([{ qty_ordered: 5, qty_received: 4 }])).toBe(false);
    expect(isFullyReceived([])).toBe(false);
    expect(hasAnyReceipt([{ qty_received: 0 }, { qty_received: 2 }])).toBe(true);
  });
});

describe("receiptStatus", () => {
  it("resolves ordered ⇄ partial ⇄ received", () => {
    expect(receiptStatus([{ qty_ordered: 5, qty_received: 0 }])).toBe("ordered");
    expect(receiptStatus([{ qty_ordered: 5, qty_received: 2 }])).toBe("partial");
    expect(receiptStatus([{ qty_ordered: 5, qty_received: 5 }])).toBe("received");
  });
});

describe("PO money math", () => {
  it("computes inclusive line totals and ex-GST values", () => {
    expect(lineTotalInclPaise({ qty_ordered: 10, unit_cost_paise: 38000 })).toBe(380000);
    expect(exGstPaise(118000, 18)).toBe(100000);
  });
  it("rolls a PO up into taxable / tax / total", () => {
    const t = poTotals([
      { qty_ordered: 10, unit_cost_paise: 38000, gst_rate: 18 },
      { qty_ordered: 10, unit_cost_paise: 38000, gst_rate: 18 },
    ]);
    expect(t.totalPaise).toBe(760000);
    expect(t.subtotalPaise + t.taxPaise).toBe(t.totalPaise);
  });
  it("computes outstanding payable, never negative", () => {
    expect(outstandingPayablePaise({ total_paise: 760000, amount_paid_paise: 100000 })).toBe(660000);
    expect(outstandingPayablePaise({ total_paise: 760000, amount_paid_paise: 999999 })).toBe(0);
  });
});
