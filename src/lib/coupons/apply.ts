import type { SupabaseClient } from "@supabase/supabase-js";
import { evaluateCoupon, type Coupon } from "./engine";

export type ResolvedCoupon =
  | { ok: true; couponId: string; discountPaise: number }
  | { ok: false; reason: string };

/**
 * Look a coupon up by code within the staff member's org (RLS-scoped), check
 * usage limits, and evaluate it against the bill. Returns the discount to fold
 * into the invoice, or a human reason it can't apply. Null only for a blank code.
 */
export async function resolveCoupon(
  supabase: SupabaseClient,
  args: { organizationId: string; code: string; subtotalInclPaise: number; customerId: string | null },
): Promise<ResolvedCoupon | null> {
  const code = args.code.trim().toUpperCase();
  if (!code) return null;

  const { data: c } = await supabase
    .from("coupons")
    .select(
      "id, kind, percent_off, amount_off_paise, max_discount_paise, min_subtotal_paise, starts_at, ends_at, usage_limit, per_customer_limit, is_active",
    )
    .eq("organization_id", args.organizationId)
    .eq("code", code)
    .maybeSingle();
  if (!c) return { ok: false, reason: "Coupon code not found." };

  let totalUsage = 0;
  if (c.usage_limit > 0) {
    const { count } = await supabase
      .from("coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", c.id);
    totalUsage = count ?? 0;
  }

  let customerUsage = 0;
  if (c.per_customer_limit > 0 && args.customerId) {
    const { count } = await supabase
      .from("coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", c.id)
      .eq("customer_id", args.customerId);
    customerUsage = count ?? 0;
  }

  const result = evaluateCoupon(c as Coupon, {
    subtotalInclPaise: args.subtotalInclPaise,
    totalUsage,
    customerUsage,
    hasCustomer: !!args.customerId,
  });
  if (!result.ok) return { ok: false, reason: result.reason };
  return { ok: true, couponId: c.id, discountPaise: result.discountPaise };
}

/** Record a coupon use against an issued invoice (drives usage limits). */
export async function recordCouponRedemption(
  supabase: SupabaseClient,
  args: { couponId: string; organizationId: string; invoiceId: string; customerId: string | null; amountPaise: number },
): Promise<void> {
  await supabase.from("coupon_redemptions").insert({
    coupon_id: args.couponId,
    organization_id: args.organizationId,
    invoice_id: args.invoiceId,
    customer_id: args.customerId ?? null,
    amount_paise: args.amountPaise,
  });
}
