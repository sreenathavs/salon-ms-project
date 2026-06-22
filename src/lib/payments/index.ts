import type { SupabaseClient } from "@supabase/supabase-js";
import type { CreateOrderInput, PaymentProvider } from "./provider";
import { stubProvider } from "./stub";

export * from "./provider";

/**
 * Resolve the active payment provider from env (PAYMENT_PROVIDER). Razorpay /
 * Cashfree aren't wired yet — selecting them logs a warning and falls back to
 * the stub so dev/sandbox keeps working until real keys + adapters land.
 */
export function getPaymentProvider(): PaymentProvider {
  const id = (process.env.PAYMENT_PROVIDER ?? "stub").toLowerCase();
  switch (id) {
    case "razorpay":
    case "cashfree":
      console.warn(`[payments] provider "${id}" not implemented yet — using stub.`);
      return stubProvider;
    case "stub":
    default:
      return stubProvider;
  }
}

export type RecordedPayment = {
  id: string;
  state: string;
  providerOrderId: string;
};

/**
 * Create a payment: ask the provider for an order, persist a `payments` row, and
 * — for auto-settling providers (stub) — mark it paid inline. Service-role only
 * (customer-facing). Returns the row + whether it's already settled.
 */
export async function createPayment(
  admin: SupabaseClient,
  args: {
    organizationId: string;
    branchId: string;
    appointmentId?: string | null;
    invoiceId?: string | null;
    customerId?: string | null;
    purpose: "deposit" | "bill";
    amountPaise: number;
    customerPhone?: string | null;
  },
): Promise<RecordedPayment | null> {
  const provider = getPaymentProvider();
  const order = await provider.createOrder({
    amountPaise: args.amountPaise,
    currency: "INR",
    purpose: args.purpose,
    reference: args.invoiceId ?? args.appointmentId ?? args.organizationId,
    customerPhone: args.customerPhone,
  } satisfies CreateOrderInput);

  const settled = provider.autoSettles;
  const { data, error } = await admin
    .from("payments")
    .insert({
      organization_id: args.organizationId,
      branch_id: args.branchId,
      appointment_id: args.appointmentId ?? null,
      invoice_id: args.invoiceId ?? null,
      customer_id: args.customerId ?? null,
      purpose: args.purpose,
      provider: provider.id,
      provider_order_id: order.providerOrderId,
      provider_payment_id: settled ? `${provider.id}_settled` : null,
      amount_paise: args.amountPaise,
      state: settled ? "paid" : "created",
      updated_at: new Date().toISOString(),
    })
    .select("id, state, provider_order_id")
    .single();

  if (error || !data) return null;
  return { id: data.id, state: data.state, providerOrderId: data.provider_order_id };
}
