"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPayment } from "@/lib/payments";
import { enqueueMessage } from "@/lib/notify/outbox";
import { bookingConfirmationText } from "@/lib/notify/whatsapp";

function authPhone(user: { phone?: string | null } | null): string | null {
  if (!user?.phone) return null;
  return `+${user.phone.replace(/^\+/, "")}`;
}

/**
 * Collect the no-show deposit for an appointment via the active payment provider
 * (stub settles inline). On success: record the payment, mark the appointment
 * confirmed, and queue the WhatsApp confirmation.
 */
export async function payDeposit(formData: FormData): Promise<void> {
  const appointmentId = String(formData.get("appointmentId") ?? "");
  if (!appointmentId) redirect("/");

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = authPhone(user);
  if (!phone) redirect(`/login?next=/book/deposit/${appointmentId}`);

  const admin = createAdminClient();
  const { data: apptRaw } = await admin
    .from("appointments")
    .select("id, organization_id, branch_id, customer_id, starts_at, status, deposit_paid, services(name), branches(name, deposit_paise), customers(phone)")
    .eq("id", appointmentId)
    .maybeSingle();

  const a = apptRaw as unknown as {
    organization_id: string;
    branch_id: string;
    customer_id: string;
    starts_at: string;
    deposit_paid: boolean;
    services: { name: string } | null;
    branches: { name: string; deposit_paise: number } | null;
    customers: { phone: string } | null;
  } | null;

  if (!a || a.customers?.phone !== phone) redirect("/");
  if (a.deposit_paid) redirect(`/book/confirmed?id=${appointmentId}`);

  const amount = a.branches?.deposit_paise ?? 0;
  if (amount <= 0) {
    // Deposit was turned off in the meantime — just confirm.
    await admin.from("appointments").update({ status: "confirmed" }).eq("id", appointmentId);
    redirect(`/book/confirmed?id=${appointmentId}`);
  }

  const payment = await createPayment(admin, {
    organizationId: a.organization_id,
    branchId: a.branch_id,
    appointmentId,
    customerId: a.customer_id,
    purpose: "deposit",
    amountPaise: amount,
    customerPhone: phone,
  });

  if (!payment || payment.state !== "paid") {
    redirect(`/book/deposit/${appointmentId}?error=` + encodeURIComponent("Payment didn't go through. Please try again."));
  }

  await admin
    .from("appointments")
    .update({ status: "confirmed", deposit_paid: true, deposit_payment_id: payment.id })
    .eq("id", appointmentId);

  try {
    await enqueueMessage(admin, {
      organizationId: a.organization_id,
      branchId: a.branch_id,
      appointmentId,
      toPhone: phone,
      template: "booking_confirmation",
      body: bookingConfirmationText({
        salonName: a.branches?.name ?? "the salon",
        serviceName: a.services?.name ?? "your service",
        start: new Date(a.starts_at),
      }),
      payload: { appointmentId },
    });
  } catch {
    // swallow — booking is confirmed regardless.
  }

  redirect(`/book/confirmed?id=${appointmentId}`);
}
