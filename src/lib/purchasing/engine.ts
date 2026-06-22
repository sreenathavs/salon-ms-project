// Purchasing math — pure functions, no I/O (mirrors the gst / inventory engines).
// Money is in paise. PO line unit costs are stored GST-INCLUSIVE (landed cost),
// like products.cost_paise; tax is backed out here for the input-tax-credit view.

export type POStatus = "draft" | "ordered" | "partial" | "received" | "cancelled";

export type POLine = {
  qty_ordered: number;
  qty_received: number;
  unit_cost_paise: number; // GST-inclusive landed unit cost
  gst_rate: number;
};

/** Units still to be delivered on a line (never negative). */
export function lineOutstanding(l: { qty_ordered: number; qty_received: number }): number {
  return Math.max(0, l.qty_ordered - l.qty_received);
}

/** True once every line has been fully received. */
export function isFullyReceived(lines: { qty_ordered: number; qty_received: number }[]): boolean {
  return lines.length > 0 && lines.every((l) => l.qty_received >= l.qty_ordered);
}

/** Any units received at all (a partial delivery has started). */
export function hasAnyReceipt(lines: { qty_received: number }[]): boolean {
  return lines.some((l) => l.qty_received > 0);
}

/**
 * Status implied by the receipts once a PO has been placed. Cancelled/draft are
 * sticky (handled by the caller); this resolves ordered ⇄ partial ⇄ received.
 */
export function receiptStatus(
  lines: { qty_ordered: number; qty_received: number }[],
): "ordered" | "partial" | "received" {
  if (isFullyReceived(lines)) return "received";
  if (hasAnyReceipt(lines)) return "partial";
  return "ordered";
}

/** GST-inclusive ordered value of a single line. */
export function lineTotalInclPaise(l: { qty_ordered: number; unit_cost_paise: number }): number {
  return Math.max(0, l.qty_ordered) * Math.max(0, l.unit_cost_paise);
}

/** Ex-GST (taxable) portion of an inclusive amount, given the GST rate. */
export function exGstPaise(inclPaise: number, gstRatePct: number): number {
  return Math.round(inclPaise / (1 + gstRatePct / 100));
}

/**
 * Roll a PO's lines up into taxable value, input GST and inclusive total — all in
 * paise. Tax is the difference between the inclusive total and its ex-GST base.
 */
export function poTotals(
  lines: { qty_ordered: number; unit_cost_paise: number; gst_rate: number }[],
): {
  subtotalPaise: number;
  taxPaise: number;
  totalPaise: number;
} {
  let subtotal = 0;
  let total = 0;
  for (const l of lines) {
    const incl = lineTotalInclPaise(l);
    total += incl;
    subtotal += exGstPaise(incl, Number(l.gst_rate));
  }
  return { subtotalPaise: subtotal, taxPaise: total - subtotal, totalPaise: total };
}

/** Amount still owed to the supplier on a PO (never negative). */
export function outstandingPayablePaise(po: { total_paise: number; amount_paid_paise: number }): number {
  return Math.max(0, po.total_paise - po.amount_paid_paise);
}
