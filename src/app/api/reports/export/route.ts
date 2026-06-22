import { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { financialYear } from "@/lib/billing/gst";
import {
  type ItemRow,
  type InvoiceRow,
  salesRegisterCsv,
  gstr1Csv,
  hsnCsv,
} from "@/lib/reports/gst";
import {
  type TallyInvoice,
  type ZohoItemRow,
  tallyVouchersXml,
  zohoInvoicesCsv,
} from "@/lib/reports/accounting";

export const dynamic = "force-dynamic";

function istYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(d);
}

/** Start of the reporting window (IST) for 'month' (default) or 'fy'. */
function windowStart(period: string, now: Date): string {
  const ymd = istYmd(now);
  if (period === "fy") {
    const [y, m] = ymd.split("-").map(Number);
    const fyStartYear = m >= 4 ? y : y - 1; // FY begins 1 April
    return `${fyStartYear}-04-01T00:00:00+05:30`;
  }
  return `${ymd.slice(0, 7)}-01T00:00:00+05:30`;
}

export async function GET(req: NextRequest) {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  if (!ctx.isAdmin) return new Response("Forbidden", { status: 403 });

  const sp = req.nextUrl.searchParams;
  const branchParam = sp.get("branch") ?? ctx.branches[0]?.id ?? "";
  // "all" = consolidated across every branch the owner can see (chain export).
  const branchIds =
    branchParam === "all"
      ? ctx.branches.map((b) => b.id)
      : ctx.branches.filter((b) => b.id === branchParam).map((b) => b.id);
  if (branchIds.length === 0) {
    return new Response("Unknown branch", { status: 400 });
  }
  const period = sp.get("period") === "fy" ? "fy" : "month";
  const type = sp.get("type") ?? "register";
  const start = windowStart(period, new Date());

  const supabase = createClient();

  let body = "";
  let contentType = "text/csv; charset=utf-8";
  let ext = "csv";
  if (type === "register" || type === "tally") {
    const { data } = await supabase
      .from("invoices")
      .select("number, created_at, gstin, subtotal_paise, discount_paise, cgst_paise, sgst_paise, igst_paise, total_paise, payment_method, status, customers(name, phone)")
      .in("branch_id", branchIds)
      .eq("status", "paid")
      .gte("created_at", start)
      .order("created_at");
    const invoices = ((data ?? []) as unknown as (InvoiceRow & {
      status: string;
      customers: { name: string | null; phone: string } | null;
    })[]).map((i) => ({
      ...i,
      customerName: i.customers?.name ?? i.customers?.phone ?? "Walk-in",
    }));
    if (type === "tally") {
      const { data: org } = await supabase
        .from("organizations")
        .select("name")
        .eq("id", ctx.branches.find((b) => branchIds.includes(b.id))?.organization_id ?? "")
        .maybeSingle();
      const vouchers: TallyInvoice[] = invoices.map((i) => ({
        number: i.number,
        created_at: i.created_at,
        customerName: i.customerName,
        subtotal_paise: i.subtotal_paise,
        cgst_paise: i.cgst_paise,
        sgst_paise: i.sgst_paise,
        igst_paise: i.igst_paise,
        total_paise: i.total_paise,
      }));
      body = tallyVouchersXml(vouchers, org?.name ?? "SalonMS");
      contentType = "application/xml; charset=utf-8";
      ext = "xml";
    } else {
      body = salesRegisterCsv(invoices);
    }
  } else if (type === "zoho") {
    const { data } = await supabase
      .from("invoice_items")
      .select("description, hsn_sac, gst_rate, qty, taxable_paise, invoices!inner(branch_id, status, created_at, number, gstin, customers(name, phone))")
      .in("invoices.branch_id", branchIds)
      .eq("invoices.status", "paid")
      .gte("invoices.created_at", start);
    const rows: ZohoItemRow[] = ((data ?? []) as unknown as {
      description: string; hsn_sac: string | null; gst_rate: number; qty: number; taxable_paise: number;
      invoices: { number: string; created_at: string; gstin: string | null; customers: { name: string | null; phone: string } | null } | null;
    }[]).map((it) => ({
      number: it.invoices?.number ?? "",
      created_at: it.invoices?.created_at ?? new Date().toISOString(),
      customerName: it.invoices?.customers?.name ?? it.invoices?.customers?.phone ?? "Walk-in",
      gstin: it.invoices?.gstin ?? null,
      description: it.description,
      qty: it.qty,
      taxable_paise: it.taxable_paise,
      gst_rate: Number(it.gst_rate),
      hsn_sac: it.hsn_sac,
    }));
    body = zohoInvoicesCsv(rows);
  } else {
    // gstr1 / hsn both work off line items + the parent invoice's supply type.
    const { data } = await supabase
      .from("invoice_items")
      .select("hsn_sac, gst_rate, qty, taxable_paise, tax_paise, invoices!inner(branch_id, status, created_at, igst_paise)")
      .in("invoices.branch_id", branchIds)
      .eq("invoices.status", "paid")
      .gte("invoices.created_at", start);
    const items: ItemRow[] = ((data ?? []) as unknown as {
      hsn_sac: string | null; gst_rate: number; qty: number; taxable_paise: number; tax_paise: number;
      invoices: { igst_paise: number } | null;
    }[]).map((it) => ({
      hsn_sac: it.hsn_sac,
      gst_rate: Number(it.gst_rate),
      qty: it.qty,
      taxable_paise: it.taxable_paise,
      tax_paise: it.tax_paise,
      inter: (it.invoices?.igst_paise ?? 0) > 0,
    }));
    body = type === "hsn" ? hsnCsv(items) : gstr1Csv(items);
  }

  const label = period === "fy" ? `FY${financialYear()}` : istYmd(new Date()).slice(0, 7);
  const scope = branchParam === "all" ? "all-branches-" : "";
  const filename = `salonms-${scope}${type}-${label}.${ext}`;

  // CSV gets a UTF-8 BOM so Excel opens Unicode correctly; XML is sent as-is.
  const payload = ext === "csv" ? "﻿" + body : body;
  return new Response(payload, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
