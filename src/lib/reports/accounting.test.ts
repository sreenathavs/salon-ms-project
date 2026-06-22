import { describe, it, expect } from "vitest";
import {
  tallyVouchersXml,
  zohoInvoicesCsv,
  placeOfSupply,
  type TallyInvoice,
  type ZohoItemRow,
} from "@/lib/reports/accounting";

const tallyInv: TallyInvoice = {
  number: "GLO/2026-27/0001", created_at: "2026-06-22T10:00:00+05:30", customerName: "A & B",
  subtotal_paise: 100000, cgst_paise: 9000, sgst_paise: 9000, igst_paise: 0, total_paise: 118000,
};

describe("placeOfSupply", () => {
  it("maps a GSTIN's state code to a state name", () => {
    expect(placeOfSupply("36ABCDE1234F1Z5")).toBe("Telangana");
    expect(placeOfSupply("27AAAAA0000A1Z5")).toBe("Maharashtra");
    expect(placeOfSupply(null)).toBe("");
    expect(placeOfSupply("99XXXX")).toBe("");
  });
});

describe("tallyVouchersXml", () => {
  const xml = tallyVouchersXml([tallyInv], "Glow & Co.");
  it("wraps an Import Data → Vouchers envelope", () => {
    expect(xml).toContain("<TALLYREQUEST>Import Data</TALLYREQUEST>");
    expect(xml).toContain("<REPORTNAME>Vouchers</REPORTNAME>");
    expect(xml).toContain("<VOUCHERNUMBER>GLO/2026-27/0001</VOUCHERNUMBER>");
  });
  it("posts party debit (negative) against Sales + tax credits, balancing", () => {
    expect(xml).toContain("<AMOUNT>-1180.00</AMOUNT>"); // party Dr
    expect(xml).toContain("<AMOUNT>1000.00</AMOUNT>"); // Sales Cr
    expect(xml).toContain("<AMOUNT>90.00</AMOUNT>"); // CGST/SGST Cr (₹90 each)
    expect(xml).not.toContain("Output IGST"); // zero IGST line is skipped
  });
  it("XML-escapes ledger/customer names", () => {
    expect(xml).toContain("A &amp; B");
    expect(xml).toContain("<SVCURRENTCOMPANY>Glow &amp; Co.</SVCURRENTCOMPANY>");
  });
});

describe("zohoInvoicesCsv", () => {
  it("emits one line-item row with Zoho's columns and ex-GST unit price", () => {
    const rows: ZohoItemRow[] = [{
      number: "GLO/2026-27/0001", created_at: "2026-06-22T10:00:00+05:30", customerName: "Asha",
      gstin: "36ABCDE1234F1Z5", description: "Cut", qty: 2, taxable_paise: 200000, gst_rate: 18, hsn_sac: "999721",
    }];
    const csv = zohoInvoicesCsv(rows);
    const [header, body] = csv.split("\r\n");
    expect(header).toContain("Invoice Number");
    expect(header).toContain("Place of Supply");
    expect(body).toContain("Telangana");
    expect(body).toContain("business_gst");
    expect(body).toContain("1000.00"); // 200000 taxable / qty 2 = 1000.00 ex-GST unit
  });
});
