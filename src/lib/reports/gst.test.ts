import { describe, it, expect } from "vitest";
import {
  rupees,
  toCsv,
  summaryByRate,
  summaryByHsn,
  salesRegisterCsv,
  gstr1Csv,
  hsnCsv,
  type ItemRow,
  type InvoiceRow,
} from "@/lib/reports/gst";

const item = (o: Partial<ItemRow> = {}): ItemRow => ({
  hsn_sac: "999721", gst_rate: 18, qty: 1, taxable_paise: 100000, tax_paise: 18000, inter: false, ...o,
});

describe("rupees & toCsv", () => {
  it("formats paise to plain rupees", () => {
    expect(rupees(118000)).toBe("1180.00");
    expect(rupees(5)).toBe("0.05");
  });
  it("builds RFC-4180 CSV with CRLF and quoting", () => {
    expect(toCsv([["A", "B"], ["c,d", 'e"f']])).toBe('A,B\r\n"c,d","e""f"');
  });
});

describe("summaryByRate", () => {
  it("groups taxable + tax by rate, splitting intra/inter-state", () => {
    const rows = summaryByRate([item(), item({ taxable_paise: 50000, tax_paise: 9000 }), item({ gst_rate: 5, tax_paise: 5000, taxable_paise: 100000, inter: true })]);
    const r18 = rows.find((r) => r.rate === 18)!;
    expect(r18.taxablePaise).toBe(150000);
    expect(r18.cgstPaise).toBe(13500);
    expect(r18.sgstPaise).toBe(13500);
    expect(r18.igstPaise).toBe(0);
    const r5 = rows.find((r) => r.rate === 5)!;
    expect(r5.igstPaise).toBe(5000);
    expect(r5.cgstPaise).toBe(0);
  });
});

describe("summaryByHsn", () => {
  it("groups by (HSN, rate) with quantities", () => {
    const rows = summaryByHsn([item({ qty: 2 }), item({ qty: 3 })]);
    expect(rows).toHaveLength(1);
    expect(rows[0].hsn).toBe("999721");
    expect(rows[0].qty).toBe(5);
    expect(rows[0].taxablePaise).toBe(200000);
  });
});

describe("CSV builders", () => {
  const invoice: InvoiceRow = {
    number: "GLO/2026-27/0001", created_at: "2026-06-22T10:00:00+05:30", customerName: "Asha",
    gstin: null, subtotal_paise: 100000, discount_paise: 0, cgst_paise: 9000, sgst_paise: 9000,
    igst_paise: 0, total_paise: 118000, payment_method: "upi",
  };
  it("emits a sales register with a header row", () => {
    const csv = salesRegisterCsv([invoice]);
    expect(csv.split("\r\n")[0]).toContain("Invoice No");
    expect(csv).toContain("GLO/2026-27/0001");
    expect(csv).toContain("1180.00");
  });
  it("emits GSTR-1 and HSN summaries", () => {
    expect(gstr1Csv([item()]).split("\r\n")[0]).toContain("GST Rate %");
    expect(hsnCsv([item()]).split("\r\n")[0]).toContain("HSN/SAC");
  });
});
