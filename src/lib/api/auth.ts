// Bearer-key authentication + scoping + rate limiting for the public /api/v1
// surface. Partners present `Authorization: Bearer slm_…`; we hash it, look up an
// active key with the service-role client (they have no Supabase session), and
// enforce the key's org/branch/scope in code. RLS does not apply to these reads.

import { NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashKey, type Scope } from "@/lib/api/keys";

const RATE_LIMIT = 120; // requests…
const RATE_WINDOW_SECONDS = 60; // …per minute, per key

export type ApiKeyContext = {
  keyId: string;
  organizationId: string;
  branchId: string | null;
  scopes: string[];
};

export type AuthResult =
  | { ok: true; ctx: ApiKeyContext }
  | { ok: false; status: number; error: string };

function bearer(req: NextRequest): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1].trim() : null;
}

/** Authenticate a request and require `scope`. Returns a context or an error. */
export async function authenticate(req: NextRequest, scope: Scope): Promise<AuthResult> {
  const raw = bearer(req);
  if (!raw) return { ok: false, status: 401, error: "Missing API key. Send 'Authorization: Bearer <key>'." };

  const admin = createAdminClient();
  const { data: key } = await admin
    .from("api_keys")
    .select("id, organization_id, branch_id, scopes, is_active")
    .eq("key_hash", hashKey(raw))
    .maybeSingle();

  if (!key || !key.is_active) return { ok: false, status: 401, error: "Invalid or revoked API key." };
  if (!(key.scopes as string[]).includes(scope)) {
    return { ok: false, status: 403, error: `This key lacks the '${scope}' scope.` };
  }

  // Atomic rate-limit + last-used stamp.
  const { data: allowed } = await admin.rpc("api_key_touch", {
    p_key_id: key.id,
    p_limit: RATE_LIMIT,
    p_window_seconds: RATE_WINDOW_SECONDS,
  });
  if (allowed === false) {
    return { ok: false, status: 429, error: `Rate limit exceeded (${RATE_LIMIT}/min). Slow down.` };
  }

  return {
    ok: true,
    ctx: {
      keyId: key.id,
      organizationId: key.organization_id,
      branchId: key.branch_id ?? null,
      scopes: key.scopes as string[],
    },
  };
}

/** JSON response with the standard headers. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function apiError(status: number, error: string): Response {
  return json({ error }, status);
}
