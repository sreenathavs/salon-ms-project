"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { mintKey, normaliseScopes } from "@/lib/api/keys";

const REVEAL_COOKIE = "slm_new_api_key";

function err(msg: string): never {
  redirect("/staff/api?error=" + encodeURIComponent(msg));
}

/** Mint a new API key (admin only). The raw key is shown once via a one-time,
 *  httpOnly cookie — it is never stored (only its hash is). */
export async function createKey(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");

  const label = String(formData.get("label") ?? "").trim();
  if (!label) err("Give the key a name.");

  // Resolve the org from the chosen branch (or default to the first branch's org).
  const branchId = String(formData.get("branchId") ?? "").trim() || null;
  const branch = branchId
    ? ctx.branches.find((b) => b.id === branchId)
    : ctx.branches[0];
  if (!branch) err("No branch available.");
  const orgId = branch.organization_id;

  const scopes = normaliseScopes(formData.getAll("scope"));
  const { raw, prefix, hash } = mintKey();

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await supabase.from("api_keys").insert({
    organization_id: orgId,
    branch_id: branchId,
    label,
    key_prefix: prefix,
    key_hash: hash,
    scopes,
    created_by: user?.id ?? null,
  });
  if (error) err("Could not create the key.");

  // Reveal the raw key exactly once. httpOnly so it isn't readable by client JS;
  // short-lived; cleared by the "Done" button.
  cookies().set(REVEAL_COOKIE, raw, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/staff/api",
    maxAge: 300,
  });

  revalidatePath("/staff/api");
  redirect("/staff/api?created=1");
}

/** Revoke (deactivate) a key — its access stops immediately. */
export async function revokeKey(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const id = String(formData.get("keyId") ?? "");
  const supabase = createClient();
  await supabase.from("api_keys").update({ is_active: false }).eq("id", id);
  revalidatePath("/staff/api");
  redirect("/staff/api");
}

/** Permanently delete a key row. */
export async function deleteKey(formData: FormData): Promise<void> {
  const ctx = await getStaffContext();
  if (!ctx || !ctx.isAdmin) redirect("/staff");
  const id = String(formData.get("keyId") ?? "");
  const supabase = createClient();
  await supabase.from("api_keys").delete().eq("id", id);
  revalidatePath("/staff/api");
  redirect("/staff/api");
}

/** Dismiss the one-time key reveal (clears the cookie). */
export async function dismissReveal(): Promise<void> {
  cookies().delete(REVEAL_COOKIE);
  redirect("/staff/api");
}
