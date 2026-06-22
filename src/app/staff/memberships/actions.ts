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
function toPct(raw: unknown): number {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) && n >= 0 ? Math.min(100, n) : 0;
}
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/** Create or edit a membership plan (admin). */
export async function upsertPlan(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const name = String(formData.get("name") ?? "").trim();
  const back = `/staff/memberships?branch=${branchId}`;
  if (!branch || !name) {
    redirect(`${back}&error=` + encodeURIComponent("A plan name is required."));
  }

  const row = {
    organization_id: branch!.organization_id,
    branch_id: branchId,
    name,
    price_paise: toPaise(formData.get("price")),
    duration_days: toInt(formData.get("durationDays"), 1),
    service_discount_pct: toPct(formData.get("serviceDiscount")),
    product_discount_pct: toPct(formData.get("productDiscount")),
    perks: String(formData.get("perks") ?? "").trim() || null,
    updated_at: new Date().toISOString(),
  };

  const supabase = createClient();
  const id = String(formData.get("planId") ?? "");
  if (id) {
    await supabase.from("membership_plans").update(row).eq("id", id);
  } else {
    await supabase.from("membership_plans").insert(row);
  }
  revalidatePath("/staff/memberships");
  redirect(`/staff/memberships?branch=${branchId}`);
}

/** Activate / deactivate a plan (admin). */
export async function togglePlan(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff/memberships");
  const id = String(formData.get("planId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("membership_plans").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/staff/memberships");
}

/**
 * Sell a membership to a customer: issues a GST invoice for the fee (taxed now —
 * the fee is a taxable supply of service) and grants the standing benefit until
 * expiry. The discount itself is applied automatically on future bills.
 */
export async function sellMembership(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || ctx.memberships.length === 0) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const planId = String(formData.get("planId") ?? "");
  const method = String(formData.get("paymentMethod") ?? "");
  const phone = toE164(String(formData.get("phone") ?? ""));
  const back = `/staff/memberships?branch=${branchId}`;
  if (!branch || !planId || !METHODS.includes(method)) {
    redirect(`${back}&error=` + encodeURIComponent("Pick a plan and payment method."));
  }
  if (!phone) {
    redirect(`${back}&error=` + encodeURIComponent("Enter the customer's mobile number."));
  }
  const orgId = branch!.organization_id;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/memberships");

  const { data: plan } = await supabase
    .from("membership_plans")
    .select("id, name, price_paise, duration_days, service_discount_pct, product_discount_pct, gst_rate, hsn_sac")
    .eq("id", planId)
    .single();
  if (!plan) redirect(`${back}&error=` + encodeURIComponent("Plan not found."));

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
      description: `Membership: ${plan!.name}`,
      hsnSac: plan!.hsn_sac ?? "999599",
      qty: 1,
      unitInclPaise: plan!.price_paise,
      gstRatePct: Number(plan!.gst_rate),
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
      description: l.description,
      hsn_sac: l.hsnSac,
      qty: l.qty,
      gst_rate: l.gstRatePct,
      taxable_paise: l.taxablePaise,
      tax_paise: l.taxPaise,
      line_total_paise: l.netInclPaise,
    })),
  );

  const expiresAt = new Date(Date.now() + Math.max(1, plan!.duration_days) * 24 * 3600 * 1000).toISOString();

  await supabase.from("customer_memberships").insert({
    organization_id: orgId,
    branch_id: branchId,
    plan_id: plan!.id,
    customer_id: customerId,
    name: plan!.name,
    service_discount_pct: plan!.service_discount_pct,
    product_discount_pct: plan!.product_discount_pct,
    price_paise: plan!.price_paise,
    invoice_id: invoice!.id,
    expires_at: expiresAt,
  });

  redirect(`/staff/invoice/${invoice!.id}`);
}
