// WhatsApp notifications — manual-share fallback.
//
// Automated WhatsApp Business API messaging needs a BSP (Gupshup/Interakt/
// AiSensy) and DLT-registered templates (see PRD §5.8). Until that's wired, we
// generate a `wa.me` link so a staff member (or the customer) can send the
// confirmation/bill in one tap — the honest, compliant-by-default interim.

import { formatINR } from "@/lib/billing/gst";

/** Build a wa.me share link. With a phone, it pre-targets that chat. */
export function waLink(phoneE164: string | null, message: string): string {
  const num = (phoneE164 ?? "").replace(/\D/g, "");
  const text = encodeURIComponent(message);
  return num ? `https://wa.me/${num}?text=${text}` : `https://wa.me/?text=${text}`;
}

function formatWhen(start: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(start);
}

/** Booking confirmation message. */
export function bookingConfirmationText(opts: {
  salonName: string;
  serviceName: string;
  start: Date;
  customerName?: string | null;
}): string {
  const hi = opts.customerName ? `Hi ${opts.customerName}, ` : "";
  return (
    `${hi}your booking at ${opts.salonName} is confirmed ✨\n` +
    `${opts.serviceName}\n${formatWhen(opts.start)} (IST)\n\n` +
    `See you soon! Reply here to reschedule.`
  );
}

/** Appointment reminder (e.g. ~24h before). */
export function bookingReminderText(opts: {
  salonName: string;
  serviceName: string;
  start: Date;
  customerName?: string | null;
}): string {
  const hi = opts.customerName ? `Hi ${opts.customerName}, ` : "";
  return (
    `${hi}reminder: your ${opts.serviceName} at ${opts.salonName} is coming up ⏰\n` +
    `${formatWhen(opts.start)} (IST)\n\n` +
    `See you soon! Reply here to reschedule or cancel.`
  );
}

/** Post-visit review request. `reviewUrl` is the absolute /review/<id> link. */
export function reviewRequestText(opts: {
  salonName: string;
  reviewUrl: string;
  customerName?: string | null;
}): string {
  const hi = opts.customerName ? `Hi ${opts.customerName}, ` : "";
  return (
    `${hi}thanks for visiting ${opts.salonName}! 💜\n` +
    `We'd love a quick rating — it takes 10 seconds and helps us (and your artist) a lot:\n` +
    `${opts.reviewUrl}`
  );
}

/** Bill / invoice message. */
export function invoiceText(opts: {
  salonName: string;
  number: string;
  totalPaise: number;
}): string {
  return (
    `Thanks for visiting ${opts.salonName}! 💜\n` +
    `Invoice ${opts.number}\nTotal paid: ${formatINR(opts.totalPaise)}\n\n` +
    `Your GST bill is attached. See you next time!`
  );
}
