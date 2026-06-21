"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { derivePrefix } from "@/lib/billing/gst";

function clampHour(raw: unknown, fallback: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= 0 && n <= 23 ? n : fallback;
}

/**
 * Stand up a new salon: organization + first branch + an owner membership for
 * the current user. Runs via the service-role client because the user isn't a
 * member of anything yet, so the membership-based RLS policies would block these
 * inserts. After this, the user is an org-wide owner.
 */
export async function createSalon(formData: FormData): Promise<void> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/setup");

  // Don't let an existing member create a second org by accident.
  const { data: already } = await supabase.from("memberships").select("id").limit(1);
  if (already && already.length > 0) redirect("/staff");

  const orgName = String(formData.get("orgName") ?? "").trim();
  const branchName = String(formData.get("branchName") ?? "").trim() || orgName;
  if (!orgName) redirect("/staff/setup?error=" + encodeURIComponent("Enter your salon name."));

  const gstin = String(formData.get("gstin") ?? "").trim() || null;
  const city = String(formData.get("city") ?? "").trim() || null;
  const address = String(formData.get("address") ?? "").trim() || null;
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const upiVpa = String(formData.get("upiVpa") ?? "").trim() || null;
  const openHour = clampHour(formData.get("openHour"), 10);
  const closeHour = clampHour(formData.get("closeHour"), 20);

  const admin = createAdminClient();

  const { data: org, error: orgErr } = await admin
    .from("organizations")
    .insert({ name: orgName, type: "independent", gstin })
    .select("id")
    .single();
  if (orgErr || !org) {
    redirect("/staff/setup?error=" + encodeURIComponent("Could not create the salon. Try again."));
  }

  const { data: branch, error: brErr } = await admin
    .from("branches")
    .insert({
      organization_id: org.id,
      name: branchName,
      city,
      address,
      phone,
      gstin,
      upi_vpa: upiVpa,
      open_hour: openHour,
      close_hour: closeHour,
      invoice_prefix: derivePrefix(orgName),
    })
    .select("id")
    .single();
  if (brErr || !branch) {
    redirect("/staff/setup?error=" + encodeURIComponent("Could not create the branch. Try again."));
  }

  // Org-wide owner (branch_id null) so they see every branch.
  await admin.from("memberships").insert({
    user_id: user.id,
    organization_id: org.id,
    branch_id: null,
    role: "owner",
  });

  redirect("/staff");
}
