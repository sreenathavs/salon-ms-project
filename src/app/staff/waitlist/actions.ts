"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Status -> the timestamp column that move should stamp.
const STATUS_STAMP: Record<string, string | null> = {
  waiting: null,
  notified: "notified_at",
  seated: "seated_at",
  served: "closed_at",
  cancelled: "closed_at",
  no_show: "closed_at",
};

/**
 * Advance a waitlist entry (notify → seat → serve, or cancel/no-show). Runs as
 * the logged-in staff member; RLS guarantees they can only touch their branch's
 * entries. No service-role here — staff ARE org members.
 */
export async function updateWaitlistStatus(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !(status in STATUS_STAMP)) return;

  const supabase = createClient();
  const patch: Record<string, unknown> = { status };
  const stamp = STATUS_STAMP[status];
  if (stamp) patch[stamp] = new Date().toISOString();

  await supabase.from("waitlist_entries").update(patch).eq("id", id);
  revalidatePath("/staff/waitlist");
}

/** Normalise an Indian mobile to +91 E.164, or null. */
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/** Front-desk walk-in: drop a name straight onto the branch queue. */
export async function addWalkIn(formData: FormData): Promise<void> {
  const branchId = String(formData.get("branchId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const phone = toE164(String(formData.get("phone") ?? ""));
  const partySize = Math.max(1, parseInt(String(formData.get("partySize") ?? "1"), 10) || 1);
  if (!branchId || !name) return;

  const supabase = createClient();
  // Resolve the org for this branch (RLS only returns branches the staff can see).
  const { data: branch } = await supabase
    .from("branches")
    .select("organization_id")
    .eq("id", branchId)
    .single();
  if (!branch) return;

  await supabase.from("waitlist_entries").insert({
    organization_id: branch.organization_id,
    branch_id: branchId,
    party_name: name,
    party_phone: phone,
    party_size: partySize,
    source: "walk_in",
    status: "waiting",
  });
  revalidatePath("/staff/waitlist");
}
