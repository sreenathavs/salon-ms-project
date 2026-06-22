"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { financialYear, formatInvoiceNumber, derivePrefix } from "@/lib/billing/gst";
import { poTotals, receiptStatus } from "@/lib/purchasing/engine";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function toInt(raw: unknown, min: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= min ? n : min;
}

type DraftLine = {
  product_id: string;
  description: string;
  hsn_sac: string | null;
  qty_ordered: number;
  unit_cost_paise: number;
  gst_rate: number;
};

/**
 * Raise a purchase order on a supplier (admin). Products are listed on the form;
 * any with qty > 0 become ordered lines. The PO is placed straight to 'ordered'.
 */
export async function createPurchaseOrder(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const supplierId = String(formData.get("supplierId") ?? "");
  const back = `/staff/purchase-orders?branch=${branchId}`;
  if (!branch || !supplierId) {
    redirect(`${back}&error=` + encodeURIComponent("Pick a supplier."));
  }
  const orgId = branch!.organization_id;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/purchase-orders");

  // Catalogue for this branch — qty/cost come in as product_qty_<id> / product_cost_<id>.
  const { data: prodRows } = await supabase
    .from("products")
    .select("id, name, hsn_sac, cost_paise, gst_rate")
    .eq("branch_id", branchId)
    .eq("is_active", true);
  const products = (prodRows ?? []) as {
    id: string; name: string; hsn_sac: string | null; cost_paise: number; gst_rate: number;
  }[];

  const lines: DraftLine[] = [];
  for (const p of products) {
    const qty = toInt(formData.get(`product_qty_${p.id}`), 0);
    if (qty <= 0) continue;
    const costRaw = formData.get(`product_cost_${p.id}`);
    const unitCost = toPaise(costRaw) || p.cost_paise;
    lines.push({
      product_id: p.id,
      description: p.name,
      hsn_sac: p.hsn_sac,
      qty_ordered: qty,
      unit_cost_paise: unitCost,
      gst_rate: Number(p.gst_rate),
    });
  }
  if (lines.length === 0) {
    redirect(`${back}&error=` + encodeURIComponent("Add a quantity to at least one product."));
  }

  const totals = poTotals(lines);

  const { data: seq, error: seqErr } = await supabase.rpc("next_po_seq", { p_branch_id: branchId });
  if (seqErr || seq == null) {
    redirect(`${back}&error=` + encodeURIComponent("Could not allocate a PO number."));
  }
  const { data: brow } = await supabase.from("branches").select("name, invoice_prefix").eq("id", branchId).single();
  const prefix = (brow?.invoice_prefix || derivePrefix(brow?.name ?? "INV")) + "-PO";
  const number = formatInvoiceNumber(prefix, financialYear(), seq as number);

  const expectedRaw = String(formData.get("expectedAt") ?? "").trim();
  const { data: po } = await supabase
    .from("purchase_orders")
    .insert({
      organization_id: orgId,
      branch_id: branchId,
      supplier_id: supplierId,
      number,
      status: "ordered",
      ordered_at: new Date().toISOString(),
      expected_at: expectedRaw || null,
      notes: String(formData.get("notes") ?? "").trim() || null,
      subtotal_paise: totals.subtotalPaise,
      tax_paise: totals.taxPaise,
      total_paise: totals.totalPaise,
      created_by: user.id,
    })
    .select("id")
    .single();
  if (!po) redirect(`${back}&error=` + encodeURIComponent("Could not save the purchase order."));

  await supabase.from("purchase_order_items").insert(
    lines.map((l) => ({
      purchase_order_id: po!.id,
      product_id: l.product_id,
      description: l.description,
      hsn_sac: l.hsn_sac,
      qty_ordered: l.qty_ordered,
      unit_cost_paise: l.unit_cost_paise,
      gst_rate: l.gst_rate,
    })),
  );

  revalidatePath("/staff/purchase-orders");
  redirect(`/staff/purchase-orders/${po!.id}`);
}

