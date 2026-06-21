// Inventory math — pure functions, no I/O (mirrors the gst / loyalty engines).
// Money is in paise. Retail prices are stored GST-INCLUSIVE, like services.

export type ProductStock = {
  track_stock: boolean;
  stock_qty: number;
  low_stock_level: number;
};

export type StockStatus = "ok" | "low" | "out" | "untracked";

/** Classify on-hand stock for alerts / badges. */
export function stockStatus(p: ProductStock): StockStatus {
  if (!p.track_stock) return "untracked";
  if (p.stock_qty <= 0) return "out";
  if (p.stock_qty <= p.low_stock_level) return "low";
  return "ok";
}

/** Items needing a re-order (out or at/below the low-stock threshold). */
export function needsReorder(p: ProductStock): boolean {
  const s = stockStatus(p);
  return s === "low" || s === "out";
}

/** Total inventory value at cost (sum of cost × on-hand), in paise. */
export function inventoryValuePaise(
  products: { track_stock: boolean; stock_qty: number; cost_paise: number }[],
): number {
  return products.reduce(
    (sum, p) => sum + (p.track_stock ? Math.max(0, p.stock_qty) * p.cost_paise : 0),
    0,
  );
}

/**
 * Gross margin on a GST-inclusive retail price vs an inclusive cost.
 * Margin is computed on the ex-GST (taxable) values so it isn't inflated by tax.
 * Returns a percentage (0 if price is zero), or null if cost is unknown.
 */
export function marginPct(pricePaiseIncl: number, costPaiseIncl: number, gstRatePct: number): number | null {
  if (costPaiseIncl <= 0) return null;
  const exGst = (incl: number) => incl / (1 + gstRatePct / 100);
  const priceEx = exGst(pricePaiseIncl);
  const costEx = exGst(costPaiseIncl);
  if (priceEx <= 0) return 0;
  return ((priceEx - costEx) / priceEx) * 100;
}
