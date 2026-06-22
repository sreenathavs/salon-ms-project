// Settle a single payment link through the provider seam, then flip the invoice to
// 'paid' once no share is left pending. Server-only, service-role (the payer isn't
// an org member) — used by the public /pay/[token] page.

import type { SupabaseClient } from "@supabase/supabase-js";
import { createPayment } from "./index";
import { allLinksSettled, type PaymentLinkState } from "./links";

export type SettleResult = "paid" | "already" | "notfound" | "failed";

/**
 * Mark a link paid: capture a 'bill' payment via the active provider (stub settles
 * inline), stamp the link, and settle the invoice if every share is now done.
 * Idempotent — a link that's already paid returns "already".
 */
export async function settlePaymentLink(admin: SupabaseClient, token: string): Promise<SettleResult> {
  const { data: link } = await admin
    .from("payment_links")
    .select("id, organization_id, branch_id, invoice_id, customer_id, amount_paise, status")
    .eq("token", token)
    .maybeSingle();
  if (!link) return "notfound";
  if (link.status !== "pending") return "already";

  const customerPhone = link.customer_id
    ? ((await admin.from("customers").select("phone").eq("id", link.customer_id).maybeSingle()).data?.phone ?? null)
    : null;

  const payment = await createPayment(admin, {
    organizationId: link.organization_id,
    branchId: link.branch_id,
    invoiceId: link.invoice_id,
    customerId: link.customer_id,
    purpose: "bill",
    amountPaise: link.amount_paise,
    customerPhone,
  });
  if (!payment || payment.state !== "paid") return "failed";

  await admin
    .from("payment_links")
    .update({ status: "paid", payment_id: payment.id, paid_at: new Date().toISOString() })
    .eq("id", link.id);

  // Settle the invoice when no share remains pending.
  const { data: siblings } = await admin
    .from("payment_links")
    .select("amount_paise, status")
    .eq("invoice_id", link.invoice_id);
  if (allLinksSettled((siblings ?? []) as PaymentLinkState[])) {
    await admin
      .from("invoices")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", link.invoice_id)
      .eq("status", "unpaid");
  }

  return "paid";
}
