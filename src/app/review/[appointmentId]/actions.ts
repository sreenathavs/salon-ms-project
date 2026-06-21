"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function authPhone(user: { phone?: string | null } | null): string | null {
  if (!user?.phone) return null;
  return `+${user.phone.replace(/^\+/, "")}`;
}

/**
 * Customer leaves a rating (and optional note) for a completed visit. Gated on
 * the logged-in mobile matching the appointment's customer; the write goes
 * service-role (a customer isn't an org member, so RLS would block it). Upsert
 * on appointment_id makes it idempotent and editable.
 */
export async function submitReview(formData: FormData): Promise<void> {
  const appointmentId = String(formData.get("appointmentId") ?? "");
  const rating = parseInt(String(formData.get("rating") ?? ""), 10);
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 1000) || null;
  if (!appointmentId) redirect("/");
  if (!(rating >= 1 && rating <= 5)) {
    redirect(`/review/${appointmentId}?error=Pick+a+star+rating.`);
  }

  // Identify the customer by their verified mobile.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = authPhone(user);
  if (!phone) redirect(`/login?next=/review/${appointmentId}`);

  const admin = createAdminClient();
  const { data: appt } = await admin
    .from("appointments")
    .select("id, organization_id, branch_id, customer_id, service_id, stylist_id, status, customers(phone)")
    .eq("id", appointmentId)
    .maybeSingle();

  const a = appt as unknown as {
    organization_id: string;
    branch_id: string;
    customer_id: string;
    service_id: string | null;
    stylist_id: string | null;
    status: string;
    customers: { phone: string } | null;
  } | null;

  // Only the customer who had the visit can review it.
  if (!a || a.customers?.phone !== phone) redirect("/");

  await admin
    .from("reviews")
    .upsert(
      {
        organization_id: a.organization_id,
        branch_id: a.branch_id,
        appointment_id: appointmentId,
        customer_id: a.customer_id,
        stylist_id: a.stylist_id,
        service_id: a.service_id,
        rating,
        comment,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "appointment_id" },
    );

  redirect(`/review/${appointmentId}?done=1`);
}
