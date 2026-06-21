import { createClient } from "@supabase/supabase-js";

/**
 * Service-role Supabase client. SERVER-ONLY — never import into a Client
 * Component. Bypasses RLS, so it must only be used in trusted server code
 * (Server Actions, Route Handlers, Edge Functions) after validating input.
 *
 * Used for public/guest booking: a client isn't an org member, so the
 * membership-based RLS policies would block their writes.
 */
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
