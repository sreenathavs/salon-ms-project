// Pure reconciliation math for network-wide gift-card settlement & loyalty
// liability. No I/O — the action layer reads ledgers and feeds these.

/** One cross-branch gift-card redemption (positive amount). */
export type Redemption = {
  issuingBranchId: string | null;   // where the card was sold (owes)
  redeemingBranchId: string | null; // where it was spent (owed)
  amountPaise: number;
};

/** A directed amount one branch owes another for the period. */
export type SettlementPair = {
  issuingBranchId: string;
  redeemingBranchId: string;
  amountPaise: number;
};

/**
 * Sum cross-branch redemptions into directed pairs (issuer → redeemer). Same-branch
 * redemptions (issuer == redeemer) and rows missing a branch are dropped — only
 * money that actually crossed a branch boundary needs settling.
 */
export function pairRedemptions(rows: Redemption[]): SettlementPair[] {
  const acc = new Map<string, SettlementPair>();
  for (const r of rows) {
    if (!r.issuingBranchId || !r.redeemingBranchId) continue;
    if (r.issuingBranchId === r.redeemingBranchId) continue;
    if (r.amountPaise <= 0) continue;
    const key = `${r.issuingBranchId}>${r.redeemingBranchId}`;
    const cur = acc.get(key);
    if (cur) cur.amountPaise += r.amountPaise;
    else acc.set(key, { issuingBranchId: r.issuingBranchId, redeemingBranchId: r.redeemingBranchId, amountPaise: r.amountPaise });
  }
  return [...acc.values()];
}

/** Net per-branch position: receivable (owed to it) − payable (it owes). */
export type BranchPosition = {
  branchId: string;
  receivablePaise: number;
  payablePaise: number;
  netPaise: number;
};

export function branchPositions(pairs: SettlementPair[]): BranchPosition[] {
  const acc = new Map<string, BranchPosition>();
  const get = (id: string): BranchPosition => {
    let p = acc.get(id);
    if (!p) {
      p = { branchId: id, receivablePaise: 0, payablePaise: 0, netPaise: 0 };
      acc.set(id, p);
    }
    return p;
  };
  for (const pr of pairs) {
    get(pr.redeemingBranchId).receivablePaise += pr.amountPaise;
    get(pr.issuingBranchId).payablePaise += pr.amountPaise;
  }
  for (const p of acc.values()) p.netPaise = p.receivablePaise - p.payablePaise;
  return [...acc.values()];
}

export function totalToSettlePaise(pairs: SettlementPair[]): number {
  return pairs.reduce((s, p) => s + p.amountPaise, 0);
}

// ---------------------------------------------------------------------------
// Loyalty liability
// ---------------------------------------------------------------------------

/**
 * Representative ₹-value of one loyalty point, derived from the brand's active
 * cash-discount rewards (total ₹ off / total points cost). Returns null when there
 * are none — we don't invent a rate.
 */
export function estimatePaisePerPoint(
  rewards: { kind: string; cost_points: number; value: number }[],
): number | null {
  let points = 0;
  let paise = 0;
  for (const r of rewards) {
    if (r.kind !== "discount_amount" || r.cost_points <= 0 || r.value <= 0) continue;
    points += r.cost_points;
    paise += r.value;
  }
  return points > 0 ? paise / points : null;
}

export function pointsValuePaise(points: number, paisePerPoint: number): number {
  return Math.round(points * paisePerPoint);
}
