import { createClient } from "@/lib/supabase/server";

export type Membership = {
  role: string;
  organization_id: string;
  branch_id: string | null;
};

export type BranchRef = { id: string; name: string; organization_id: string };

export type StaffContext = {
  userId: string;
  /** Verified mobile in +91 E.164, or null. */
  phone: string | null;
  memberships: Membership[];
  /** Branches the staff member can act on (RLS-scoped; org-wide roles see all). */
  branches: BranchRef[];
  /** True if the user is an owner or manager somewhere. */
  isAdmin: boolean;
};

/** Normalise a Supabase auth phone to +91 E.164 form. */
export function authPhone(user: { phone?: string | null } | null): string | null {
  if (!user?.phone) return null;
  return `+${user.phone.replace(/^\+/, "")}`;
}

/**
 * Resolve the current staff context (membership + accessible branches). Returns
 * null when nobody is logged in. Pages decide whether to redirect to /login or
 * show the "set up your salon" onboarding when there are no memberships.
 */
export async function getStaffContext(): Promise<StaffContext | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: memberships } = await supabase
    .from("memberships")
    .select("role, organization_id, branch_id");

  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, organization_id")
    .order("name");

  const mems = (memberships ?? []) as Membership[];
  return {
    userId: user.id,
    phone: authPhone(user),
    memberships: mems,
    branches: (branches ?? []) as BranchRef[],
    isAdmin: mems.some((m) => m.role === "owner" || m.role === "manager"),
  };
}
