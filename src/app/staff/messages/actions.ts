"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffContext } from "@/lib/staff/context";
import { dispatchOutbox, enqueueDueReminders } from "@/lib/notify/outbox";

/**
 * Staff-triggered drain of the message outbox (handy in dev / without a cron).
 * Admin-gated; runs the same enqueue-reminders + dispatch the cron route does,
 * via the service-role client.
 */
export async function runDispatchNow(): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const admin = createAdminClient();
  await enqueueDueReminders(admin);
  await dispatchOutbox(admin, 100);
  revalidatePath("/staff/messages");
}
