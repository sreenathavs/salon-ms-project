import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticate, json, apiError } from "@/lib/api/auth";
import { generateDaySlots, type TimeRange } from "@/lib/booking/slots";
import { priceForSlot } from "@/lib/pricing/dynamic";
import { loadPricingRules } from "@/lib/pricing/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/v1/availability?service=<id>&date=YYYY-MM-DD
 * Open slots for a service on an IST day, with the dynamic price per slot.
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req, "read");
  if (!auth.ok) return apiError(auth.status, auth.error);

  const sp = req.nextUrl.searchParams;
  const serviceId = sp.get("service") ?? sp.get("serviceId") ?? "";
  const date = sp.get("date") ?? "";
  if (!serviceId) return apiError(400, "Missing 'service' parameter.");
  if (!DATE_RE.test(date)) return apiError(400, "Missing or invalid 'date' (expected YYYY-MM-DD).");

  const admin = createAdminClient();
  const { data: service } = await admin
    .from("services")
    .select("id, name, organization_id, branch_id, duration_min, price_paise, is_active")
    .eq("id", serviceId)
    .maybeSingle();

  // Don't leak existence of services outside the key's scope.
  if (
    !service ||
    !service.is_active ||
    service.organization_id !== auth.ctx.organizationId ||
    (auth.ctx.branchId && service.branch_id !== auth.ctx.branchId)
  ) {
    return apiError(404, "Service not found.");
  }

  const dayStart = `${date}T00:00:00+05:30`;
  const dayEnd = `${date}T23:59:59+05:30`;
  const { data: appts } = await admin
    .from("appointments")
    .select("starts_at, ends_at")
    .eq("branch_id", service.branch_id)
    .neq("status", "cancelled")
    .gte("starts_at", dayStart)
    .lte("starts_at", dayEnd);
  const booked: TimeRange[] = (appts ?? []).map((a) => ({
    start: new Date(a.starts_at),
    end: new Date(a.ends_at),
  }));

  const rules = await loadPricingRules(admin, service.branch_id);
  const slots = generateDaySlots(date, service.duration_min, booked).map((start) => {
    const p = priceForSlot(service.price_paise, start, rules);
    return {
      start: start.toISOString(),
      price_paise: p.pricePaise,
      base_price_paise: p.basePaise,
      pricing_rule: p.rule ? p.rule.label : null,
    };
  });

  return json({
    service: { id: service.id, name: service.name, duration_min: service.duration_min, branch_id: service.branch_id },
    date,
    slots,
  });
}
