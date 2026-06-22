// Pure logic for HQ master-catalog → branch push.
// No I/O — the action layer reads/writes Supabase and calls these to decide
// exactly what each branch service row should become.

export type MasterService = {
  id: string;
  name: string;
  category: string | null;
  price_paise: number;
  gst_rate: number;
  hsn_sac: string | null;
  duration_min: number;
  price_locked: boolean;
};

/** The branch-side service we may already have for a given master. */
export type LinkedService = {
  id: string;
  price_paise: number;
  price_overridden: boolean;
};

/** Brand attributes that ALWAYS follow the master on every push. */
export function brandFields(m: MasterService): {
  name: string;
  category: string | null;
  gst_rate: number;
  hsn_sac: string | null;
  duration_min: number;
} {
  return {
    name: m.name,
    category: m.category,
    gst_rate: m.gst_rate,
    hsn_sac: m.hsn_sac,
    duration_min: m.duration_min,
  };
}

/**
 * Whether a push should overwrite the branch's price with the master price.
 *  - new branch service        → adopt the master price
 *  - master price is locked     → force the master price (HQ guardrail)
 *  - otherwise                  → keep the branch's local price (override preserved)
 */
export function shouldSyncPrice(m: MasterService, existing: LinkedService | null): boolean {
  if (!existing) return true;
  if (m.price_locked) return true;
  return !existing.price_overridden;
}

/** What an existing linked service should become on a push (null = no row yet → insert). */
export function pushPatch(
  m: MasterService,
  existing: LinkedService | null,
): Record<string, unknown> {
  const patch: Record<string, unknown> = { ...brandFields(m), master_service_id: m.id };
  if (shouldSyncPrice(m, existing)) {
    patch.price_paise = m.price_paise;
    // A locked push reclaims the price — drop any prior local override.
    if (m.price_locked) patch.price_overridden = false;
  }
  return patch;
}

/** Can a branch edit this service's price locally? (false once HQ locks it.) */
export function canLocalisePrice(m: Pick<MasterService, "price_locked"> | null): boolean {
  return m === null || !m.price_locked;
}

export type PushResult = { created: number; updated: number; branches: number };

export function emptyResult(branches: number): PushResult {
  return { created: 0, updated: 0, branches };
}
