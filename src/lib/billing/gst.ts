// GST billing math — pure functions, no I/O (mirrors the loyalty engine style).
// Money is in paise (integers). Salon service prices are stored GST-INCLUSIVE
// (the all-in price the customer sees), so tax is backed out of the total.
//
// Place of supply for an in-salon service is the branch's own state, so the
// default split is intra-state: CGST + SGST at half the rate each. Pass
// interState=true for the rare IGST case.

export type LineInput = {
  description: string;
  hsnSac: string | null;
  qty: number;
  /** GST-inclusive unit price (paise). */
  unitInclPaise: number;
  /** GST rate as a percent, e.g. 18 for 18%. */
  gstRatePct: number;
  serviceId?: string | null;
  productId?: string | null;
};

export type LineComputed = LineInput & {
  grossInclPaise: number; // qty * unit, before discount
  netInclPaise: number; // after the line's share of any invoice discount
  taxablePaise: number; // ex-GST value
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
};

export type InvoiceTotals = {
  subtotalPaise: number; // taxable value (ex-GST), after discount
  discountPaise: number; // discount applied (on the inclusive amount)
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  totalPaise: number; // amount payable (incl. GST), after discount
};

/** Back out GST from a GST-inclusive amount. */
function splitInclusive(inclPaise: number, ratePct: number, interState: boolean) {
  const taxable = Math.round(inclPaise / (1 + ratePct / 100));
  const tax = inclPaise - taxable;
  if (interState) {
    return { taxablePaise: taxable, cgstPaise: 0, sgstPaise: 0, igstPaise: tax, taxPaise: tax };
  }
  const half = Math.round(tax / 2);
  // Give any odd paise to SGST so cgst + sgst === tax exactly.
  return { taxablePaise: taxable, cgstPaise: half, sgstPaise: tax - half, igstPaise: 0, taxPaise: tax };
}

/**
 * Compute a full invoice from line items and an optional discount on the
 * inclusive subtotal. The discount is allocated across lines in proportion to
 * each line's gross, with any rounding remainder going to the last line, so the
 * per-line splits always sum to the invoice totals.
 */
export function computeInvoice(
  items: LineInput[],
  discountPaise = 0,
  interState = false,
): { lines: LineComputed[]; totals: InvoiceTotals } {
  const grosses = items.map((it) => Math.max(0, Math.round(it.qty * it.unitInclPaise)));
  const subtotalIncl = grosses.reduce((a, b) => a + b, 0);
  const discount = Math.min(Math.max(0, Math.round(discountPaise)), subtotalIncl);

  // Allocate the discount across lines (largest-remainder-free: fix last line).
  let allocated = 0;
  const lineDiscounts = grosses.map((g, i) => {
    if (i === grosses.length - 1) return discount - allocated;
    const d = subtotalIncl > 0 ? Math.round((discount * g) / subtotalIncl) : 0;
    allocated += d;
    return d;
  });

  const lines: LineComputed[] = items.map((it, i) => {
    const grossIncl = grosses[i];
    const netIncl = grossIncl - lineDiscounts[i];
    const s = splitInclusive(netIncl, it.gstRatePct, interState);
    return {
      ...it,
      grossInclPaise: grossIncl,
      netInclPaise: netIncl,
      taxablePaise: s.taxablePaise,
      cgstPaise: s.cgstPaise,
      sgstPaise: s.sgstPaise,
      igstPaise: s.igstPaise,
      taxPaise: s.taxPaise,
    };
  });

  const totals: InvoiceTotals = {
    subtotalPaise: lines.reduce((a, l) => a + l.taxablePaise, 0),
    discountPaise: discount,
    cgstPaise: lines.reduce((a, l) => a + l.cgstPaise, 0),
    sgstPaise: lines.reduce((a, l) => a + l.sgstPaise, 0),
    igstPaise: lines.reduce((a, l) => a + l.igstPaise, 0),
    taxPaise: lines.reduce((a, l) => a + l.taxPaise, 0),
    totalPaise: lines.reduce((a, l) => a + l.netInclPaise, 0),
  };
  return { lines, totals };
}

/** Indian financial year label for a date, e.g. "2026-27" (FY starts 1 April). */
export function financialYear(d: Date = new Date()): string {
  // Use IST so the FY boundary is correct for Indian businesses.
  const ist = new Date(d.toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  const y = ist.getFullYear();
  const startYear = ist.getMonth() >= 3 ? y : y - 1; // Jan–Mar belongs to the prior FY
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/** GST invoice number, e.g. "GLO/2026-27/0001". */
export function formatInvoiceNumber(prefix: string, fy: string, seq: number): string {
  return `${prefix}/${fy}/${String(seq).padStart(4, "0")}`;
}

/** Fallback invoice prefix derived from a branch/brand name (3 upper letters). */
export function derivePrefix(name: string): string {
  const letters = name.replace(/[^a-zA-Z]/g, "").toUpperCase();
  return (letters.slice(0, 3) || "INV").padEnd(3, "X");
}

/** ₹ formatting from paise, Indian grouping. */
export function formatINR(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
