"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}
function clampHour(raw: unknown, fallback: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= 0 && n <= 23 ? n : fallback;
}
function toPct(raw: unknown): number {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0;
}
/** A commission rate input: blank -> null (use branch default); else clamp 0–100. */
function toPctOrNull(raw: unknown): number | null {
  const s = String(raw ?? "").trim();
  if (s === "") return null;
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}
function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/** Update branch profile, GST, UPI and business hours (owner/manager via RLS). */
export async function updateBranch(formData: FormData): Promise<void> {
  const id = String(formData.get("branchId") ?? "");
  if (!id) return;
  const supabase = createClient();
  await supabase
    .from("branches")
    .update({
      name: String(formData.get("name") ?? "").trim() || undefined,
      city: String(formData.get("city") ?? "").trim() || null,
      address: String(formData.get("address") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null,
      gstin: String(formData.get("gstin") ?? "").trim() || null,
      upi_vpa: String(formData.get("upiVpa") ?? "").trim() || null,
      invoice_prefix: String(formData.get("invoicePrefix") ?? "").trim().toUpperCase() || null,
      open_hour: clampHour(formData.get("openHour"), 10),
      close_hour: clampHour(formData.get("closeHour"), 20),
      deposit_paise: toPaise(formData.get("deposit")),
      default_service_commission_pct: toPct(formData.get("svcCommission")),
      default_product_commission_pct: toPct(formData.get("prodCommission")),
    })
    .eq("id", id);
  revalidatePath("/staff/settings");
}

/** Set a stylist's commission overrides (blank = inherit the branch default). */
export async function setStylistCommission(formData: FormData): Promise<void> {
  const id = String(formData.get("stylistId") ?? "");
  if (!id) return;
  const supabase = createClient();
  await supabase
    .from("stylists")
    .update({
      service_commission_pct: toPctOrNull(formData.get("svcPct")),
      product_commission_pct: toPctOrNull(formData.get("prodPct")),
    })
    .eq("id", id);
  revalidatePath("/staff/settings");
}

/** Add or edit a service in the catalog (price entered in ₹, stored as paise). */
export async function upsertService(formData: FormData): Promise<void> {
  const branchId = String(formData.get("branchId") ?? "");
  const orgId = String(formData.get("orgId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!branchId || !orgId || !name) return;

  const row = {
    organization_id: orgId,
    branch_id: branchId,
    name,
    category: String(formData.get("category") ?? "").trim() || null,
    price_paise: toPaise(formData.get("price")),
    gst_rate: parseFloat(String(formData.get("gstRate") ?? "18")) || 18,
    hsn_sac: String(formData.get("hsnSac") ?? "").trim() || null,
    duration_min: Math.max(5, parseInt(String(formData.get("durationMin") ?? "30"), 10) || 30),
  };

  const supabase = createClient();
  const id = String(formData.get("serviceId") ?? "");
  if (id) {
    // Respect HQ master-catalog guardrails for linked services: a locked price is
    // HQ-controlled (ignore the branch's edit); an unlocked price that diverges
    // from the master is flagged as a local override so future pushes preserve it.
    const { data: existing } = await supabase
      .from("services")
      .select("master_service_id, master_services(price_locked, price_paise)")
      .eq("id", id)
      .maybeSingle();
    const master = (existing?.master_services ?? null) as
      | { price_locked: boolean; price_paise: number }
      | null;

    const update: Record<string, unknown> = { ...row };
    if (master) {
      if (master.price_locked) {
        delete update.price_paise; // price is set by HQ
      } else {
        update.price_overridden = row.price_paise !== master.price_paise;
      }
    }
    await supabase.from("services").update(update).eq("id", id);
  } else {
    await supabase.from("services").insert(row);
  }
  revalidatePath("/staff/settings");
}

/** Activate / deactivate a service. */
export async function toggleService(formData: FormData): Promise<void> {
  const id = String(formData.get("serviceId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("services").update({ is_active: active }).eq("id", id);
  revalidatePath("/staff/settings");
}

/** Add or edit a retail/back-bar product (prices in ₹, stored as paise). */
export async function upsertProduct(formData: FormData): Promise<void> {
  const branchId = String(formData.get("branchId") ?? "");
  const orgId = String(formData.get("orgId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!branchId || !orgId || !name) return;

  const row = {
    organization_id: orgId,
    branch_id: branchId,
    name,
    sku: String(formData.get("sku") ?? "").trim() || null,
    category: String(formData.get("category") ?? "").trim() || null,
    hsn_sac: String(formData.get("hsnSac") ?? "").trim() || null,
    price_paise: toPaise(formData.get("price")),
    cost_paise: toPaise(formData.get("cost")),
    gst_rate: parseFloat(String(formData.get("gstRate") ?? "18")) || 18,
    track_stock: String(formData.get("trackStock") ?? "") === "true",
    low_stock_level: Math.max(0, parseInt(String(formData.get("lowStock") ?? "5"), 10) || 0),
    is_retail: String(formData.get("isRetail") ?? "") === "true",
  };

  const supabase = createClient();
  const id = String(formData.get("productId") ?? "");
  if (id) {
    await supabase.from("products").update(row).eq("id", id);
  } else {
    // New products start at zero stock — receive stock from the Inventory page.
    await supabase.from("products").insert({ ...row, stock_qty: 0 });
  }
  revalidatePath("/staff/settings");
}

/** Activate / deactivate a product. */
export async function toggleProduct(formData: FormData): Promise<void> {
  const id = String(formData.get("productId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("products").update({ is_active: active }).eq("id", id);
  revalidatePath("/staff/settings");
}

/** Invite a colleague by mobile number; they're added when they next log in. */
export async function inviteStaff(formData: FormData): Promise<void> {
  const orgId = String(formData.get("orgId") ?? "");
  const phone = toE164(String(formData.get("phone") ?? ""));
  const role = String(formData.get("role") ?? "receptionist");
  const branchId = String(formData.get("branchId") ?? "") || null;
  const allowed = ["owner", "manager", "receptionist", "stylist"];
  if (!orgId || !phone || !allowed.includes(role)) return;

  const supabase = createClient();
  // One pending invite per (org, phone) — re-inviting refreshes role/branch.
  await supabase
    .from("staff_invites")
    .upsert(
      { organization_id: orgId, phone, role, branch_id: branchId, claimed_at: null },
      { onConflict: "organization_id,phone" },
    );
  revalidatePath("/staff/settings");
}

/** Withdraw a pending (unclaimed) invite. */
export async function cancelInvite(formData: FormData): Promise<void> {
  const id = String(formData.get("inviteId") ?? "");
  if (!id) return;
  const supabase = createClient();
  await supabase.from("staff_invites").delete().eq("id", id).is("claimed_at", null);
  revalidatePath("/staff/settings");
}

/** Remove a staff member (delete their membership). */
export async function removeStaff(formData: FormData): Promise<void> {
  const id = String(formData.get("membershipId") ?? "");
  if (!id) return;
  const supabase = createClient();
  await supabase.from("memberships").delete().eq("id", id);
  revalidatePath("/staff/settings");
}
