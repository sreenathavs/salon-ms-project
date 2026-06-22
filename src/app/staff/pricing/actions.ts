"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { ALL_DAYS_MASK } from "@/lib/pricing/dynamic";

function err(branchId: string, msg: string): never {
  redirect(`/staff/pricing?branch=${branchId}&error=` + encodeURIComponent(msg));
}

function clampHour(raw: unknown, lo: number, hi: number, fallback: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : fallback;
}

/** Build the weekday bitmask from the checked `wd` values (Mon=0 … Sun=6). */
function readMask(formData: FormData): number {
  let mask = 0;
  for (const v of formData.getAll("wd")) {
    const i = parseInt(String(v), 10);
    if (i >= 0 && i <= 6) mask |= 1 << i;
  }
  return mask || ALL_DAYS_MASK;
}

/** Create a pricing rule for a branch (admin only; RLS enforces org admin). */
export async function addRule(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx.branches.find((b) => b.id === branchId);
  if (!branch) redirect("/staff/pricing");

  const label = String(formData.get("label") ?? "").trim();
  if (!label) err(branchId, "Give the rule a name.");

  const startHour = clampHour(formData.get("startHour"), 0, 23, 0);
  const endHour = clampHour(formData.get("endHour"), 1, 24, 24);
  if (endHour <= startHour) err(branchId, "End time must be after the start time.");

  const adjustRaw = parseInt(String(formData.get("adjustPct") ?? "0"), 10);
  const adjustPct = Number.isFinite(adjustRaw) ? Math.max(-90, Math.min(200, adjustRaw)) : 0;
  if (adjustPct === 0) err(branchId, "Set a non-zero +/− adjustment.");

  const priority = clampHour(formData.get("priority"), 0, 99, 0);

  const supabase = createClient();
  const { error } = await supabase.from("pricing_rules").insert({
    organization_id: branch.organization_id,
    branch_id: branchId,
    label,
    weekday_mask: readMask(formData),
    start_hour: startHour,
    end_hour: endHour,
    adjust_pct: adjustPct,
    priority,
  });
  if (error) err(branchId, "Could not save the rule.");

  revalidatePath("/staff/pricing");
  redirect(`/staff/pricing?branch=${branchId}`);
}

/** Flip a rule active/paused. */
export async function toggleRule(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const branchId = String(formData.get("branchId") ?? "");
  const ruleId = String(formData.get("ruleId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";

  const supabase = createClient();
  await supabase.from("pricing_rules").update({ is_active: active }).eq("id", ruleId);
  revalidatePath("/staff/pricing");
  redirect(`/staff/pricing?branch=${branchId}`);
}

/** Delete a rule. */
export async function deleteRule(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const branchId = String(formData.get("branchId") ?? "");
  const ruleId = String(formData.get("ruleId") ?? "");

  const supabase = createClient();
  await supabase.from("pricing_rules").delete().eq("id", ruleId);
  revalidatePath("/staff/pricing");
  redirect(`/staff/pricing?branch=${branchId}`);
}
