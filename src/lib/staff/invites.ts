import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Claim any pending staff invites for this mobile number, creating memberships.
 * Runs service-role: the invitee isn't a member yet, so RLS would hide the
 * invites and block the membership insert. Idempotent — already-claimed invites
 * and existing memberships are skipped. Returns how many memberships were added.
 */
export async function claimInvites(userId: string, phone: string | null): Promise<number> {
  if (!phone) return 0;
  const admin = createAdminClient();

  const { data: invites } = await admin
    .from("staff_invites")
    .select("id, organization_id, branch_id, role")
    .eq("phone", phone)
    .is("claimed_at", null);
  if (!invites || invites.length === 0) return 0;

  let added = 0;
  for (const inv of invites) {
    // Skip if a matching membership already exists.
    let q = admin
      .from("memberships")
      .select("id")
      .eq("user_id", userId)
      .eq("organization_id", inv.organization_id);
    q = inv.branch_id ? q.eq("branch_id", inv.branch_id) : q.is("branch_id", null);
    const { data: existing } = await q.maybeSingle();

    if (!existing) {
      const { error } = await admin.from("memberships").insert({
        user_id: userId,
        organization_id: inv.organization_id,
        branch_id: inv.branch_id,
        role: inv.role,
      });
      if (!error) added++;
    }
    await admin.from("staff_invites").update({ claimed_at: new Date().toISOString() }).eq("id", inv.id);
  }
  return added;
}
