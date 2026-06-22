// Lifecycle marketing automations — birthday / win-back / festival. Service-role
// (called from the cron dispatch route alongside reminders). Each fire enqueues a
// message_outbox row, with a marketing_sends dedupe row so it never repeats within
// its period. Pure matching lives in ./segments.

import type { SupabaseClient } from "@supabase/supabase-js";
import { enqueueMessage } from "@/lib/notify/outbox";
import { isBirthdayToday, isLapsed, istMonthDay, renderTemplate } from "./segments";

function istYearMonth(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" })
    .format(now)
    .slice(0, 7); // YYYY-MM
}
function istYear(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", timeZone: "Asia/Kolkata" }).format(now).slice(0, 4);
}

type Automation = {
  organization_id: string;
  kind: "birthday" | "winback" | "festival";
  is_enabled: boolean;
  config: { days?: number; date?: string; label?: string } | null;
  body: string;
};
type Customer = { id: string; name: string | null; phone: string; dob: string | null };

/**
 * Run every enabled automation across all orgs. Returns per-kind counts of newly
 * enqueued messages. Idempotent: a marketing_sends unique row gates each send.
 */
export async function runAutomations(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<{ birthday: number; winback: number; festival: number }> {
  const counts = { birthday: 0, winback: 0, festival: 0 };

  const { data: autoData } = await admin
    .from("automations")
    .select("organization_id, kind, is_enabled, config, body")
    .eq("is_enabled", true);
  const automations = (autoData ?? []) as Automation[];
  if (automations.length === 0) return counts;

  const orgIds = [...new Set(automations.map((a) => a.organization_id))];
  const { data: orgData } = await admin.from("organizations").select("id, name").in("id", orgIds);
  const orgName = new Map((orgData ?? []).map((o: { id: string; name: string }) => [o.id, o.name]));

  for (const orgId of orgIds) {
    const orgAutos = automations.filter((a) => a.organization_id === orgId && a.body.trim());
    if (orgAutos.length === 0) continue;
    const salon = orgName.get(orgId) ?? "us";

    const { data: custData } = await admin
      .from("customers")
      .select("id, name, phone, dob")
      .eq("organization_id", orgId);
    const customers = (custData ?? []) as Customer[];
    if (customers.length === 0) continue;

    // Last completed visit per customer (for win-back).
    const { data: apptData } = await admin
      .from("appointments")
      .select("customer_id, starts_at, status")
      .eq("organization_id", orgId)
      .eq("status", "completed");
    const lastVisit = new Map<string, string>();
    for (const a of (apptData ?? []) as { customer_id: string; starts_at: string }[]) {
      const cur = lastVisit.get(a.customer_id);
      if (!cur || a.starts_at > cur) lastVisit.set(a.customer_id, a.starts_at);
    }

    for (const auto of orgAutos) {
      let recipients: Customer[] = [];
      let dedupeKey = "";

      if (auto.kind === "birthday") {
        dedupeKey = `birthday-${istYearMonth(now)}`;
        recipients = customers.filter((c) => c.phone && isBirthdayToday(c.dob, now));
      } else if (auto.kind === "winback") {
        const days = Number(auto.config?.days) > 0 ? Number(auto.config!.days) : 60;
        dedupeKey = `winback-${istYearMonth(now)}`;
        recipients = customers.filter((c) => c.phone && isLapsed(lastVisit.get(c.id) ?? null, now, days));
      } else if (auto.kind === "festival") {
        const date = String(auto.config?.date ?? "");
        if (date !== istMonthDay(now)) continue; // only on the configured day
        dedupeKey = `festival-${date}-${istYear(now)}`;
        recipients = customers.filter((c) => c.phone);
      }

      for (const c of recipients) {
        // Claim the dedupe slot first; a conflict means we've already sent.
        const { error: dErr } = await admin.from("marketing_sends").insert({
          organization_id: orgId,
          customer_id: c.id,
          kind: auto.kind,
          dedupe_key: dedupeKey,
        });
        if (dErr) continue; // unique violation → already sent this period

        const ok = await enqueueMessage(admin, {
          organizationId: orgId,
          toPhone: c.phone,
          template: `marketing_${auto.kind}`,
          body: renderTemplate(auto.body, { name: c.name, salon }),
        });
        if (ok) counts[auto.kind]++;
      }
    }

    await admin
      .from("automations")
      .update({ last_run_at: now.toISOString() })
      .eq("organization_id", orgId)
      .eq("is_enabled", true);
  }

  return counts;
}
