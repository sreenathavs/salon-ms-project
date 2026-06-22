// Marketing segments & message templating — pure functions, no I/O.
// "Last visit" is the ISO timestamp of a customer's most recent completed visit
// (null = never visited). All date reasoning is in IST.

export type SegmentId = "all" | "lapsed" | "recent";

export const LAPSED_DAYS = 60; // no visit in this long → win-back target
export const RECENT_DAYS = 30; // visited within this → active

/** Whole days between an ISO instant and now (null if no date). */
export function daysSince(iso: string | null, now: Date = new Date()): number | null {
  if (!iso) return null;
  return Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
}

/** Had a visit, but longer than `days` ago (a win-back candidate). */
export function isLapsed(lastVisit: string | null, now: Date = new Date(), days = LAPSED_DAYS): boolean {
  const d = daysSince(lastVisit, now);
  return d !== null && d >= days;
}

/** Visited within `days` (an active/recent customer). */
export function isRecent(lastVisit: string | null, now: Date = new Date(), days = RECENT_DAYS): boolean {
  const d = daysSince(lastVisit, now);
  return d !== null && d <= days;
}

/** Does a customer fall in a campaign segment? */
export function inSegment(segment: SegmentId, lastVisit: string | null, now: Date = new Date()): boolean {
  switch (segment) {
    case "lapsed": return isLapsed(lastVisit, now);
    case "recent": return isRecent(lastVisit, now);
    case "all":
    default: return true;
  }
}

export function segmentLabel(segment: SegmentId): string {
  switch (segment) {
    case "lapsed": return `Lapsed (no visit in ${LAPSED_DAYS}+ days)`;
    case "recent": return `Active (visited in ${RECENT_DAYS} days)`;
    case "all":
    default: return "All customers";
  }
}

/** Today's MM-DD in IST (for birthday / festival matching). */
export function istMonthDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" })
    .format(now); // "MM-DD"
}

/** Is a date-of-birth's month-day today (IST)? `dob` is 'YYYY-MM-DD'. */
export function isBirthdayToday(dob: string | null, now: Date = new Date()): boolean {
  if (!dob || dob.length < 10) return false;
  return dob.slice(5, 10) === istMonthDay(now);
}

/** Fill a message template: {name} → customer name (or "there"), {salon} → brand. */
export function renderTemplate(body: string, vars: { name?: string | null; salon?: string }): string {
  return body
    .replace(/\{name\}/g, vars.name?.trim() || "there")
    .replace(/\{salon\}/g, vars.salon ?? "us");
}
