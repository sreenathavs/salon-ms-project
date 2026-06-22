"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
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
import { createPaymentLinks } from "@/lib/payments/createLinks";
import { clampWays } from "@/lib/payments/links";
import { isUsable, statusAfterConsume } from "@/lib/packages/engine";
import { loadPricingRules } from "@/lib/pricing/load";
import { priceForSlot } from "@/lib/pricing/dynamic";

const METHODS = ["upi", "cash", "card"];

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

type ProductLite = {
  id: string;
  name: string;
  hsn_sac: string | null;
  price_paise: number;
  gst_rate: number;
  track_stock: boolean;
  stock_qty: number;
};

function parseQty(raw: unknown): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Issue a GST invoice for an appointment and mark it paid + completed. Runs as
 * the staff member (RLS scopes it to their branch). The invoice number comes
 * from an atomic SECURITY DEFINER sequence so numbering is gap-controlled and
 * authorised per branch.
 */
export async function issueInvoice(formData: FormData): Promise<void> {
  const appointmentId = String(formData.get("appointmentId") ?? "");
  const method = String(formData.get("paymentMethod") ?? "");
  const interState = String(formData.get("interState") ?? "") === "true";
  const discountRupees = parseFloat(String(formData.get("discount") ?? "0"));
  const discountPaise = Number.isFinite(discountRupees) && discountRupees > 0
    ? Math.round(discountRupees * 100)
    : 0;
  const tipPaise = toPaise(formData.get("tip"));
  const formStylistId = String(formData.get("stylistId") ?? "").trim() || null;
  const giftCode = String(formData.get("giftCode") ?? "").trim();
  const couponCode = String(formData.get("couponCode") ?? "").trim();
  const usePackageId = String(formData.get("usePackageId") ?? "").trim();
  // "link" = issue the bill unpaid and collect via shareable links (optionally split).
  const isLink = method === "link";
  const splitWays = clampWays(formData.get("splitWays"));
  if (!appointmentId || !(METHODS.includes(method) || isLink)) {
    redirect(`/staff/checkout/${appointmentId}?error=` + encodeURIComponent("Pick a payment method."));
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/calendar");

  // Don't double-invoice.
  const { data: existing } = await supabase
    .from("invoices")
    .select("id")
    .eq("appointment_id", appointmentId)
    .maybeSingle();
  if (existing) redirect(`/staff/invoice/${existing.id}`);

  const { data: appt } = await supabase
    .from("appointments")
    .select("id, organization_id, branch_id, customer_id, service_id, stylist_id, starts_at")
    .eq("id", appointmentId)
    .single();
  if (!appt) redirect("/staff/calendar?error=" + encodeURIComponent("Appointment not found."));

  const { data: service } = await supabase
    .from("services")
    .select("id, name, price_paise, gst_rate, hsn_sac")
    .eq("id", appt!.service_id)
    .single();
  if (!service) redirect(`/staff/checkout/${appointmentId}?error=` + encodeURIComponent("Service not found."));

  const { data: branch } = await supabase
    .from("branches")
    .select("name, gstin, invoice_prefix, upi_vpa")
    .eq("id", appt!.branch_id)
    .single();

  // Retail products added to the bill (qty entered per product on the form).
  const { data: productRows } = await supabase
    .from("products")
    .select("id, name, hsn_sac, price_paise, gst_rate, track_stock, stock_qty")
    .eq("branch_id", appt!.branch_id)
    .eq("is_active", true)
    .eq("is_retail", true);
  const soldProducts = ((productRows ?? []) as ProductLite[])
    .map((p) => ({ p, qty: parseQty(formData.get(`product_qty_${p.id}`)) }))
    .filter((x) => x.qty > 0);

  // Credit any deposit already collected for this booking against the bill.
  const { data: deposit } = await supabase
    .from("payments")
    .select("amount_paise")
    .eq("appointment_id", appointmentId)
    .eq("purpose", "deposit")
    .eq("state", "paid")
    .maybeSingle();
  const depositPaise = deposit?.amount_paise ?? 0;

  // Redeem a prepaid package session for this service? Validate it belongs to the
  // customer and covers this service; the service line is then billed at ₹0 (it
  // was taxed when the package was sold — a single-purpose voucher).
  let packageApplied: { id: string; sessions_total: number; sessions_used: number } | null = null;
  if (usePackageId) {
    const { data: pkg } = await supabase
      .from("customer_packages")
      .select("id, sessions_total, sessions_used, status, expires_at, service_id, customer_id")
      .eq("id", usePackageId)
      .maybeSingle();
    if (
      pkg &&
      pkg.customer_id === appt!.customer_id &&
      pkg.service_id === appt!.service_id &&
      isUsable(pkg)
    ) {
      packageApplied = { id: pkg.id, sessions_total: pkg.sessions_total, sessions_used: pkg.sessions_used };
    }
  }

  // Dynamic pricing: adjust the service's GST-inclusive rate for this slot's
  // weekday/hour (peak up, off-peak down). Computed at the booked slot time so it
  // matches the quote the customer saw. Packages bill the service at ₹0 (untouched).
  const pricingRules = await loadPricingRules(supabase, appt!.branch_id);
  const slotPrice = priceForSlot(service!.price_paise, appt!.starts_at, pricingRules);
  const serviceUnitPaise = packageApplied ? 0 : slotPrice.pricePaise;

  const items = [
    {
      description: packageApplied ? `${service!.name} (package)` : service!.name,
      hsnSac: service!.hsn_sac,
      qty: 1,
      unitInclPaise: serviceUnitPaise,
      gstRatePct: Number(service!.gst_rate),
      serviceId: service!.id,
    },
    ...soldProducts.map(({ p, qty }) => ({
      description: p.name,
      hsnSac: p.hsn_sac,
      qty,
      unitInclPaise: p.price_paise,
      gstRatePct: Number(p.gst_rate),
      productId: p.id,
    })),
  ];

  // Resolve a coupon (if any) on the GST-inclusive subtotal; fold it into the
  // invoice discount. A bad/expired code stops checkout with a clear message.
  const subtotalInclPaise = items.reduce((s, it) => s + it.qty * it.unitInclPaise, 0);
  let couponId: string | null = null;
  let couponDiscountPaise = 0;
  if (couponCode) {
    const resolved = await resolveCoupon(supabase, {
      organizationId: appt!.organization_id,
      code: couponCode,
      subtotalInclPaise,
      customerId: appt!.customer_id,
    });
    if (resolved && !resolved.ok) {
      redirect(`/staff/checkout/${appointmentId}?error=` + encodeURIComponent(resolved.reason));
    }
    if (resolved && resolved.ok) {
      couponId = resolved.couponId;
      couponDiscountPaise = resolved.discountPaise;
    }
  }

  // Apply the customer's standing membership benefit automatically (a discount on
  // the inclusive subtotals, folded into the pool like a coupon). Service line is
  // index 0; the rest are retail products.
  const serviceInclPaise = items[0] ? items[0].qty * items[0].unitInclPaise : 0;
  const productInclPaise = subtotalInclPaise - serviceInclPaise;
  const membership = await resolveMembershipDiscount(supabase, {
    organizationId: appt!.organization_id,
    customerId: appt!.customer_id,
    serviceInclPaise,
    productInclPaise,
  });
  const membershipDiscountPaise = membership?.discountPaise ?? 0;

  const { lines, totals } = computeInvoice(
    items,
    discountPaise + couponDiscountPaise + membershipDiscountPaise,
    interState,
  );

  // Atomic, authorised invoice number.
  const { data: seq, error: seqErr } = await supabase.rpc("next_invoice_seq", {
    p_branch_id: appt!.branch_id,
  });
  if (seqErr || seq == null) {
    redirect(`/staff/checkout/${appointmentId}?error=` + encodeURIComponent("Could not allocate an invoice number."));
  }
  const prefix = branch?.invoice_prefix || derivePrefix(branch?.name ?? "INV");
  const number = formatInvoiceNumber(prefix, financialYear(), seq as number);

  const { data: invoice } = await supabase
    .from("invoices")
    .insert({
      organization_id: appt!.organization_id,
      branch_id: appt!.branch_id,
      number,
      customer_id: appt!.customer_id,
      appointment_id: appt!.id,
      gstin: branch?.gstin ?? null,
      subtotal_paise: totals.subtotalPaise,
      discount_paise: totals.discountPaise,
      cgst_paise: totals.cgstPaise,
      sgst_paise: totals.sgstPaise,
      igst_paise: totals.igstPaise,
      total_paise: totals.totalPaise,
      deposit_paise: depositPaise,
      tip_paise: tipPaise,
      coupon_id: couponId,
      membership_id: membership?.membershipId ?? null,
      status: isLink ? "unpaid" : "paid",
      payment_method: isLink ? null : method,
      paid_at: isLink ? null : new Date().toISOString(),
      created_by: user.id,
    })
    .select("id")
    .single();
  if (!invoice) {
    redirect(`/staff/checkout/${appointmentId}?error=` + encodeURIComponent("Could not save the invoice."));
  }

  await supabase.from("invoice_items").insert(
    lines.map((l) => ({
      invoice_id: invoice!.id,
      service_id: l.serviceId ?? null,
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

  // Draw down stock for each retail product sold (atomic + audited per line).
  for (const { p, qty } of soldProducts) {
    if (p.track_stock) {
      await supabase.rpc("apply_stock_movement", {
        p_product_id: p.id,
        p_delta: -qty,
        p_reason: "sale",
        p_invoice_id: invoice!.id,
      });
    }
  }

  // Consume a package session (the service was billed at ₹0 above).
  if (packageApplied) {
    await supabase
      .from("customer_packages")
      .update({
        sessions_used: packageApplied.sessions_used + 1,
        status: statusAfterConsume(packageApplied),
      })
      .eq("id", packageApplied.id);
    await supabase.from("package_redemptions").insert({
      customer_package_id: packageApplied.id,
      organization_id: appt!.organization_id,
      invoice_id: invoice!.id,
      appointment_id: appt!.id,
    });
  }

  // Record the coupon use (drives usage limits).
  if (couponId) {
    await recordCouponRedemption(supabase, {
      couponId,
      organizationId: appt!.organization_id,
      invoiceId: invoice!.id,
      customerId: appt!.customer_id,
      amountPaise: couponDiscountPaise,
    });
  }

  // Redeem a gift card as a tender against the balance after any deposit (gift
  // cards don't pay tips). Stamps the invoice with the amount applied.
  let giftCardPaise = 0;
  if (giftCode) {
    const duePaise = Math.max(0, totals.totalPaise - depositPaise);
    const applied = await redeemGiftCard(supabase, {
      organizationId: appt!.organization_id,
      code: giftCode,
      duePaise,
      invoiceId: invoice!.id,
    });
    if (applied) {
      giftCardPaise = applied.appliedPaise;
      await supabase
        .from("invoices")
        .update({ gift_card_id: applied.giftCardId, gift_card_paise: applied.appliedPaise })
        .eq("id", invoice!.id);
    }
  }

  // Pay-by-link / split-the-bill: collect the balance after deposit + gift card
  // through shareable links. If nothing's left to collect, settle straight away.
  if (isLink) {
    const balanceDuePaise = Math.max(0, totals.totalPaise - depositPaise - giftCardPaise);
    if (balanceDuePaise <= 0) {
      await supabase
        .from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", invoice!.id);
    } else {
      await createPaymentLinks(supabase, {
        organizationId: appt!.organization_id,
        branchId: appt!.branch_id,
        invoiceId: invoice!.id,
        customerId: appt!.customer_id,
        amountPaise: balanceDuePaise,
        ways: splitWays,
        createdBy: user.id,
      });
    }
  }

  // Attribute commission + tip to the serving stylist (form override, else the
  // booked stylist). Service line is index 0; the rest are retail products.
  const stylistId = formStylistId ?? appt!.stylist_id ?? null;
  const serviceTaxablePaise = lines[0]?.taxablePaise ?? 0;
  const productTaxablePaise = lines.slice(1).reduce((sum, l) => sum + l.taxablePaise, 0);
  await recordEarnings(supabase, {
    organizationId: appt!.organization_id,
    branchId: appt!.branch_id,
    stylistId,
    invoiceId: invoice!.id,
    serviceTaxablePaise,
    productTaxablePaise,
    tipPaise,
  });

  await supabase.from("appointments").update({ status: "completed" }).eq("id", appt!.id);

  redirect(`/staff/invoice/${invoice!.id}`);
}
