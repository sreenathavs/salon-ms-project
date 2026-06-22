"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { feeBreakdown } from "@/lib/franchise/engine";

function toPaise(rupees: unknown): number {
  const n = parseFloat(String(rupees ?? ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}
function toPct(raw: unknown): number {
  const n = parseFloat(String(raw ?? ""));
  return Number.isFinite(n) && n >= 0 ? Math.min(100, n) : 0;
}

/** Orgs where this user is HQ (an org-wide owner — branch_id null, role owner). */
function hqOrgIds(ctx: { memberships: { role: string; organization_id: string; branch_id: string | null }[] }): Set<string> {
  return new Set(
    ctx.memberships.filter((m) => m.role === "owner" && m.branch_id === null).map((m) => m.organization_id),
  );
}

/** Valid 'YYYY-MM', defaulting to the current IST month. */
function normaliseMonth(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" })
    .format(new Date())
    .slice(0, 7);
}

/** Set a branch's franchise terms (HQ only). */
export async function setFranchiseTerms(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const branchId = String(formData.get("branchId") ?? "");
  const branch = ctx.branches.find((b) => b.id === branchId);
  if (!branch || !hq.has(branch.organization_id)) {
    redirect("/staff/franchise?error=" + encodeURIComponent("Only HQ can set franchise terms."));
  }

  const supabase = createClient();
  await supabase
    .from("branches")
    .update({
      is_franchise: String(formData.get("isFranchise") ?? "") === "true",
      royalty_pct: toPct(formData.get("royaltyPct")),
      brand_fee_paise: toPaise(formData.get("brandFee")),
    })
    .eq("id", branchId);
  revalidatePath("/staff/franchise");
  redirect("/staff/franchise");
}

/**
 * Generate (or refresh) royalty statements for a month across every franchised
 * branch HQ owns. Basis = net sales (ex-GST taxable value) of paid invoices in the
 * IST month window. Upserts one statement per branch/period. HQ only.
 */
export async function generateStatements(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);
  if (hq.size === 0) redirect("/staff/franchise?error=" + encodeURIComponent("Only HQ can generate statements."));

  const month = normaliseMonth(formData.get("month"));
  const [y, m] = month.split("-").map(Number);
  const start = `${month}-01T00:00:00+05:30`;
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  const end = `${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00+05:30`;

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: brData } = await supabase
    .from("branches")
    .select("id, organization_id, royalty_pct, brand_fee_paise, is_franchise")
    .eq("is_franchise", true);
  const branches = ((brData ?? []) as {
    id: string; organization_id: string; royalty_pct: number; brand_fee_paise: number;
  }[]).filter((b) => hq.has(b.organization_id));

  for (const b of branches) {
    const { data: invs } = await supabase
      .from("invoices")
      .select("subtotal_paise")
      .eq("branch_id", b.id)
      .eq("status", "paid")
      .gte("created_at", start)
      .lt("created_at", end);
    const basis = ((invs ?? []) as { subtotal_paise: number }[]).reduce((s, i) => s + i.subtotal_paise, 0);
    const fee = feeBreakdown(basis, Number(b.royalty_pct), b.brand_fee_paise);

    await supabase.from("royalty_statements").upsert(
      {
        organization_id: b.organization_id,
        branch_id: b.id,
        period_month: month,
        revenue_basis_paise: basis,
        royalty_pct: b.royalty_pct,
        royalty_paise: fee.royaltyPaise,
        brand_fee_paise: fee.brandFeePaise,
        gst_paise: fee.gstPaise,
        total_paise: fee.totalPaise,
        generated_by: user?.id ?? null,
        generated_at: new Date().toISOString(),
      },
      { onConflict: "branch_id,period_month" },
    );
  }

  revalidatePath("/staff/franchise");
  redirect(`/staff/franchise?month=${month}`);
}

/** Record collection against a statement (HQ only). Full or partial. */
export async function markStatementPaid(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/staff");
  const hq = hqOrgIds(ctx);

  const statementId = String(formData.get("statementId") ?? "");
  if (!statementId) return;
  const supabase = createClient();
  const { data: st } = await supabase
    .from("royalty_statements")
    .select("organization_id, total_paise, amount_paid_paise")
    .eq("id", statementId)
    .maybeSingle();
  if (!st || !hq.has(st.organization_id)) {
    redirect("/staff/franchise?error=" + encodeURIComponent("Only HQ can record collection."));
  }

  const full = String(formData.get("full") ?? "") === "true";
  const add = full ? Math.max(0, st!.total_paise - st!.amount_paid_paise) : toPaise(formData.get("amount"));
  if (add <= 0) redirect("/staff/franchise");

  const paid = st!.amount_paid_paise + add;
  await supabase
    .from("royalty_statements")
    .update({
      amount_paid_paise: paid,
      status: paid >= st!.total_paise ? "paid" : "issued",
      paid_at: paid >= st!.total_paise ? new Date().toISOString() : null,
    })
    .eq("id", statementId);
  revalidatePath("/staff/franchise");
  redirect("/staff/franchise");
}
