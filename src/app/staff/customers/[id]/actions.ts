"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";

/** Set (or clear) a customer's date of birth — powers the birthday automation. */
export async function setCustomerDob(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || ctx.memberships.length === 0) redirect("/staff");

  const customerId = String(formData.get("customerId") ?? "");
  if (!customerId) return;
  const raw = String(formData.get("dob") ?? "").trim();
  const dob = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;

  const supabase = createClient();
  await supabase.from("customers").update({ dob }).eq("id", customerId);
  revalidatePath(`/staff/customers/${customerId}`);
}
