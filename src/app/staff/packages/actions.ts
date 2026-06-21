"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffContext } from "@/lib/staff/context";
import {
  computeInvoice,
  financialYear,
  formatInvoiceNumber,
  derivePrefix,
} from "@/lib/billing/gst";

const METHODS = ["upi", "cash", "card"];

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function toInt(raw: unknown, min: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= min ? n : min;
}
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/** Create or edit a package template (admin). */
export async function upsertTemplate(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const serviceId = String(formData.get("serviceId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!branch || !serviceId || !name) {
    redirect(`/staff/packages?branch=${branchId}&error=` + encodeURIComponent("Name and service are required."));
  }

  const row = {
    organization_id: branch!.organization_id,
    branch_id: branchId,
    name,
    service_id: serviceId,
    sessions: toInt(formData.get("sessions"), 1),
    price_paise: toPaise(formData.get("price")),
    validity_days: toInt(formData.get("validityDays"), 0),
  };

  const supabase = createClient();
  const id = String(formData.get("templateId") ?? "");
  if (id) {
    await supabase.from("package_templates").update(row).eq("id", id);
  } else {
    await supabase.from("package_templates").insert(row);
  }
  revalidatePath("/staff/packages");
  redirect(`/staff/packages?branch=${branchId}`);
}

/** Activate / deactivate a template (admin). */
export async function toggleTemplate(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff/packages");
  const id = String(formData.get("templateId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("package_templates").update({ is_active: active }).eq("id", id);
  revalidatePath("/staff/packages");
}

/**
 * Sell a package to a customer: issues a GST invoice (single-purpose voucher —
 * taxed at the service rate now) and grants the prepaid sessions.
 */
export async function sellPackage(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || ctx.memberships.length === 0) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const templateId = String(formData.get("templateId") ?? "");
  const method = String(formData.get("paymentMethod") ?? "");
  const phone = toE164(String(formData.get("phone") ?? ""));
  const back = `/staff/packages?branch=${branchId}`;
  if (!branch || !templateId || !METHODS.includes(method)) {
    redirect(`${back}&error=` + encodeURIComponent("Pick a package and payment method."));
  }
  if (!phone) {
    redirect(`${back}&error=` + encodeURIComponent("Enter the customer's mobile number."));
  }
  const orgId = branch!.organization_id;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/packages");

  const { data: tpl } = await supabase
    .from("package_templates")
    .select("id, name, service_id, sessions, price_paise, validity_days, services(name, gst_rate, hsn_sac)")
    .eq("id", templateId)
    .single();
  if (!tpl) redirect(`${back}&error=` + encodeURIComponent("Package not found."));
  const service = (tpl as unknown as { services: { name: string; gst_rate: number; hsn_sac: string | null } | null }).services;

  const { data: brow } = await supabase
    .from("branches")
    .select("name, gstin, invoice_prefix")
    .eq("id", branchId)
    .single();

  // Customer (create on first purchase) via the service-role client.
  const admin = createAdminClient();
  const { data: cust } = await admin
    .from("customers")
    .upsert({ organization_id: orgId, phone }, { onConflict: "organization_id,phone" })
    .select("id")
    .single();
  const customerId = cust?.id ?? null;
  if (!customerId) redirect(`${back}&error=` + encodeURIComponent("Could not save the customer."));

  const { lines, totals } = computeInvoice([
    {
      description: `Package: ${tpl!.name} (${tpl!.sessions}× ${service?.name ?? "service"})`,
      hsnSac: service?.hsn_sac ?? null,
      qty: 1,
      unitInclPaise: tpl!.price_paise,
      gstRatePct: Number(service?.gst_rate ?? 18),
      serviceId: tpl!.service_id,
    },
  ]);

  const { data: seq, error: seqErr } = await supabase.rpc("next_invoice_seq", { p_branch_id: branchId });
  if (seqErr || seq == null) {
    redirect(`${back}&error=` + encodeURIComponent("Could not allocate an invoice number."));
  }
  const prefix = brow?.invoice_prefix || derivePrefix(brow?.name ?? "INV");
  const number = formatInvoiceNumber(prefix, financialYear(), seq as number);

  const { data: invoice } = await supabase
    .from("invoices")
    .insert({
      organization_id: orgId,
      branch_id: branchId,
      number,
      customer_id: customerId,
      gstin: brow?.gstin ?? null,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
      status: "paid",
      payment_method: method,
      paid_at: new Date().toISOString(),
      created_by: user.id,
    })
    .select("id")
    .single();
  if (!invoice) redirect(`${back}&error=` + encodeURIComponent("Could not save the invoice."));

  await supabase.from("invoice_items").insert(
    lines.map((l) => ({
      invoice_id: invoice!.id,
      service_id: l.serviceId ?? null,
      description: l.description,
      hsn_sac: l.hsnSac,
      qty: l.qty,
      gst_rate: l.gstRatePct,
      taxable_paise: l.taxablePaise,
      tax_paise: l.taxPaise,
      line_total_paise: l.netInclPaise,
    })),
  );

  const expiresAt =
    tpl!.validity_days > 0
      ? new Date(Date.now() + tpl!.validity_days * 24 * 3600 * 1000).toISOString()
      : null;

  await supabase.from("customer_packages").insert({
    organization_id: orgId,
    branch_id: branchId,
    template_id: tpl!.id,
    customer_id: customerId,
    service_id: tpl!.service_id,
    name: tpl!.name,
    sessions_total: tpl!.sessions,
    sessions_used: 0,
    purchased_paise: tpl!.price_paise,
    invoice_id: invoice!.id,
    expires_at: expiresAt,
  });

  redirect(`/staff/invoice/${invoice!.id}`);
}
