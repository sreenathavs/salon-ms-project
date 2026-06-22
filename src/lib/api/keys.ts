// API key minting & hashing — pure crypto helpers (Node runtime). The raw key is
// returned once to the caller and never stored; only its SHA-256 hash is kept.

import { randomBytes, createHash } from "crypto";

export const KEY_SCOPES = ["read", "write"] as const;
export type Scope = (typeof KEY_SCOPES)[number];

/** SHA-256 hex of a string (used to store/look up keys by hash). */
export function hashKey(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export type MintedKey = { raw: string; prefix: string; hash: string };

/** Mint a new key: `slm_<random>`. Returns the raw key (show once), its
 *  non-secret display prefix, and the hash to persist. */
export function mintKey(): MintedKey {
  const raw = "slm_" + randomBytes(30).toString("base64url"); // ~40 url-safe chars
  return { raw, prefix: raw.slice(0, 12), hash: hashKey(raw) };
}

/** Normalise a requested scope list to the known set (defaults to read-only). */
export function normaliseScopes(input: unknown): Scope[] {
  const arr = Array.isArray(input) ? input : [input];
  const out = KEY_SCOPES.filter((s) => arr.includes(s));
  return out.length > 0 ? out : ["read"];
}
