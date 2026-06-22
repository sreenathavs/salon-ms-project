import { describe, it, expect } from "vitest";
import { summariseBranch, chainRollup, type ChainInvoice } from "@/lib/reports/chain";

const inv = (branch_id: string, total: number, cgst = 0, sgst = 0, igst = 0): ChainInvoice => ({
  branch_id, total_paise: total, cgst_paise: cgst, sgst_paise: sgst, igst_paise: igst,
});

describe("summariseBranch", () => {
  it("computes revenue, gst, bills and average ticket", () => {
    const s = summariseBranch("b1", "Banjara", [inv("b1", 118000, 9000, 9000), inv("b1", 59000, 4500, 4500)]);
    expect(s.revenue).toBe(177000);
    expect(s.gst).toBe(27000);
    expect(s.bills).toBe(2);
    expect(s.avgTicket).toBe(88500);
  });
  it("avoids divide-by-zero with no bills", () => {
    expect(summariseBranch("b1", "Banjara", []).avgTicket).toBe(0);
  });
});

describe("chainRollup", () => {
  it("rolls per-branch (incl. empty branches) and network totals, sorted by revenue", () => {
    const { perBranch, totals } = chainRollup(
      [inv("b1", 100000), inv("b2", 300000), inv("b2", 100000)],
      [{ id: "b1", name: "A" }, { id: "b2", name: "B" }, { id: "b3", name: "C" }],
    );
    expect(perBranch.map((p) => p.branchId)).toEqual(["b2", "b1", "b3"]); // revenue desc
    expect(perBranch.find((p) => p.branchId === "b3")!.bills).toBe(0);
    expect(totals.revenue).toBe(500000);
    expect(totals.bills).toBe(3);
    expect(totals.branches).toBe(3);
  });
});
