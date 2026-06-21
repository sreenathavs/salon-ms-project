"use server";

import { randomInt } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

// Human-friendly code, no ambiguous characters (0/O, 1/I).
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genCode(): string {
  const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `GC-${block()}-${block()}`;
}

/** Issue (sell) a gift card with a starting balance. Any org member can sell. */
export async function issueGiftCard(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || ctx.memberships.length === 0) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  if (!branch) redirect("/staff/gift-cards");
  const orgId = branch.organization_id;

  const amount = toPaise(formData.get("amount"));
  if (amount <= 0) {
    redirect(`/staff/gift-cards?branch=${branchId}&error=` + encodeURIComponent("Enter a gift card amount."));
  }

  const recipientName = String(formData.get("recipientName") ?? "").trim() || null;
  const recipientPhone = toE164(String(formData.get("recipientPhone") ?? ""));
  const validityMonths = parseInt(String(formData.get("validityMonths") ?? ""), 10);
  const expiresAt =
    Number.isFinite(validityMonths) && validityMonths > 0
      ? new Date(Date.now() + validityMonths * 30 * 24 * 3600 * 1000).toISOString()
      : null;

  const supabase = createClient();

  // Link to an existing customer profile if this mobile is already on file.
  let customerId: string | null = null;
  if (recipientPhone) {
    const { data: cust } = await supabase
      .from("customers")
      .select("id")
      .eq("organization_id", orgId)
      .eq("phone", recipientPhone)
      .maybeSingle();
    customerId = cust?.id ?? null;
  }

  // Insert with a fresh code, retrying on the rare (org, code) collision.
  let createdId: string | null = null;
  for (let attempt = 0; attempt < 5 && !createdId; attempt++) {
    const code = genCode();
    const { data, error } = await supabase
      .from("gift_cards")
      .insert({
        organization_id: orgId,
        branch_id: branchId,
        code,
        initial_paise: amount,
        balance_paise: amount,
        customer_id: customerId,
        recipient_name: recipientName,
        recipient_phone: recipientPhone,
        expires_at: expiresAt,
        note: String(formData.get("note") ?? "").trim() || null,
        created_by: ctx!.userId,
      })
      .select("id")
      .single();
    if (!error && data) createdId = data.id;
  }

  if (createdId) {
    await supabase.from("gift_card_txns").insert({
      gift_card_id: createdId,
      organization_id: orgId,
      delta_paise: amount,
      balance_after: amount,
      note: "Issued",
    });
  }

  revalidatePath("/staff/gift-cards");
  redirect(`/staff/gift-cards?branch=${branchId}`);
}

/** Void a gift card (cancels remaining balance). Admin only. */
export async function voidGiftCard(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff/gift-cards");
  const id = String(formData.get("giftCardId") ?? "");
  if (!id) return;
  const supabase = createClient();
  await supabase.from("gift_cards").update({ status: "void" }).eq("id", id);
  revalidatePath("/staff/gift-cards");
}
