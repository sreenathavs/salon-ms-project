// Consolidated cross-branch reporting — pure functions, no I/O. Rolls a set of
// paid invoices (already RLS-scoped to the owner's branches) up into per-branch
// rows and network totals. Money is in paise.

export type ChainInvoice = {
  branch_id: string;
  total_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
};

export type BranchSummary = {
  branchId: string;
  name: string;
  revenue: number; // incl. GST
  gst: number;
  bills: number;
  avgTicket: number;
};

function gstOf(i: ChainInvoice): number {
  return i.cgst_paise + i.sgst_paise + i.igst_paise;
}

/** Summarise one branch's invoices into revenue / GST / bills / avg ticket. */
export function summariseBranch(branchId: string, name: string, invoices: ChainInvoice[]): BranchSummary {
  const revenue = invoices.reduce((s, i) => s + i.total_paise, 0);
  const gst = invoices.reduce((s, i) => s + gstOf(i), 0);
  const bills = invoices.length;
  return { branchId, name, revenue, gst, bills, avgTicket: bills > 0 ? Math.round(revenue / bills) : 0 };
}

/**
 * Roll invoices up per branch (one row per branch, including branches with no
 * sales) sorted by revenue desc, plus network totals across them all.
 */
export function chainRollup(
  invoices: ChainInvoice[],
  branches: { id: string; name: string }[],
): { perBranch: BranchSummary[]; totals: Omit<BranchSummary, "branchId" | "name"> & { branches: number } } {
  const byBranch = new Map<string, ChainInvoice[]>();
  for (const b of branches) byBranch.set(b.id, []);
  for (const inv of invoices) {
    const list = byBranch.get(inv.branch_id);
    if (list) list.push(inv);
  }

  const perBranch = branches
    .map((b) => summariseBranch(b.id, b.name, byBranch.get(b.id) ?? []))
    .sort((a, b) => b.revenue - a.revenue);

  const revenue = perBranch.reduce((s, r) => s + r.revenue, 0);
  const gst = perBranch.reduce((s, r) => s + r.gst, 0);
  const bills = perBranch.reduce((s, r) => s + r.bills, 0);

  return {
    perBranch,
    totals: { revenue, gst, bills, avgTicket: bills > 0 ? Math.round(revenue / bills) : 0, branches: branches.length },
  };
}
