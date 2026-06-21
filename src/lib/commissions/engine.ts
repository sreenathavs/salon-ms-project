// Commission & tip math — pure functions, no I/O (mirrors the gst / inventory
// engines). Money is in paise. Commission is computed on the ex-GST (taxable),
// post-discount value of a line so it isn't inflated by tax or undercut fairness.

export type EarningKind = "service_commission" | "product_commission" | "tip";

/** A stylist's effective rate: their override, or the branch default if unset. */
export function effectiveRate(override: number | null | undefined, branchDefault: number): number {
  return override === null || override === undefined ? branchDefault : override;
}

/** Commission amount (paise) for a base value at a percentage rate. */
export function commissionPaise(basePaise: number, ratePct: number): number {
  if (basePaise <= 0 || ratePct <= 0) return 0;
  return Math.round((basePaise * ratePct) / 100);
}

export type EarningRow = { kind: EarningKind; amount_paise: number };

export type EarningSummary = {
  servicePaise: number;
  productPaise: number;
  tipsPaise: number;
  totalPaise: number;
};

/** Roll up a stylist's ledger rows into service / product / tip / total buckets. */
export function summariseEarnings(rows: EarningRow[]): EarningSummary {
  const s: EarningSummary = { servicePaise: 0, productPaise: 0, tipsPaise: 0, totalPaise: 0 };
  for (const r of rows) {
    if (r.kind === "service_commission") s.servicePaise += r.amount_paise;
    else if (r.kind === "product_commission") s.productPaise += r.amount_paise;
    else if (r.kind === "tip") s.tipsPaise += r.amount_paise;
    s.totalPaise += r.amount_paise;
  }
  return s;
}