/**
 * Receive a delivery against a PO. Per-line received quantities post to the stock
 * ledger via apply_stock_movement (reason 'purchase'), refresh each product's last
 * cost, then the PO status is rolled forward (partial / received).
 */
export async function receivePurchaseOrder(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || ctx.memberships.length === 0) redirect("/staff");

  const poId = String(formData.get("poId") ?? "");
  if (!poId) return;
  const supabase = createClient();

  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, branch_id, number, status")
    .eq("id", poId)
    .maybeSingle();
  if (!po || po.status === "cancelled" || po.status === "received") {
    redirect(`/staff/purchase-orders/${poId}`);
  }

  const { data: itemRows } = await supabase
    .from("purchase_order_items")
    .select("id, product_id, description, qty_ordered, qty_received, unit_cost_paise")
    .eq("purchase_order_id", poId);
  const items = (itemRows ?? []) as {
    id: string; product_id: string | null; description: string;
    qty_ordered: number; qty_received: number; unit_cost_paise: number;
  }[];

  for (const it of items) {
    const outstanding = Math.max(0, it.qty_ordered - it.qty_received);
    const recv = Math.min(outstanding, toInt(formData.get(`recv_${it.id}`), 0));
    if (recv <= 0) continue;

    if (it.product_id) {
      await supabase.rpc("apply_stock_movement", {
        p_product_id: it.product_id,
        p_delta: recv,
        p_reason: "purchase",
        p_note: `PO ${po.number}`,
      });
      // Keep the product's last purchase cost in step with the PO.
      if (it.unit_cost_paise > 0) {
        await supabase.from("products").update({ cost_paise: it.unit_cost_paise }).eq("id", it.product_id);
      }
    }
    await supabase
      .from("purchase_order_items")
      .update({ qty_received: it.qty_received + recv })
      .eq("id", it.id);
  }

  // Re-read receipts to derive the new status.
  const { data: afterRows } = await supabase
    .from("purchase_order_items")
    .select("qty_ordered, qty_received")
    .eq("purchase_order_id", poId);
  const status = receiptStatus((afterRows ?? []) as { qty_ordered: number; qty_received: number }[]);
  await supabase
    .from("purchase_orders")
    .update({
      status,
      received_at: status === "received" ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", poId);

  revalidatePath("/staff/purchase-orders");
  redirect(`/staff/purchase-orders/${poId}`);
}

/** Record a payment to the supplier against a PO (admin). */
export async function payPurchaseOrder(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const poId = String(formData.get("poId") ?? "");
  if (!poId) return;
  const supabase = createClient();

  const { data: po } = await supabase
    .from("purchase_orders")
    .select("total_paise, amount_paid_paise")
    .eq("id", poId)
    .maybeSingle();
  if (!po) redirect(`/staff/purchase-orders/${poId}`);

  const full = String(formData.get("full") ?? "") === "true";
  const add = full ? Math.max(0, po!.total_paise - po!.amount_paid_paise) : toPaise(formData.get("amount"));
  if (add <= 0) redirect(`/staff/purchase-orders/${poId}`);

  await supabase
    .from("purchase_orders")
    .update({ amount_paid_paise: po!.amount_paid_paise + add, updated_at: new Date().toISOString() })
    .eq("id", poId);
  revalidatePath("/staff/purchase-orders");
  redirect(`/staff/purchase-orders/${poId}`);
}

/** Cancel a PO (admin). Only allowed before anything is received. */
export async function cancelPurchaseOrder(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const poId = String(formData.get("poId") ?? "");
  if (!poId) return;
  const supabase = createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("status")
    .eq("id", poId)
    .maybeSingle();
  if (po && (po.status === "draft" || po.status === "ordered")) {
    await supabase
      .from("purchase_orders")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", poId);
  }
  revalidatePath("/staff/purchase-orders");
  redirect(`/staff/purchase-orders/${poId}`);
}
