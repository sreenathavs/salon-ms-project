// Native accounting-software exports — pure builders, no I/O. Money in paise.
//   • Tally Prime: an XML "Vouchers" import (one balanced Sales voucher each).
//   • Zoho Books: an Invoices CSV (one row per line item) in Zoho's columns.
// Invoice arithmetic guarantee (see lib/billing/gst.ts): total = subtotal
// (taxable) + CGST + SGST + IGST, with any discount already netted into the
// taxable value — so a voucher balances as Party Dr = total against the
// Sales + tax credits.

import { rupees, toCsv } from "@/lib/reports/gst";

// --- Tally Prime ------------------------------------------------------------

export type TallyInvoice = {
  number: string;
  created_at: string;
  customerName: string;
  subtotal_paise: number; // taxable value (Sales ledger credit)
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number; // party (debtor) debit
};

export type LedgerNames = {
  sales: string;
  cgst: string;
  sgst: string;
  igst: string;
  cashParty: string; // used when an invoice has no named customer
};

export const DEFAULT_LEDGERS: LedgerNames = {
  sales: "Sales",
  cgst: "Output CGST",
  sgst: "Output SGST",
  igst: "Output IGST",
  cashParty: "Walk-in Customer",
};

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** IST date as Tally's YYYYMMDD. */
function tallyDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(new Date(iso)).replace(/-/g, "");
}

/** One ledger allocation line. Debit amounts are negative in Tally XML. */
function ledgerEntry(name: string, debit: boolean, paise: number): string {
  if (paise === 0) return "";
  const amount = (debit ? "-" : "") + rupees(paise);
  return (
    `    <ALLLEDGERENTRIES.LIST>\n` +
    `     <LEDGERNAME>${xmlEscape(name)}</LEDGERNAME>\n` +
    `     <ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>\n` +
    `     <AMOUNT>${amount}</AMOUNT>\n` +
    `    </ALLLEDGERENTRIES.LIST>\n`
  );
}

function voucher(inv: TallyInvoice, ledgers: LedgerNames): string {
  const party = inv.customerName.trim() || ledgers.cashParty;
  const date = tallyDate(inv.created_at);
  return (
    `   <TALLYMESSAGE xmlns:UDF="TallyUDF">\n` +
    `    <VOUCHER VCHTYPE="Sales" ACTION="Create" OBJVIEW="Invoice Voucher View">\n` +
    `     <DATE>${date}</DATE>\n` +
    `     <EFFECTIVEDATE>${date}</EFFECTIVEDATE>\n` +
    `     <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>\n` +
    `     <VOUCHERNUMBER>${xmlEscape(inv.number)}</VOUCHERNUMBER>\n` +
    `     <PARTYLEDGERNAME>${xmlEscape(party)}</PARTYLEDGERNAME>\n` +
    `     <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>\n` +
    ledgerEntry(party, true, inv.total_paise) +
    ledgerEntry(ledgers.sales, false, inv.subtotal_paise) +
    ledgerEntry(ledgers.cgst, false, inv.cgst_paise) +
    ledgerEntry(ledgers.sgst, false, inv.sgst_paise) +
    ledgerEntry(ledgers.igst, false, inv.igst_paise) +
    `    </VOUCHER>\n` +
    `   </TALLYMESSAGE>\n`
  );
}

/** A full Tally Prime "Import Data → Vouchers" XML payload. */
export function tallyVouchersXml(
  invoices: TallyInvoice[],
  company: string,
  ledgers: LedgerNames = DEFAULT_LEDGERS,
): string {
  return (
    `<ENVELOPE>\n` +
    ` <HEADER>\n` +
    `  <TALLYREQUEST>Import Data</TALLYREQUEST>\n` +
    ` </HEADER>\n` +
    ` <BODY>\n` +
    `  <IMPORTDATA>\n` +
    `   <REQUESTDESC>\n` +
    `    <REPORTNAME>Vouchers</REPORTNAME>\n` +
    `    <STATICVARIABLES>\n` +
    `     <SVCURRENTCOMPANY>${xmlEscape(company)}</SVCURRENTCOMPANY>\n` +
    `    </STATICVARIABLES>\n` +
    `   </REQUESTDESC>\n` +
    `   <REQUESTDATA>\n` +
    invoices.map((i) => voucher(i, ledgers)).join("") +
    `   </REQUESTDATA>\n` +
    `  </IMPORTDATA>\n` +
    ` </BODY>\n` +
    `</ENVELOPE>\n`
  );
}

// --- Zoho Books -------------------------------------------------------------

/** GST state codes (first two digits of a GSTIN) → state name, for Zoho's
 *  "Place of Supply". Covers all current Indian states & UTs. */
export const GST_STATE_BY_CODE: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
  "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
  "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
  "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra", "28": "Andhra Pradesh",
  "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu",
  "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh",
  "38": "Ladakh",
};

export function placeOfSupply(gstin: string | null): string {
  if (!gstin || gstin.length < 2) return "";
  return GST_STATE_BY_CODE[gstin.slice(0, 2)] ?? "";
}

export type ZohoItemRow = {
  number: string;
  created_at: string;
  customerName: string;
  gstin: string | null;
  description: string;
  qty: number;
  taxable_paise: number; // line taxable value (ex-GST), after discount
  gst_rate: number;
  hsn_sac: string | null;
};

const istYmd = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(iso));

/**
 * Zoho Books "Invoices" import CSV — one row per line item, grouped by invoice
 * number. Item Price is the GST-**exclusive** unit rate (taxable ÷ qty) with the
 * GST rate alongside, so Zoho re-applies tax to the same totals we billed.
 */
export function zohoInvoicesCsv(rows: ZohoItemRow[]): string {
  const header = [
    "Invoice Number", "Invoice Date", "Customer Name", "GST Treatment", "GSTIN",
    "Place of Supply", "Item Name", "HSN/SAC", "Quantity", "Item Price", "Item Tax %",
  ];
  const body = rows.map((r) => {
    const qty = r.qty > 0 ? r.qty : 1;
    const unitExcl = Math.round(r.taxable_paise / qty);
    return [
      r.number,
      istYmd(r.created_at),
      r.customerName,
      r.gstin ? "business_gst" : "consumer",
      r.gstin ?? "",
      placeOfSupply(r.gstin),
      r.description,
      r.hsn_sac ?? "",
      r.qty,
      rupees(unitExcl),
      r.gst_rate,
    ];
  });
  return toCsv([header, ...body]);
}
