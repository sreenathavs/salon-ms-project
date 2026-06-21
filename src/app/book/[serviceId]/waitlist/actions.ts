"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

/** Normalise an Indian mobile to +91 E.164, or null if it isn't 10 digits. */
function toE164(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  const last10 = digits.slice(-10);
  return last10.length === 10 ? `+91${last10}` : null;
}

function failJoin(serviceId: string, message: string): never {
  redirect(`/book/${serviceId}/waitlist?error=${encodeURIComponent(message)}`);
}

/**
 * Add a customer to a branch's waitlist (online source). No login required —
 * we key off the phone number, finding/creating the customer profile so the
 * desk can text "you're up". Runs service-role (a customer isn't an org member).
 */
export async function joinWaitlist(formData: FormData): Promise<void> {
  const serviceId = String(formData.get("serviceId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const phoneRaw = String(formData.get("phone") ?? "");

  if (!name) failJoin(serviceId, "Please tell us your name.");
  const phone = toE164(phoneRaw);
  if (!phone) failJoin(serviceId, "Enter a valid 10-digit mobile number.");

  const admin = createAdminClient();

  const { data: service } = await admin
    .from("services")
    .select("id, organization_id, branch_id")
    .eq("id", serviceId)
    .eq("is_active", true)
    .single();
  if (!service) failJoin(serviceId, "This service is no longer available.");

  // Find or create the customer (per org, keyed by phone).
  const { data: existing } = await admin
    .from("customers")
    .select("id")
    .eq("organization_id", service.organization_id)
    .eq("phone", phone)
    .maybeSingle();
  let customerId = existing?.id ?? null;
  if (!customerId) {
    const { data: created } = await admin
      .from("customers")
      .insert({ organization_id: service.organization_id, phone, name })
      .select("id")
      .single();
    customerId = created?.id ?? null;
  }

  const { error } = await admin.from("waitlist_entries").insert({
    organization_id: service.organization_id,
    branch_id: service.branch_id,
    customer_id: customerId,
    service_id: service.id,
    party_name: name,
    party_phone: phone,
    source: "online",
    status: "waiting",
  });
  if (error) failJoin(serviceId, "Could not join the waitlist. Please try again.");

  redirect("/waitlist/joined");
}
