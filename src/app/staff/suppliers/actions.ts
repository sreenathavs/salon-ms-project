"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";

function toInt(raw: unknown, min: number): number {
  const n = parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n >= min ? n : min;
}

/** Create or edit a supplier (admin). */
export async function upsertSupplier(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx!.branches.find((b) => b.id === branchId);
  const name = String(formData.get("name") ?? "").trim();
  const back = `/staff/suppliers?branch=${branchId}`;
  if (!branch || !name) {
    redirect(`${back}&error=` + encodeURIComponent("A supplier name is required."));
  }

  const str = (k: string) => String(formData.get(k) ?? "").trim() || null;
  const row = {
    organization_id: branch!.organization_id,
    branch_id: branchId,
    name,
    contact_name: str("contactName"),
    phone: str("phone"),
    email: str("email"),
    gstin: (str("gstin") ?? "")?.toUpperCase() || null,
    address: str("address"),
    payment_terms_days: toInt(formData.get("paymentTermsDays"), 0),
    notes: str("notes"),
    updated_at: new Date().toISOString(),
  };

  const supabase = createClient();
  const id = String(formData.get("supplierId") ?? "");
  if (id) {
    await supabase.from("suppliers").update(row).eq("id", id);
  } else {
    await supabase.from("suppliers").insert(row);
  }
  revalidatePath("/staff/suppliers");
  redirect(`/staff/suppliers?branch=${branchId}`);
}

/** Activate / deactivate a supplier (admin). */
export async function toggleSupplier(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff/suppliers");
  const id = String(formData.get("supplierId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = createClient();
  await supabase.from("suppliers").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/staff/suppliers");
}
