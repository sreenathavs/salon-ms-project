// Pluggable WhatsApp/SMS sender (BSP adapter).
//
// Real WhatsApp Business delivery needs a BSP (Gupshup/Interakt/AiSensy) and
// DLT-registered templates. Until those credentials exist, the `stub` adapter
// simulates delivery so the outbox pipeline runs end-to-end. A real adapter
// implements the same interface (POST to the BSP, return its message id).

export type SendInput = {
  toPhone: string;       // +91 E.164
  channel: "whatsapp" | "sms";
  template: string;      // DLT/template name for a real BSP
  body: string;          // rendered fallback text
  payload: Record<string, unknown>;
};

export type SendResult =
  | { ok: true; status: "sent" | "skipped"; providerMessageId?: string; provider: string }
  | { ok: false; error: string; provider: string };

export interface MessageSender {
  id: string;
  send(input: SendInput): Promise<SendResult>;
}

/** Simulates delivery: logs and marks the row 'sent' with provider='stub'. */
const stubSender: MessageSender = {
  id: "stub",
  async send(input) {
    console.info(`[wa:stub] → ${input.toPhone} [${input.template}] ${input.body.replace(/\n/g, " ⏎ ")}`);
    return { ok: true, status: "sent", providerMessageId: `stub-${Date.now()}`, provider: "stub" };
  },
};

/**
 * Resolve the active sender from env (WHATSAPP_BSP). Real BSPs aren't wired yet —
 * selecting one logs a warning and falls back to the stub.
 */
export function getSender(): MessageSender {
  const id = (process.env.WHATSAPP_BSP ?? "stub").toLowerCase();
  if (id !== "stub") {
    console.warn(`[wa] BSP "${id}" not implemented yet — using stub sender.`);
  }
  return stubSender;
}
