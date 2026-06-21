// Slot generation for the booking flow.
// Pure functions — no I/O — so they're easy to reason about and test.

export type TimeRange = { start: Date; end: Date };

const IST_OFFSET = "+05:30"; // Asia/Kolkata has no DST.

/**
 * Build a Date for a given wall-clock time on `dateISO` (YYYY-MM-DD) in IST.
 */
export function istDateTime(dateISO: string, hour: number, minute = 0): Date {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${dateISO}T${hh}:${mm}:00${IST_OFFSET}`);
}

function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Generate bookable slots for one day.
 *
 * @param dateISO      day in YYYY-MM-DD (IST)
 * @param durationMin  service length in minutes (also the slot step)
 * @param booked       existing appointments to exclude (overlapping)
 * @param opts         business hours + lead time
 */
export function generateDaySlots(
  dateISO: string,
  durationMin: number,
  booked: TimeRange[] = [],
  opts: { openHour?: number; closeHour?: number; now?: Date } = {},
): Date[] {
  const openHour = opts.openHour ?? 10;
  const closeHour = opts.closeHour ?? 20;
  const now = opts.now ?? new Date();

  const open = istDateTime(dateISO, openHour);
  const close = istDateTime(dateISO, closeHour);
  const stepMs = durationMin * 60_000;

  const slots: Date[] = [];
  for (let t = open.getTime(); t + stepMs <= close.getTime(); t += stepMs) {
    const start = new Date(t);
    const end = new Date(t + stepMs);

    if (start <= now) continue; // no past / same-instant slots
    if (booked.some((b) => overlaps({ start, end }, b))) continue;

    slots.push(start);
  }
  return slots;
}

/** "2:30 PM" style label in IST. */
export function formatSlotTime(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(d);
}
