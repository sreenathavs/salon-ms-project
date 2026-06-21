// Outbound message outbox: enqueue + drain. Pairs with the BSP sender (bsp.ts)
// and the durable `message_outbox` table (migration 0009). Service-role only.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSender } from "./bsp";
import { bookingReminderText } from "./whatsapp";

/** Hours before the appointment to send a reminder. */
export const REMINDER_LEAD_HOURS = 24;

export type EnqueueInput = {
  organizationId: string;
  branchId?: string | null;
  appointmentId?: string | null;
  toPhone: string;
  channel?: "whatsapp" | "sms";
  template: string;
  body: string;
  payload?: Record<string, unknown>;
  scheduledAt?: Date;
};

/**
 * Queue a message. Returns true if a row was created. Duplicate (appointment,
 * template) rows are rejected by a unique index — we swallow that so callers can
 * enqueue idempotently.
 */
export async function enqueueMessage(admin: SupabaseClient, input: EnqueueInput): Promise<boolean> {
  if (!input.toPhone) return false;
  const { error } = await admin.from("message_outbox").insert({
    organization_id: input.organizationId,
    branch_id: input.branchId ?? null,
    appointment_id: input.appointmentId ?? null,
    to_phone: input.toPhone,
    channel: input.channel ?? "whatsapp",
    template: input.template,
    body: input.body,
    payload: input.payload ?? {},
    scheduled_at: (input.scheduledAt ?? new Date()).toISOString(),
  });
  return !error;
}

type OutboxRow = {
  id: string;
  to_phone: string;
  channel: "whatsapp" | "sms";
  template: string;
  body: string;
  payload: Record<string, unknown>;
  attempts: number;
};

/** Drain due queued messages through the active sender. Returns counts. */
export async function dispatchOutbox(
  admin: SupabaseClient,
  limit = 50,
): Promise<{ sent: number; skipped: number; failed: number }> {
  const { data } = await admin
    .from("message_outbox")
    .select("id, to_phone, channel, template, body, payload, attempts")
    .eq("status", "queued")
    .lte("scheduled_at", new Date().toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(limit);

  const rows = (data ?? []) as OutboxRow[];
  const sender = getSender();
  let sent = 0, skipped = 0, failed = 0;

  for (const r of rows) {
    const res = await sender.send({
      toPhone: r.to_phone,
      channel: r.channel,
      template: r.template,
      body: r.body,
      payload: r.payload ?? {},
    });

    if (res.ok) {
      if (res.status === "sent") sent++; else skipped++;
      await admin
        .from("message_outbox")
        .update({
          status: res.status,
          provider: res.provider,
          provider_message_id: res.providerMessageId ?? null,
          sent_at: res.status === "sent" ? new Date().toISOString() : null,
          attempts: r.attempts + 1,
          error: null,
        })
        .eq("id", r.id);
    } else {
      failed++;
      await admin
        .from("message_outbox")
        .update({ status: "failed", provider: res.provider, error: res.error, attempts: r.attempts + 1 })
        .eq("id", r.id);
    }
  }
  return { sent, skipped, failed };
}

/**
 * Enqueue reminders for upcoming appointments (within REMINDER_LEAD_HOURS) that
 * don't have one yet. Idempotent: re-running won't double-enqueue. Returns the
 * number of new reminders queued.
 */
export async function enqueueDueReminders(admin: SupabaseClient): Promise<number> {
  const now = new Date();
  const until = new Date(now.getTime() + REMINDER_LEAD_HOURS * 3600_000);

  const { data } = await admin
    .from("appointments")
    .select("id, organization_id, branch_id, starts_at, services(name), branches(name), customers(name, phone)")
    .in("status", ["booked", "confirmed"])
    .gt("starts_at", now.toISOString())
    .lte("starts_at", until.toISOString());

  const appts = (data ?? []) as unknown as {
    id: string;
    organization_id: string;
    branch_id: string;
    starts_at: string;
    services: { name: string } | null;
    branches: { name: string } | null;
    customers: { name: string | null; phone: string } | null;
  }[];
  if (appts.length === 0) return 0;

  // Skip appointments already reminded.
  const { data: existing } = await admin
    .from("message_outbox")
    .select("appointment_id")
    .eq("template", "booking_reminder")
    .in("appointment_id", appts.map((a) => a.id));
  const reminded = new Set((existing ?? []).map((r: { appointment_id: string | null }) => r.appointment_id));

  let queued = 0;
  for (const a of appts) {
    if (reminded.has(a.id) || !a.customers?.phone) continue;
    const ok = await enqueueMessage(admin, {
      organizationId: a.organization_id,
      branchId: a.branch_id,
      appointmentId: a.id,
      toPhone: a.customers.phone,
      template: "booking_reminder",
      body: bookingReminderText({
        salonName: a.branches?.name ?? "the salon",
        serviceName: a.services?.name ?? "your appointment",
        start: new Date(a.starts_at),
        customerName: a.customers.name,
      }),
      payload: { appointmentId: a.id },
    });
    if (ok) queued++;
  }
  return queued;
}
