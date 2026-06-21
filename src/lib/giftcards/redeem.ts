import type { SupabaseClient } from "@supabase/supabase-js";
import { isRedeemable, applicableAmount } from "./engine";

export type GiftCardApplied = { giftCardId: string; appliedPaise: number };

/**
 * Redeem a gift card against an outstanding due on a bill. Looks the card up by
 * code within the staff member's org (RLS-scoped), applies up to its balance,
 * decrements it and writes a ledger row. Returns the amount applied, or null if
 * no usable card. The caller stamps the invoice with the returned amount.
 */
export async function redeemGiftCard(
  supabase: SupabaseClient,
  args: { organizationId: string; code: string; duePaise: number; invoiceId: string },
): Promise<GiftCardApplied | null> {
  const code = args.code.trim().toUpperCase();
  if (!code || args.duePaise <= 0) return null;

  const { data: card } = await supabase
    .from("gift_cards")
    .select("id, status, balance_paise, expires_at")
    .eq("organization_id", args.organizationId)
    .eq("code", code)
    .maybeSingle();
  if (!card || !isRedeemable(card)) return null;

  const applied = applicableAmount(card.balance_paise, args.duePaise);
  if (applied <= 0) return null;

  const newBalance = card.balance_paise - applied;
  await supabase.from("gift_cards").update({ balance_paise: newBalance }).eq("id", card.id);
  await supabase.from("gift_card_txns").insert({
    gift_card_id: card.id,
    organization_id: args.organizationId,
    invoice_id: args.invoiceId,
    delta_paise: -applied,
    balance_after: newBalance,
    note: "Redeemed",
  });

  return { giftCardId: card.id, appliedPaise: applied };
}
