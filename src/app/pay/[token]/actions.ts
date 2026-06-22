"use server";

import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { settlePaymentLink } from "@/lib/payments/settleLink";

/**
 * Settle a payment link from the public page. Uses the active provider (stub
 * settles inline; a real gateway would redirect to checkout and settle via
 * webhook). Service-role — the payer isn't an org member.
 */
export async function payLink(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "").trim();
  if (!token) redirect("/");

  const admin = createAdminClient();
  const result = await settlePaymentLink(admin, token);

  if (result === "notfound") redirect("/");
  if (result === "failed") {
    redirect(`/pay/${token}?error=` + encodeURIComponent("Payment didn't go through. Please try again."));
  }
  redirect(`/pay/${token}?done=1`);
}
