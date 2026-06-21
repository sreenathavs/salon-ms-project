"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function toInt(raw: unknown): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
function toPct(raw: unknown): number {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) && n > 0 && n <= 100 ? n : 0;
}
// A plain YYYY-MM-DD becomes an IST day boundary (no DST in India).
function istDayStart(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00:00+05:30` : null;
}
function istDayEnd(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T23:59:59+05:30` : null;
}

/** Create or update a coupon (admin). Codes are stored upper-case. */
export async function upsertCoupon(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  if (!branch) redirect("/staff/coupons");
  const orgId = branch.organization_id;

  const code = String(formData.get("code") ?? "").trim().toUpperCase().replace(/\s+/g, "");
  const kind = String(formData.get("kind") ?? "percent") === "amount" ? "amount" : "percent";
  if (!code) {
    redirect(`/staff/coupons?branch=${branchId}&error=` + encodeURIComponent("Enter a coupon code."));
  }

  const row = {
    organization_id: orgId,
    code,
    description: String(formData.get("description") ?? "").trim() || null,
    kind,
    percent_off: kind === "percent" ? toPct(formData.get("percentOff")) : 0,
    amount_off_paise: kind === "amount" ? toPaise(formData.get("amountOff")) : 0,
    max_discount_paise: toPaise(formData.get("maxDiscount")),
    min_subtotal_paise: toPaise(formData.get("minSubtotal")),
    starts_at: istDayStart(formData.get("startsAt")),
    ends_at: istDayEnd(formData.get("endsAt")),
    usage_limit: toInt(formData.get("usageLimit")),
    per_customer_limit: toInt(formData.get("perCustomerLimit")),
    created_by: ctx!.userId,
  };

  const supabase = createClient();
  await supabase.from("coupons").upsert(row, { onConflict: "organization_id,code" });
  revalidatePath("/staff/coupons");
  redirect(`/staff/coupons?branch=${branchId}`);
}

/** Activate / deactivate a coupon (admin). */
export async function toggleCoupon(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff/coupons");
  const id = String(formData.get("couponId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("coupons").update({ is_active: active }).eq("id", id);
  revalidatePath("/staff/coupons");
}
