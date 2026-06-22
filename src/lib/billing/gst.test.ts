import { describe, it, expect } from "vitest";
import {
  computeInvoice,
  financialYear,
  formatInvoiceNumber,
  derivePrefix,
  formatINR,
} from "@/lib/billing/gst";

describe("computeInvoice", () => {
  it("backs GST out of a single inclusive line (intra-state → CGST+SGST)", () => {
    const { lines, totals } = computeInvoice([
      { description: "Cut", hsnSac: "999721", qty: 1, unitInclPaise: 118000, gstRatePct: 18 },
    ]);
    expect(totals.totalPaise).toBe(118000);
    expect(totals.subtotalPaise).toBe(100000);
    expect(totals.cgstPaise).toBe(9000);
    expect(totals.sgstPaise).toBe(9000);
    expect(totals.igstPaise).toBe(0);
    expect(totals.taxPaise).toBe(18000);
    expect(lines[0].grossInclPaise).toBe(118000);
  });

  it("splits inter-state supply into IGST only", () => {
    const { totals } = computeInvoice(
      [{ description: "Cut", hsnSac: null, qty: 1, unitInclPaise: 118000, gstRatePct: 18 }],
      0,
      true,
    );
    expect(totals.igstPaise).toBe(18000);
    expect(totals.cgstPaise).toBe(0);
    expect(totals.sgstPaise).toBe(0);
  });

  it("applies an inclusive discount and nets it into the taxable value", () => {
    const { totals } = computeInvoice(
      [{ description: "Cut", hsnSac: null, qty: 1, unitInclPaise: 118000, gstRatePct: 18 }],
      18000,
    );
    expect(totals.discountPaise).toBe(18000);
    expect(totals.totalPaise).toBe(100000);
    // total always equals subtotal + all taxes.
    expect(totals.subtotalPaise + totals.cgstPaise + totals.sgstPaise + totals.igstPaise).toBe(totals.totalPaise);
  });

  it("keeps total = subtotal + tax across multiple lines and quantities", () => {
    const { totals } = computeInvoice([
      { description: "Cut", hsnSac: null, qty: 2, unitInclPaise: 80000, gstRatePct: 18 },
      { description: "Serum", hsnSac: null, qty: 1, unitInclPaise: 120000, gstRatePct: 18 },
    ]);
    expect(totals.subtotalPaise + totals.taxPaise).toBe(totals.totalPaise);
    expect(totals.totalPaise).toBe(2 * 80000 + 120000);
  });

  it("caps the discount at the inclusive subtotal", () => {
    const { totals } = computeInvoice(
      [{ description: "Cut", hsnSac: null, qty: 1, unitInclPaise: 50000, gstRatePct: 18 }],
      999999,
    );
    expect(totals.discountPaise).toBe(50000);
    expect(totals.totalPaise).toBe(0);
  });
});

describe("financialYear", () => {
  it("rolls on 1 April (IST)", () => {
    expect(financialYear(new Date("2026-06-22T12:00:00+05:30"))).toBe("2026-27");
    expect(financialYear(new Date("2026-02-15T12:00:00+05:30"))).toBe("2025-26");
    expect(financialYear(new Date("2026-04-01T00:30:00+05:30"))).toBe("2026-27");
  });
});

describe("invoice number helpers", () => {
  it("zero-pads the sequence", () => {
    expect(formatInvoiceNumber("GLO", "2026-27", 1)).toBe("GLO/2026-27/0001");
    expect(formatInvoiceNumber("GLO", "2026-27", 1234)).toBe("GLO/2026-27/1234");
  });

  it("derives a 3-letter prefix, padding short names", () => {
    expect(derivePrefix("Glow & Co.")).toBe("GLO");
    expect(derivePrefix("AB")).toBe("ABX");
    expect(derivePrefix("")).toBe("INV");
  });
});

describe("formatINR", () => {
  it("formats paise as Indian-grouped rupees", () => {
    expect(formatINR(118000)).toBe("₹1,180.00");
    expect(formatINR(0)).toBe("₹0.00");
  });
});
