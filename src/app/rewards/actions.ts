"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { canRedeem, voucherCode, type Tier } from "@/lib/loyalty/engine";

function failRewards(message: string): never {
  redirect(`/rewards?error=${encodeURIComponent(message)}`);
}

// Vouchers are valid for 30 days from issue.
const VOUCHER_TTL_DAYS = 30;

/**
 * Spend points for a reward: validate balance/tier, write a negative ledger
 * entry, decrement the balance, and issue a voucher. Runs service-role (the
 * customer isn't an org member). Tier is driven by lifetime points, so
 * redeeming never lowers a customer's tier.
 */
export async function redeemReward(formData: FormData): Promise<void> {
  const rewardId = String(formData.get("rewardId") ?? "");

  // 1. Require a logged-in customer.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = user?.phone ? `+${user.phone.replace(/^\+/, "")}` : null;
  if (!phone) redirect("/login?next=/rewards");

  const admin = createAdminClient();

  const { data: customer } = await admin
    .from("customers")
    .select("id, organization_id")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();
  if (!customer) failRewards("Start booking to earn points before redeeming.");

  // 2. Load the account + reward.
  const { data: account } = await admin
    .from("loyalty_accounts")
    .select("id, points_balance, lifetime_points")
    .eq("organization_id", customer.organization_id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  if (!account) failRewards("You don't have any points yet.");

  const { data: reward } = await admin
    .from("loyalty_rewards")
    .select("id, name, cost_points, min_tier, is_active")
    .eq("id", rewardId)
    .eq("organization_id", customer.organization_id)
    .maybeSingle();
  if (!reward) failRewards("That reward is no longer available.");

  // 3. Re-validate server-side (never trust the rendered button).
  const gate = canRedeem(account.points_balance, account.lifetime_points, {
    cost_points: reward.cost_points,
    min_tier: reward.min_tier as Tier,
    is_active: reward.is_active,
  });
  if (!gate.ok) failRewards(gate.reason ?? "You can't redeem this reward right now.");

  // 4. Write the negative ledger entry.
  const { error: txnError } = await admin.from("loyalty_transactions").insert({
    organization_id: customer.organization_id,
    account_id: account.id,
    customer_id: customer.id,
    type: "redeem",
    points: -reward.cost_points,
    reason: `Redeemed: ${reward.name}`,
  });
  if (txnError) failRewards("Could not redeem right now. Please try again.");

  // 5. Decrement the balance (lifetime/tier untouched).
  await admin
    .from("loyalty_accounts")
    .update({
      points_balance: account.points_balance - reward.cost_points,
      updated_at: new Date().toISOString(),
    })
    .eq("id", account.id);

  // 6. Issue the voucher.
  const code = voucherCode();
  const expiresAt = new Date(Date.now() + VOUCHER_TTL_DAYS * 86_400_000).toISOString();
  await admin.from("loyalty_redemptions").insert({
    organization_id: customer.organization_id,
    account_id: account.id,
    customer_id: customer.id,
    reward_id: reward.id,
    points_spent: reward.cost_points,
    voucher_code: code,
    status: "issued",
    expires_at: expiresAt,
  });

  redirect(`/rewards/redeemed?code=${encodeURIComponent(code)}`);
}
