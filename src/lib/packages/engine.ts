// Prepaid package helpers — pure functions, no I/O. A package is N prepaid
// sessions of one service; it's spent down one session at a time at checkout.

export type PackageState = {
  sessions_total: number;
  sessions_used: number;
  status: "active" | "used" | "expired" | "void";
  expires_at: string | null;
};

export function sessionsLeft(p: PackageState): number {
  return Math.max(0, p.sessions_total - p.sessions_used);
}

/** Can a session be redeemed now (active, sessions remaining, not expired)? */
export function isUsable(p: PackageState, now: Date = new Date()): boolean {
  if (p.status !== "active") return false;
  if (sessionsLeft(p) <= 0) return false;
  if (p.expires_at && new Date(p.expires_at) < now) return false;
  return true;
}

/** Display status (treats fully-used / lapsed active packages accordingly). */
export function effectiveStatus(p: PackageState, now: Date = new Date()): PackageState["status"] {
  if (p.status !== "active") return p.status;
  if (p.expires_at && new Date(p.expires_at) < now) return "expired";
  if (sessionsLeft(p) <= 0) return "used";
  return "active";
}

/** The status a package should be set to after consuming one more session. */
export function statusAfterConsume(p: { sessions_total: number; sessions_used: number }): PackageState["status"] {
  return Math.max(0, p.sessions_total - p.sessions_used) <= 1 ? "used" : "active";
}
