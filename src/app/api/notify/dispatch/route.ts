import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchOutbox, enqueueDueReminders } from "@/lib/notify/outbox";
import { runAutomations } from "@/lib/marketing/run";

export const dynamic = "force-dynamic";

/**
 * Cron entrypoint: enqueue due reminders, then drain the message outbox through
 * the active BSP adapter. Protect with CRON_SECRET (header `x-cron-secret` or
 * `?key=`). Point a scheduler (Netlify Scheduled Function, GitHub Action,
 * cron-job.org, or Supabase pg_cron + http) at this every ~15 min.
 */
async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 503 });
  }
  const provided =
    req.headers.get("x-cron-secret") ?? new URL(req.url).searchParams.get("key");
  if (provided !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  const reminders = await enqueueDueReminders(admin);
  const marketing = await runAutomations(admin);
  const result = await dispatchOutbox(admin, 100);
  return NextResponse.json({ ok: true, remindersQueued: reminders, marketing, ...result });
}

export async function GET(req: NextRequest) {
  return run(req);
}
export async function POST(req: NextRequest) {
  return run(req);
}
