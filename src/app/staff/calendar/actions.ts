"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { istDateTime } from "@/lib/booking/slots";

const ALLOWED_STATUS = ["booked", "confirmed", "completed", "cancelled", "no_show"];

function toE164(raw: string): string | null {
  const last10 = raw.replace(/\D/g, "").slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

/** Move an appointment through its lifecycle (confirm / complete / cancel / no-show). */
export async function setAppointmentStatus(formData: FormData): Promise<void> {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !ALLOWED_STATUS.includes(status)) return;
  const supabase = createClient();
  await supabase.from("appointments").update({ status }).eq("id", id);
  revalidatePath("/staff/calendar");
}

/**
 * Front-desk booking: a receptionist books a client into a slot. Requires a
 * mobile number (appointments need a customer, keyed by phone). Runs as the
 * staff member — RLS keeps it inside their branch/org.
 */
export async function createAppointment(formData: FormData): Promise<void> {
  const branchId = String(formData.get("branchId") ?? "");
  const serviceId = String(formData.get("serviceId") ?? "");
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? ""); // "HH:MM"
  const phone = toE164(String(formData.get("phone") ?? ""));
  const name = String(formData.get("name") ?? "").trim() || null;
  if (!branchId || !serviceId || !date || !time || !phone) {
    redirectWith(branchId, date, "Enter a service, time and a valid mobile number.");
  }

  const [hh, mm] = time.split(":").map((n) => parseInt(n, 10));
  const start = istDateTime(date, hh || 0, mm || 0);
  if (Number.isNaN(start.getTime())) redirectWith(branchId, date, "Invalid time.");

  const supabase = createClient();

  const { data: service } = await supabase
    .from("services")
    .select("id, organization_id, branch_id, duration_min")
    .eq("id", serviceId)
    .single();
  if (!service) redirectWith(branchId, date, "Service not found.");

  const end = new Date(start.getTime() + service!.duration_min * 60_000);

  // Find or create the customer within the org (RLS allows — staff are members).
  const { data: existing } = await supabase
    .from("customers")
    .select("id")
    .eq("organization_id", service!.organization_id)
    .eq("phone", phone)
    .maybeSingle();

  let customerId = existing?.id;
  if (!customerId) {
    const { data: created } = await supabase
      .from("customers")
      .insert({ organization_id: service!.organization_id, phone, name })
      .select("id")
      .single();
    customerId = created?.id;
  } else if (name) {
    await supabase.from("customers").update({ name }).eq("id", customerId);
  }
  if (!customerId) redirectWith(branchId, date, "Could not save the customer.");

  await supabase.from("appointments").insert({
    organization_id: service!.organization_id,
    branch_id: service!.branch_id,
    customer_id: customerId,
    service_id: service!.id,
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    status: "confirmed",
  });

  revalidatePath("/staff/calendar");
  redirectWith(branchId, date);
}

function redirectWith(branchId: string, date: string, error?: string): never {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (branchId) params.set("branch", branchId);
  if (error) params.set("error", error);
  redirect(`/staff/calendar?${params.toString()}`);
}
