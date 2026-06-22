"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getStaffContext } from "@/lib/staff/context";
import { enqueueMessage } from "@/lib/notify/outbox";
import { inSegment, renderTemplate, type SegmentId } from "@/lib/marketing/segments";

const SEGMENTS: SegmentId[] = ["all", "lapsed", "recent"];
const AUDIENCE_CAP = 2000;

/** Orgs the user administers (owner/manager somewhere in the org). */
function adminOrgIds(ctx: { memberships: { role: string; organization_id: string }[] }): Set<string> {
  return new Set(
    ctx.memberships.filter((m) => m.role === "owner" || m.role === "manager").map((m) => m.organization_id),
  );
}

/**
 * Send a one-off campaign to a segment: resolve the audience (customers with a
 * phone matching the segment), enqueue a personalised message each (service-role —
 * message_outbox is service-role write), and log the campaign with its counts.
 */
export async function sendCampaign(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const orgId = String(formData.get("organizationId") ?? "");
  if (!adminOrgIds(ctx).has(orgId)) redirect("/staff/marketing?error=" + encodeURIComponent("Unknown brand."));

  const name = String(formData.get("name") ?? "").trim() || "Campaign";
  const segment = (SEGMENTS.includes(String(formData.get("segment")) as SegmentId)
    ? String(formData.get("segment"))
    : "all") as SegmentId;
  const body = String(formData.get("body") ?? "").trim();
  if (!body) redirect("/staff/marketing?error=" + encodeURIComponent("Write a message first."));

  const supabase = createClient();

  // Salon name for {salon} templating.
  const { data: org } = await supabase.from("organizations").select("name").eq("id", orgId).maybeSingle();
  const salon = org?.name ?? "us";

  // Audience: customers + their last completed visit (RLS scopes to the user's org).
  const [{ data: custData }, { data: apptData }] = await Promise.all([
    supabase.from("customers").select("id, name, phone").eq("organization_id", orgId),
    supabase.from("appointments").select("customer_id, starts_at").eq("status", "completed"),
  ]);
  const lastVisit = new Map<string, string>();
  for (const a of (apptData ?? []) as { customer_id: string; starts_at: string }[]) {
    const cur = lastVisit.get(a.customer_id);
    if (!cur || a.starts_at > cur) lastVisit.set(a.customer_id, a.starts_at);
  }
  const customers = ((custData ?? []) as { id: string; name: string | null; phone: string }[])
    .filter((c) => c.phone && inSegment(segment, lastVisit.get(c.id) ?? null))
    .slice(0, AUDIENCE_CAP);

  const admin = createAdminClient();
  let sent = 0;
  for (const c of customers) {
    const ok = await enqueueMessage(admin, {
      organizationId: orgId,
      toPhone: c.phone,
      template: "marketing_campaign",
      body: renderTemplate(body, { name: c.name, salon }),
    });
    if (ok) sent++;
  }

  await supabase.from("campaigns").insert({
    organization_id: orgId,
    name,
    segment,
    body,
    audience_count: customers.length,
    sent_count: sent,
    status: "sent",
    created_by: ctx.userId,
    sent_at: new Date().toISOString(),
  });

  revalidatePath("/staff/marketing");
  redirect("/staff/marketing?sent=" + sent);
}

/** Create/update a lifecycle automation (birthday / win-back / festival). */
export async function saveAutomation(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const orgId = String(formData.get("organizationId") ?? "");
  if (!adminOrgIds(ctx).has(orgId)) redirect("/staff/marketing?error=" + encodeURIComponent("Unknown brand."));

  const kind = String(formData.get("kind") ?? "");
  if (!["birthday", "winback", "festival"].includes(kind)) redirect("/staff/marketing");

  let config: Record<string, unknown> = {};
  if (kind === "winback") {
    const days = parseInt(String(formData.get("days") ?? ""), 10);
    config = { days: Number.isFinite(days) && days > 0 ? days : 60 };
  } else if (kind === "festival") {
    const date = String(formData.get("date") ?? "").trim(); // YYYY-MM-DD from <input type=date>
    config = { date: date.length >= 10 ? date.slice(5, 10) : "", label: String(formData.get("label") ?? "").trim() };
  }

  const supabase = createClient();
  await supabase.from("automations").upsert(
    {
      organization_id: orgId,
      kind,
      is_enabled: String(formData.get("isEnabled") ?? "") === "true",
      config,
      body: String(formData.get("body") ?? "").trim(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,kind" },
  );
  revalidatePath("/staff/marketing");
  redirect("/staff/marketing");
}
