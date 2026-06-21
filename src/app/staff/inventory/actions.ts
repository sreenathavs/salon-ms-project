"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function toPaise(rupees: unknown): number | null {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

/** Receive stock (a delivery). Adds qty and, if given, updates the unit cost. */
export async function receiveStock(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const qty = parseInt(String(formData.get("qty") ?? ""), 10);
  if (!productId || !Number.isFinite(qty) || qty <= 0) return;

  const supabase = createClient();
  const cost = toPaise(formData.get("cost"));
  if (cost !== null && cost > 0) {
    await supabase.from("products").update({ cost_paise: cost }).eq("id", productId);
  }
  await supabase.rpc("apply_stock_movement", {
    p_product_id: productId,
    p_delta: qty,
    p_reason: "purchase",
    p_note: String(formData.get("note") ?? "").trim() || null,
  });
  revalidatePath("/staff/inventory");
}

/** Manually correct on-hand stock (stock take, breakage, etc.). Delta may be ±. */
export async function adjustStock(formData: FormData): Promise<void> {
  const productId = String(formData.get("productId") ?? "");
  const delta = parseInt(String(formData.get("delta") ?? ""), 10);
  if (!productId || !Number.isFinite(delta) || delta === 0) return;

  const supabase = createClient();
  await supabase.rpc("apply_stock_movement", {
    p_product_id: productId,
    p_delta: delta,
    p_reason: "adjustment",
    p_note: String(formData.get("note") ?? "").trim() || null,
  });
  revalidatePath("/staff/inventory");
}
