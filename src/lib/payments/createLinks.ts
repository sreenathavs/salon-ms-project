// Create the payment links that collect an invoice balance (one link, or several
// that split it). Server-only; pure split math lives in ./links. Tokens are
// unguessable so the public /pay/[token] page can be shared without auth.

import { randomBytes } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { splitEqually } from "./links";

function newToken(): string {
  return randomBytes(12).toString("hex"); // 96 bits, URL-safe
}

type CreateLinksArgs = {
  organizationId: string;
  branchId: string;
  invoiceId: string;
  customerId: string | null;
  amountPaise: number;
  ways: number;
  createdBy: string | null;
};

/**
 * Insert `ways` pending payment links over `amountPaise` (summing exactly to it).
 * A single link is labelled "Full payment"; a split is "Share i of n". Returns the
 * inserted rows ({ token, label, amount_paise }), or [] if nothing to collect.
 */
export async function createPaymentLinks(
  supabase: SupabaseClient,
  { organizationId, branchId, invoiceId, customerId, amountPaise, ways, createdBy }: CreateLinksArgs,
): Promise<{ token: string; label: string; amount_paise: number }[]> {
  if (amountPaise <= 0) return [];
  const parts = splitEqually(amountPaise, ways);

  const rows = parts.map((amount, i) => ({
    organization_id: organizationId,
    branch_id: branchId,
    invoice_id: invoiceId,
    customer_id: customerId,
    token: newToken(),
    label: parts.length > 1 ? `Share ${i + 1} of ${parts.length}` : "Full payment",
    amount_paise: amount,
    created_by: createdBy,
  }));

  const { data } = await supabase
    .from("payment_links")
    .insert(rows)
    .select("token, label, amount_paise");
  return (data ?? []) as { token: string; label: string; amount_paise: number }[];
}
