"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { pushPatch, type MasterService, type LinkedService } from "@/lib/catalog/engine";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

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

function err(msg: string): never {
  redirect("/staff/catalog?error=" + encodeURIComponent(msg));
}

/** Add or edit a master service in HQ's catalog (HQ only). */
export async function upsertMasterService(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const orgId = String(formData.get("orgId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!hq.has(orgId)) err("Only HQ can manage the master catalog.");
  if (!name) return;

  const row = {
    organization_id: orgId,
    name,
    category: String(formData.get("category") ?? "").trim() || null,
    price_paise: toPaise(formData.get("price")),
    gst_rate: parseFloat(String(formData.get("gstRate") ?? "18")) || 18,
    hsn_sac: String(formData.get("hsnSac") ?? "").trim() || null,
    duration_min: Math.max(5, parseInt(String(formData.get("durationMin") ?? "30"), 10) || 30),
    price_locked: String(formData.get("priceLocked") ?? "") === "true",
  };

  const supabase = createClient();
  const id = String(formData.get("masterId") ?? "");
  if (id) {
    await supabase.from("master_services").update(row).eq("id", id);
  } else {
    await supabase.from("master_services").insert(row);
  }
  revalidatePath("/staff/catalog");
  redirect("/staff/catalog");
}

/** Activate / archive a master service (archived ones aren't pushed). */
export async function toggleMasterService(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const id = String(formData.get("masterId") ?? "");
  const orgId = String(formData.get("orgId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!hq.has(orgId)) err("Only HQ can manage the master catalog.");
  if (!id) return;

  const supabase = createClient();
  await supabase.from("master_services").update({ is_active: active }).eq("id", id);
  revalidatePath("/staff/catalog");
  redirect("/staff/catalog");
}

/**
 * Push every active master service to the selected branches (or all branches in
 * the org). Brand fields are forced; price follows the lock/override guardrail.
 * Linked services are updated in place; missing ones are created. HQ only.
 */
export async function pushCatalog(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const orgId = String(formData.get("orgId") ?? "");
  if (!hq.has(orgId)) err("Only HQ can push the catalog.");

  const targetIds = formData.getAll("branch").map(String).filter(Boolean);
  const orgBranches = ctx.branches.filter((b) => b.organization_id === orgId);
  const branches = targetIds.length
    ? orgBranches.filter((b) => targetIds.includes(b.id))
    : orgBranches;
  if (branches.length === 0) err("Pick at least one branch to push to.");

  const supabase = createClient();
  const { data: msData } = await supabase
    .from("master_services")
    .select("id, name, category, price_paise, gst_rate, hsn_sac, duration_min, price_locked")
    .eq("organization_id", orgId)
    .eq("is_active", true);
  const masters = (msData ?? []) as MasterService[];
  if (masters.length === 0) err("Add a master service before pushing.");

  let created = 0;
  let updated = 0;
  for (const b of branches) {
    const { data: exData } = await supabase
      .from("services")
      .select("id, price_paise, price_overridden, master_service_id")
      .eq("branch_id", b.id)
      .not("master_service_id", "is", null);
    const byMaster = new Map<string, LinkedService>();
    for (const s of (exData ?? []) as (LinkedService & { master_service_id: string })[]) {
      byMaster.set(s.master_service_id, s);
    }

    for (const m of masters) {
      const existing = byMaster.get(m.id) ?? null;
      const patch = pushPatch(m, existing);
      if (existing) {
        await supabase.from("services").update(patch).eq("id", existing.id);
        updated++;
      } else {
        await supabase.from("services").insert({
          organization_id: orgId,
          branch_id: b.id,
          is_active: true,
          ...patch,
        });
        created++;
      }
    }
  }

  revalidatePath("/staff/catalog");
  redirect(`/staff/catalog?pushed=${created}.${updated}.${branches.length}`);
}
