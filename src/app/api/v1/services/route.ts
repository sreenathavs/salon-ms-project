import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { authenticate, json, apiError } from "@/lib/api/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/services — active services for the key's org (and branch, if scoped). */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req, "read");
  if (!auth.ok) return apiError(auth.status, auth.error);

  const admin = createAdminClient();
  let q = admin
    .from("services")
    .select("id, name, category, price_paise, gst_rate, hsn_sac, duration_min, branch_id")
    .eq("organization_id", auth.ctx.organizationId)
    .eq("is_active", true)
    .order("name");
  if (auth.ctx.branchId) q = q.eq("branch_id", auth.ctx.branchId);

  const { data, error } = await q;
  if (error) return apiError(500, "Could not load services.");

  const services = (data ?? []).map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category,
    price_paise: s.price_paise,
    gst_rate: Number(s.gst_rate),
    hsn_sac: s.hsn_sac,
    duration_min: s.duration_min,
    branch_id: s.branch_id,
  }));
  return json({ services });
}
