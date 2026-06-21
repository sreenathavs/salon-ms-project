import { randomUUID } from "crypto";
import type { PaymentProvider } from "./provider";

/**
 * Sandbox payment provider. Creates a fake order and settles immediately — no
 * money moves. Lets the deposit/checkout flows run end-to-end in dev before a
 * real gateway (Razorpay/Cashfree) is wired. Never use in production.
 */
export const stubProvider: PaymentProvider = {
  id: "stub",
  autoSettles: true,
  async createOrder() {
    return { providerOrderId: `stub_${randomUUID()}` };
  },
};
