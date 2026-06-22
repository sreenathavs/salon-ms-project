"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { pairRedemptions, type Redemption } from "@/lib/settlement/engine";

/** Orgs where this user is HQ (an org-wide admin — branch_id null, owner/manager). */
function hqOrgIds(ctx: {
  memberships: { role: string; organization_id: string; branch_id: string | null }[];
}): Set<string> {
  return new Set(
    ctx.memberships
      .filter((m) => m.branch_id === null && (m.role === "owner" || m.role === "manager"))
      .map((m) => m.organization_id),
  );
}

function normaliseMonth(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" })
    .format(new Date())
    .slice(0, 7);
}

/** PostgREST returns an embedded to-one as an object or a single-element array. */
function one<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

function err(msg: string): never {
  redirect("/staff/settlement?error=" + encodeURIComponent(msg));
}

/**
 * Generate (or refresh) the month's cross-branch gift-card settlement pairs for an
 * org HQ owns. A redemption is a negative gift_card_txns row carrying the invoice
 * (→ redeeming branch); the card carries the issuing branch. Issuer owes redeemer.
 * HQ only.
 */
export async function generateSettlements(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const orgId = String(formData.get("orgId") ?? "");
  if (!hq.has(orgId)) err("Only HQ can run settlement.");

  const month = normaliseMonth(formData.get("month"));
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01T00:00:00+05:30`;
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const end = `${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00+05:30`;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Cross-branch redemptions in the IST month: card (issuer) + invoice (redeemer).
  const { data: txData } = await supabase
    .from("gift_card_txns")
    .select("delta_paise, gift_cards(branch_id), invoices(branch_id)")
    .eq("organization_id", orgId)
    .lt("delta_paise", 0)
    .gte("created_at", start)
    .lt("created_at", end);

  const rows: Redemption[] = ((txData ?? []) as {
    delta_paise: number;
    gift_cards: { branch_id: string | null } | { branch_id: string | null }[] | null;
    invoices: { branch_id: string | null } | { branch_id: string | null }[] | null;
  }[]).map((t) => ({
    issuingBranchId: one(t.gift_cards)?.branch_id ?? null,
    redeemingBranchId: one(t.invoices)?.branch_id ?? null,
    amountPaise: Math.abs(t.delta_paise),
  }));

  const pairs = pairRedemptions(rows);

  for (const p of pairs) {
    await supabase.from("gift_card_settlements").upsert(
      {
        organization_id: orgId,
        period_month: month,
        issuing_branch_id: p.issuingBranchId,
        redeeming_branch_id: p.redeemingBranchId,
        amount_paise: p.amountPaise,
        generated_by: user?.id ?? null,
        generated_at: new Date().toISOString(),
      },
      { onConflict: "organization_id,period_month,issuing_branch_id,redeeming_branch_id" },
    );
  }

  revalidatePath("/staff/settlement");
  redirect(`/staff/settlement?month=${month}`);
}

/** Mark a settlement pair as settled (HQ only). */
export async function markSettled(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const id = String(formData.get("settlementId") ?? "");
  if (!id) return;
  const supabase = createClient();
  const { data: st } = await supabase
    .from("gift_card_settlements")
    .select("organization_id")
    .eq("id", id)
    .maybeSingle();
  if (!st || !hq.has(st.organization_id)) err("Only HQ can record settlement.");

  await supabase
    .from("gift_card_settlements")
    .update({ status: "settled", settled_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/staff/settlement");
  redirect("/staff/settlement");
}
