"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  computeInvoice,
  financialYear,
  formatInvoiceNumber,
  derivePrefix,
} from "@/lib/billing/gst";
import { recordEarnings } from "@/lib/commissions/record";
import { redeemGiftCard } from "@/lib/giftcards/redeem";
import { resolveCoupon, recordCouponRedemption } from "@/lib/coupons/apply";
import { resolveMembershipDiscount } from "@/lib/memberships/apply";

const METHODS = ["upi", "cash", "card"];

type ProductLite = {
  id: string;
  name: string;
  hsn_sac: string | null;
  price_paise: number;
  gst_rate: number;
  track_stock: boolean;
};

function parseQty(raw: unknown): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/**
 * Record a walk-in retail sale (products only, no appointment) and issue a GST
 * invoice. Runs as the staff member (RLS scopes invoice + stock to their branch).
 */
export async function recordSale(formData: FormData): Promise<void> {
  const branchId = String(formData.get("branchId") ?? "");
  const method = String(formData.get("paymentMethod") ?? "");
  const interState = String(formData.get("interState") ?? "") === "true";
  const back = `/staff/sale?branch=${branchId}`;
  if (!branchId || !METHODS.includes(method)) {
    redirect(`${back}&error=` + encodeURIComponent("Pick a payment method."));
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/sale");

  const { data: branch } = await supabase
    .from("branches")
    .select("organization_id, name, gstin, invoice_prefix, upi_vpa")
    .eq("id", branchId)
    .single();
  if (!branch) redirect(`${back}&error=` + encodeURIComponent("Branch not found."));

  const { data: productRows } = await supabase
    .from("products")
    .select("id, name, hsn_sac, price_paise, gst_rate, track_stock")
    .eq("branch_id", branchId)
    .eq("is_active", true)
    .eq("is_retail", true);
  const sold = ((productRows ?? []) as ProductLite[])
    .map((p) => ({ p, qty: parseQty(formData.get(`product_qty_${p.id}`)) }))
    .filter((x) => x.qty > 0);
  if (sold.length === 0) {
    redirect(`${back}&error=` + encodeURIComponent("Add at least one product."));
  }

  // Optional customer capture by mobile (links the sale to a profile).
  let customerId: string | null = null;
  const phone = toE164(String(formData.get("phone") ?? ""));
  if (phone) {
    const admin = createAdminClient();
    const { data: cust } = await admin
      .from("customers")
      .upsert(
        { organization_id: branch!.organization_id, phone },
        { onConflict: "organization_id,phone" },
      )
      .select("id")
      .single();
    customerId = cust?.id ?? null;
  }

  const discountRupees = parseFloat(String(formData.get("discount") ?? "0"));
  const discountPaise = Number.isFinite(discountRupees) && discountRupees > 0 ? Math.round(discountRupees * 100) : 0;
  const tipRupees = parseFloat(String(formData.get("tip") ?? "0"));
  const tipPaise = Number.isFinite(tipRupees) && tipRupees > 0 ? Math.round(tipRupees * 100) : 0;
  const stylistId = String(formData.get("stylistId") ?? "").trim() || null;
  const giftCode = String(formData.get("giftCode") ?? "").trim();
  const couponCode = String(formData.get("couponCode") ?? "").trim();

  const items = sold.map(({ p, qty }) => ({
    description: p.name,
    hsnSac: p.hsn_sac,
    qty,
    unitInclPaise: p.price_paise,
    gstRatePct: Number(p.gst_rate),
    productId: p.id,
  }));

  // Resolve a coupon on the GST-inclusive subtotal; a bad code stops the sale.
  const subtotalInclPaise = items.reduce((s, it) => s + it.qty * it.unitInclPaise, 0);
  let couponId: string | null = null;
  let couponDiscountPaise = 0;
  if (couponCode) {
    const resolved = await resolveCoupon(supabase, {
      organizationId: branch!.organization_id,
      code: couponCode,
      subtotalInclPaise,
      customerId,
    });
    if (resolved && !resolved.ok) {
      redirect(`${back}&error=` + encodeURIComponent(resolved.reason));
    }
    if (resolved && resolved.ok) {
      couponId = resolved.couponId;
      couponDiscountPaise = resolved.discountPaise;
    }
  }

  // A walk-in retail sale is all products, so the membership benefit uses the
  // retail discount on the whole inclusive subtotal (folded in like a coupon).
  const membership = await resolveMembershipDiscount(supabase, {
    organizationId: branch!.organization_id,
    customerId,
    serviceInclPaise: 0,
    productInclPaise: subtotalInclPaise,
  });
  const membershipDiscountPaise = membership?.discountPaise ?? 0;

  const { lines, totals } = computeInvoice(
    items,
    discountPaise + couponDiscountPaise + membershipDiscountPaise,
    interState,
  );

  const { data: seq, error: seqErr } = await supabase.rpc("next_invoice_seq", { p_branch_id: branchId });
  if (seqErr || seq == null) {
    redirect(`${back}&error=` + encodeURIComponent("Could not allocate an invoice number."));
  }
  const prefix = branch!.invoice_prefix || derivePrefix(branch!.name ?? "INV");
  const number = formatInvoiceNumber(prefix, financialYear(), seq as number);

  const { data: invoice } = await supabase
    .from("invoices")
    .insert({
      organization_id: branch!.organization_id,
      branch_id: branchId,
      number,
      customer_id: customerId,
      appointment_id: null,
      gstin: branch!.gstin ?? null,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
      deposit_paise: 0,
      tip_paise: tipPaise,
      coupon_id: couponId,
      membership_id: membership?.membershipId ?? null,
      status: "paid",
      payment_method: method,
      paid_at: new Date().toISOString(),
      created_by: user.id,
    })
    .select("id")
    .single();
  if (!invoice) {
    redirect(`${back}&error=` + encodeURIComponent("Could not save the invoice."));
  }

  await supabase.from("invoice_items").insert(
    lines.map((l) => ({
      invoice_id: invoice!.id,
      product_id: l.productId ?? null,
      description: l.description,
      hsn_sac: l.hsnSac,
      qty: l.qty,
      gst_rate: l.gstRatePct,
      taxable_paise: l.taxablePaise,
      tax_paise: l.taxPaise,
      line_total_paise: l.netInclPaise,
    })),
  );

  for (const { p, qty } of sold) {
    if (p.track_stock) {
      await supabase.rpc("apply_stock_movement", {
        p_product_id: p.id,
        p_delta: -qty,
        p_reason: "sale",
        p_invoice_id: invoice!.id,
      });
    }
  }

  if (couponId) {
    await recordCouponRedemption(supabase, {
      couponId,
      organizationId: branch!.organization_id,
      invoiceId: invoice!.id,
      customerId,
      amountPaise: couponDiscountPaise,
    });
  }

  // Redeem a gift card as a tender (gift cards don't pay tips).
  if (giftCode) {
    const applied = await redeemGiftCard(supabase, {
      organizationId: branch!.organization_id,
      code: giftCode,
      duePaise: totals.totalPaise,
      invoiceId: invoice!.id,
    });
    if (applied) {
      await supabase
        .from("invoices")
        .update({ gift_card_id: applied.giftCardId, gift_card_paise: applied.appliedPaise })
        .eq("id", invoice!.id);
    }
  }

  // Retail commission + tip for the staff member who made the sale (if chosen).
  await recordEarnings(supabase, {
    organizationId: branch!.organization_id,
    branchId,
    stylistId,
    invoiceId: invoice!.id,
    serviceTaxablePaise: 0,
    productTaxablePaise: totals.subtotalPaise,
    tipPaise,
  });

  redirect(`/staff/invoice/${invoice!.id}`);
}
