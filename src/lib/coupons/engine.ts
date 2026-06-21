// Coupon evaluation — pure functions, no I/O. Money in paise. The discount is
// computed on the GST-INCLUSIVE bill subtotal (matching how the invoice discount
// works), so it can flow straight into computeInvoice() without special tax math.

export type Coupon = {
  kind: "percent" | "amount";
  percent_off: number;
  amount_off_paise: number;
  max_discount_paise: number; // cap for percent; 0 = no cap
  min_subtotal_paise: number;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number; // 0 = unlimited
  per_customer_limit: number; // 0 = unlimited
  is_active: boolean;
};

export type CouponContext = {
  subtotalInclPaise: number;
  now?: Date;
  totalUsage: number;
  customerUsage: number;
  hasCustomer: boolean;
};

export type CouponResult =
  | { ok: true; discountPaise: number }
  | { ok: false; reason: string };

/** The raw discount a coupon yields on a subtotal (before eligibility checks). */
export function couponDiscountPaise(c: Coupon, subtotalInclPaise: number): number {
  let d = c.kind === "percent"
    ? Math.round((subtotalInclPaise * c.percent_off) / 100)
    : c.amount_off_paise;
  if (c.kind === "percent" && c.max_discount_paise > 0) d = Math.min(d, c.max_discount_paise);
  return Math.max(0, Math.min(d, subtotalInclPaise));
}

/** Validate a coupon against the bill + usage, returning the discount or a reason. */
export function evaluateCoupon(c: Coupon, ctx: CouponContext): CouponResult {
  const now = ctx.now ?? new Date();
  if (!c.is_active) return { ok: false, reason: "This coupon is no longer active." };
  if (c.starts_at && new Date(c.starts_at) > now) return { ok: false, reason: "This coupon isn't valid yet." };
  if (c.ends_at && new Date(c.ends_at) < now) return { ok: false, reason: "This coupon has expired." };
  if (ctx.subtotalInclPaise < c.min_subtotal_paise) {
    return { ok: false, reason: `Minimum bill not met for this coupon.` };
  }
  if (c.usage_limit > 0 && ctx.totalUsage >= c.usage_limit) {
    return { ok: false, reason: "This coupon has reached its usage limit." };
  }
  if (c.per_customer_limit > 0 && ctx.hasCustomer && ctx.customerUsage >= c.per_customer_limit) {
    return { ok: false, reason: "This customer has already used this coupon." };
  }
  const discountPaise = couponDiscountPaise(c, ctx.subtotalInclPaise);
  if (discountPaise <= 0) return { ok: false, reason: "This coupon gives no discount on this bill." };
  return { ok: true, discountPaise };
}
