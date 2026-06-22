// Franchise royalty / brand-fee math — pure functions, no I/O. Money is in paise.
// Royalty is a percentage of NET sales (ex-GST); the franchise fee is itself a
// taxable supply, so GST is added on top of (royalty + brand fee).

export type FeeBreakdown = {
  royaltyPaise: number;
  brandFeePaise: number;
  feeSubtotalPaise: number; // royalty + brand fee (ex-GST)
  gstPaise: number;
  totalPaise: number; // payable to HQ, incl. GST
};

/** Royalty due on a net-sales basis at a given percentage. */
export function royaltyPaise(basisPaise: number, pct: number): number {
  if (basisPaise <= 0 || pct <= 0) return 0;
  return Math.round((basisPaise * pct) / 100);
}

/**
 * Full statement breakdown: royalty on net sales + flat brand fee, then GST on the
 * sum. Returns every line in paise so a statement row can be built directly.
 */
export function feeBreakdown(
  basisPaise: number,
  royaltyPct: number,
  brandFeePaise: number,
  gstPct = 18,
): FeeBreakdown {
  const royalty = royaltyPaise(basisPaise, royaltyPct);
  const brand = Math.max(0, Math.round(brandFeePaise));
  const feeSubtotal = royalty + brand;
  const gst = Math.round((feeSubtotal * gstPct) / 100);
  return {
    royaltyPaise: royalty,
    brandFeePaise: brand,
    feeSubtotalPaise: feeSubtotal,
    gstPaise: gst,
    totalPaise: feeSubtotal + gst,
  };
}

/** Amount still owed to HQ on a statement (never negative). */
export function statementOutstandingPaise(s: { total_paise: number; amount_paid_paise: number }): number {
  return Math.max(0, s.total_paise - s.amount_paid_paise);
}
