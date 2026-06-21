// Provider-agnostic payment interface.
//
// The app captures deposits/bills through this seam so no gateway is hard-coded.
// A `stub` adapter settles inline for dev/sandbox (no real charge); Razorpay /
// Cashfree implement the same interface and settle out-of-band via webhook.

export type PaymentProviderId = "stub" | "razorpay" | "cashfree";

export type CreateOrderInput = {
  amountPaise: number;
  /** ISO 4217 — INR for India. */
  currency?: "INR";
  purpose: "deposit" | "bill";
  /** Our reference (e.g. appointment id) echoed back on the order. */
  reference: string;
  customerPhone?: string | null;
};

export type CreatedOrder = {
  providerOrderId: string;
  /** Params the client checkout widget needs (key id, order id, …). Empty for stub. */
  clientParams?: Record<string, unknown>;
};

/** Result of verifying an inbound gateway webhook. */
export type WebhookResult = {
  providerOrderId: string;
  providerPaymentId: string;
  paid: boolean;
};

export interface PaymentProvider {
  id: PaymentProviderId;
  /**
   * True when there's no real redirect/checkout — settlement is immediate
   * (dev/sandbox). Real gateways are false and settle via verifyWebhook().
   */
  autoSettles: boolean;
  createOrder(input: CreateOrderInput): Promise<CreatedOrder>;
  /** Verify + parse a webhook. Throws on a bad signature. Absent for stub. */
  verifyWebhook?(rawBody: string, signature: string | null): WebhookResult;
}
