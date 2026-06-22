// Resolve a customer's standing membership benefit for a bill. Server-only (uses a
// Supabase client); pure math lives in ./engine. Mirrors coupons/apply.ts.

import type { SupabaseClient } from "@supabase/supabase-js";
import { bestActiveMembership, membershipDiscountPaise, type MembershipState } from "./engine";

type ResolveArgs = {
  organizationId: string;
  customerId: string | null;
  serviceInclPaise: number;
  productInclPaise: number;
};

/**
 * Find the customer's most valuable active membership and the discount it grants
 * on this bill (paise). Returns null when there's no customer or no live plan, so
 * the caller folds discountPaise into its existing discount pool exactly like a
 * coupon — the standing benefit reduces the taxable value, no special tax handling.
 */
export async function resolveMembershipDiscount(
  supabase: SupabaseClient,
  { organizationId, customerId, serviceInclPaise, productInclPaise }: ResolveArgs,
): Promise<{ membershipId: string; discountPaise: number; name: string } | null> {
  if (!customerId) return null;

  const { data } = await supabase
    .from("customer_memberships")
    .select("id, name, service_discount_pct, product_discount_pct, status, expires_at")
    .eq("organization_id", organizationId)
    .eq("customer_id", customerId)
    .eq("status", "active");

  const rows = (data ?? []) as (MembershipState & { id: string; name: string })[];
  const best = bestActiveMembership(rows);
  if (!best) return null;

  const discountPaise = membershipDiscountPaise(serviceInclPaise, productInclPaise, best);
  if (discountPaise <= 0) return null;
  return { membershipId: best.id, discountPaise, name: best.name };
}
