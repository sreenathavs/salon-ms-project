// Thin loader for active pricing rules — keeps DB access out of the pure engine
// (dynamic.ts). Pass any Supabase client; reads obey its RLS (rules are public-read).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { PricingRule } from "@/lib/pricing/dynamic";

/** Active pricing rules for a branch, mapped to the engine's shape. */
export async function loadPricingRules(supabase: SupabaseClient, branchId: string): Promise<PricingRule[]> {
  const { data } = await supabase
    .from("pricing_rules")
    .select("id, label, weekday_mask, start_hour, end_hour, adjust_pct, priority")
    .eq("branch_id", branchId)
    .eq("is_active", true);
  return ((data ?? []) as {
    id: string; label: string; weekday_mask: number; start_hour: number;
    end_hour: number; adjust_pct: number; priority: number;
  }[]).map((r) => ({
    id: r.id,
    label: r.label,
    weekdayMask: r.weekday_mask,
    startHour: r.start_hour,
    endHour: r.end_hour,
    adjustPct: r.adjust_pct,
    priority: r.priority,
  }));
}
