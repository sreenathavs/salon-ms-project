// GST reporting aggregations + CSV — pure functions, no I/O. Money in paise.
// These power the owner reports and the GSTR/Tally-ready CSV exports. Intra-state
// supplies split tax into CGST+SGST (half each); inter-state is IGST.

/** Rupees with 2 decimals, no symbol/grouping — accounting/CSV friendly. */
export function rupees(paise: number): string {
  return (paise / 100).toFixed(2);
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a CSV (CRLF line endings, RFC-4180 quoting) from rows. */
export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Split a line's total tax into CGST/SGST/IGST given its supply type. */
function splitTax(taxPaise: number, inter: boolean): { cgst: number; sgst: number; igst: number } {
  if (inter) return { cgst: 0, sgst: 0, igst: taxPaise };
  const half = Math.round(taxPaise / 2);
  return { cgst: half, sgst: taxPaise - half, igst: 0 };
}

export type ItemRow = {
  hsn_sac: string | null;
  gst_rate: number;
  qty: number;
  taxable_paise: number;
  tax_paise: number;
  inter: boolean; // parent invoice is inter-state (IGST)
};

export type RateRow = { rate: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number };

/** GSTR-1 B2C(S)-style summary: taxable + tax grouped by GST rate. */
export function summaryByRate(items: ItemRow[]): RateRow[] {
  const map = new Map<number, RateRow>();
  for (const it of items) {
    const row = map.get(it.gst_rate) ?? { rate: it.gst_rate, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
    const t = splitTax(it.tax_paise, it.inter);
    row.taxablePaise += it.taxable_paise;
    row.cgstPaise += t.cgst;
    row.sgstPaise += t.sgst;
    row.igstPaise += t.igst;
    map.set(it.gst_rate, row);
  }
  return [...map.values()].sort((a, b) => a.rate - b.rate);
}

export type HsnRow = RateRow & { hsn: string; qty: number };

/** GSTR-1 table-12 HSN/SAC summary: qty + taxable + tax by (HSN, rate). */
export function summaryByHsn(items: ItemRow[]): HsnRow[] {
  const map = new Map<string, HsnRow>();
  for (const it of items) {
    const hsn = it.hsn_sac ?? "—";
    const key = `${hsn}|${it.gst_rate}`;
    const row = map.get(key) ?? { hsn, rate: it.gst_rate, qty: 0, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
    const t = splitTax(it.tax_paise, it.inter);
    row.qty += it.qty;
    row.taxablePaise += it.taxable_paise;
    row.cgstPaise += t.cgst;
    row.sgstPaise += t.sgst;
    row.igstPaise += t.igst;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => (a.hsn === b.hsn ? a.rate - b.rate : a.hsn.localeCompare(b.hsn)));
}

export type InvoiceRow = {
  number: string;
  created_at: string;
  customerName: string;
  gstin: string | null;
  subtotal_paise: number;
  discount_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  payment_method: string | null;
};

const istDate = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/** Sales / invoice register (one row per invoice) — Tally / Zoho import friendly. */
export function salesRegisterCsv(invoices: InvoiceRow[]): string {
  const header = ["Invoice No", "Date", "Customer", "GSTIN", "Taxable", "Discount", "CGST", "SGST", "IGST", "Total", "Payment"];
  const rows = invoices.map((i) => [
    i.number, istDate(i.created_at), i.customerName, i.gstin ?? "",
    rupees(i.subtotal_paise), rupees(i.discount_paise),
    rupees(i.cgst_paise), rupees(i.sgst_paise), rupees(i.igst_paise),
    rupees(i.total_paise), i.payment_method ?? "",
  ]);
  return toCsv([header, ...rows]);
}

/** GSTR-1 B2C(S) summary CSV (taxable + tax by rate). */
export function gstr1Csv(items: ItemRow[]): string {
  const header = ["GST Rate %", "Taxable Value", "CGST", "SGST", "IGST", "Total Tax"];
  const rows = summaryByRate(items).map((r) => [
    r.rate, rupees(r.taxablePaise), rupees(r.cgstPaise), rupees(r.sgstPaise), rupees(r.igstPaise),
    rupees(r.cgstPaise + r.sgstPaise + r.igstPaise),
  ]);
  return toCsv([header, ...rows]);
}

/** GSTR-1 HSN/SAC summary CSV. */
export function hsnCsv(items: ItemRow[]): string {
  const header = ["HSN/SAC", "GST Rate %", "Qty", "Taxable Value", "CGST", "SGST", "IGST"];
  const rows = summaryByHsn(items).map((r) => [
    r.hsn, r.rate, r.qty, rupees(r.taxablePaise), rupees(r.cgstPaise), rupees(r.sgstPaise), rupees(r.igstPaise),
  ]);
  return toCsv([header, ...rows]);
}
