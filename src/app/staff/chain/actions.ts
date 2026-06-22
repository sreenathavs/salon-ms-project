"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";

/**
 * Add a branch to an organization the user administers (owner/manager). The
 * creator is an org-wide owner/manager (branch_id null) so they immediately see
 * the new branch via app_branch_ids() — no extra membership needed. RLS's
 * branch_insert policy is the real guard; we re-check org admin here for a clean
 * redirect.
 */
export async function createBranch(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const orgId = String(formData.get("organizationId") ?? "");
  const adminOrgs = new Set(
    ctx!.memberships.filter((m) => m.role === "owner" || m.role === "manager").map((m) => m.organization_id),
  );
  const name = String(formData.get("name") ?? "").trim();
  if (!orgId || !adminOrgs.has(orgId) || !name) {
    redirect("/staff/chain?error=" + encodeURIComponent("A branch name is required."));
  }

  const str = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const supabase = createClient();
  const { error } = await supabase.from("branches").insert({
    organization_id: orgId,
    name,
    city: str("city"),
    gstin: (str("gstin") ?? "")?.toUpperCase() || null,
    address: str("address"),
    phone: str("phone"),
    upi_vpa: str("upiVpa"),
    invoice_prefix: (str("invoicePrefix") ?? "")?.toUpperCase() || null,
  });
  if (error) {
    redirect("/staff/chain?error=" + encodeURIComponent("Could not add the branch. " + error.message));
  }
  revalidatePath("/staff/chain");
  redirect("/staff/chain");
}
