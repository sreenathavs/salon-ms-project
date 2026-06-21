import type { SupabaseClient } from "@supabase/supabase-js";
import { effectiveRate, commissionPaise } from "./engine";

export type RecordEarningsInput = {
  organizationId: string;
  branchId: string;
  /** The stylist who earns the commission/tip. Null = nothing to attribute. */
  stylistId: string | null;
  invoiceId: string;
  /** Ex-GST, post-discount service value (paise) for service commission. */
  serviceTaxablePaise: number;
  /** Ex-GST, post-discount retail value (paise) for product commission. */
  productTaxablePaise: number;
  /** Tip collected on the bill (paise). */
  tipPaise: number;
};

/**
 * Compute and persist a stylist's earnings for one bill into commission_entries.
 * Rates resolve per-stylist with a branch-default fallback. Runs as the staff
 * member (RLS scopes the write to their branch). No-op without a stylist.
 */
export async function recordEarnings(
  supabase: SupabaseClient,
  input: RecordEarningsInput,
): Promise<void> {
  if (!input.stylistId) return;

  const [{ data: stylist }, { data: branch }] = await Promise.all([
    supabase
      .from("stylists")
      .select("service_commission_pct, product_commission_pct")
      .eq("id", input.stylistId)
      .single(),
    supabase
      .from("branches")
      .select("default_service_commission_pct, default_product_commission_pct")
      .eq("id", input.branchId)
      .single(),
  ]);

  const svcRate = effectiveRate(stylist?.service_commission_pct, branch?.default_service_commission_pct ?? 0);
  const prodRate = effectiveRate(stylist?.product_commission_pct, branch?.default_product_commission_pct ?? 0);

  const rows: {
    organization_id: string;
    branch_id: string;
    stylist_id: string;
    invoice_id: string;
    kind: "service_commission" | "product_commission" | "tip";
    base_paise: number;
    rate_pct: number;
    amount_paise: number;
  }[] = [];

  const base = (kind: typeof rows[number]["kind"], basePaise: number, ratePct: number) => {
    const amount = commissionPaise(basePaise, ratePct);
    if (amount > 0) {
      rows.push({
        organization_id: input.organizationId,
        branch_id: input.branchId,
        stylist_id: input.stylistId!,
        invoice_id: input.invoiceId,
        kind,
        base_paise: basePaise,
        rate_pct: ratePct,
        amount_paise: amount,
      });
    }
  };

  base("service_commission", input.serviceTaxablePaise, svcRate);
  base("product_commission", input.productTaxablePaise, prodRate);

  if (input.tipPaise > 0) {
    rows.push({
      organization_id: input.organizationId,
      branch_id: input.branchId,
      stylist_id: input.stylistId,
      invoice_id: input.invoiceId,
      kind: "tip",
      base_paise: input.tipPaise,
      rate_pct: 0,
      amount_paise: input.tipPaise,
    });
  }

  if (rows.length > 0) {
    await supabase.from("commission_entries").insert(rows);
  }
}
