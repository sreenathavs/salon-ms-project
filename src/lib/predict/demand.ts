// Demand forecasting & smart scheduling — pure, deterministic, on-device. No
// LLM, no external service: historical appointments reveal the weekly rhythm,
// and the rhythm forecasts the days ahead. All buckets are in IST.

const WD_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export type Appt = { at: string }; // ISO starts_at of a slot that held demand (not cancelled)

export type IstParts = { weekday: number; hour: number };

/** IST weekday (0=Mon … 6=Sun) and hour (0–23) of an ISO instant. */
export function istParts(iso: string): IstParts {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", weekday: "short", hour: "2-digit", hour12: false,
  }).formatToParts(new Date(iso));
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  let hour = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
  if (hour === 24) hour = 0; // some environments render midnight as "24"
  return { weekday: WD_INDEX[wd] ?? 0, hour };
}

export type Cell = { weekday: number; hour: number; count: number; perWeek: number };

export type Grid = {
  byCell: Map<string, Cell>; // key `${weekday}:${hour}`
  cells: Cell[]; // non-empty cells only
  minHour: number;
  maxHour: number;
  total: number;
  peakPerWeek: number; // busiest cell's perWeek (for colour scaling)
};

const cellKey = (wd: number, hour: number) => `${wd}:${hour}`;

/** Weekday × hour demand grid, averaged over the number of weeks observed. */
export function demandGrid(appts: Appt[], weeks: number): Grid {
  const w = Math.max(1, weeks);
  const byCell = new Map<string, Cell>();
  let minHour = 23;
  let maxHour = 0;
  for (const a of appts) {
    const { weekday, hour } = istParts(a.at);
    const key = cellKey(weekday, hour);
    const cell = byCell.get(key) ?? { weekday, hour, count: 0, perWeek: 0 };
    cell.count += 1;
    byCell.set(key, cell);
    if (hour < minHour) minHour = hour;
    if (hour > maxHour) maxHour = hour;
  }
  let peakPerWeek = 0;
  for (const cell of byCell.values()) {
    cell.perWeek = cell.count / w;
    if (cell.perWeek > peakPerWeek) peakPerWeek = cell.perWeek;
  }
  if (minHour > maxHour) {
    minHour = 9;
    maxHour = 20;
  }
  return {
    byCell,
    cells: [...byCell.values()],
    minHour,
    maxHour,
    total: appts.length,
    peakPerWeek,
  };
}

export type DayStat = { weekday: number; count: number; perWeek: number };

/** Per-weekday totals and weekly averages. */
export function dayStats(appts: Appt[], weeks: number): DayStat[] {
  const w = Math.max(1, weeks);
  const counts = new Array(7).fill(0);
  for (const a of appts) counts[istParts(a.at).weekday] += 1;
  return counts.map((count, weekday) => ({ weekday, count, perWeek: count / w }));
}

/** The busiest hour of each weekday that has any demand. */
export function peakHourByDay(grid: Grid): (Cell | null)[] {
  const best: (Cell | null)[] = new Array(7).fill(null);
  for (const cell of grid.cells) {
    const cur = best[cell.weekday];
    if (!cur || cell.count > cur.count) best[cell.weekday] = cell;
  }
  return best;
}

/** Top-N busiest and bottom-N quietest cells within operating hours. */
export function rankCells(grid: Grid, n: number): { busiest: Cell[]; quietest: Cell[] } {
  const inHours = grid.cells.filter((c) => c.hour >= grid.minHour && c.hour <= grid.maxHour);
  const byBusy = [...inHours].sort((a, b) => b.count - a.count);
  return {
    busiest: byBusy.slice(0, n),
    quietest: byBusy.slice(-n).reverse(),
  };
}

export type Forecast = { date: string; weekday: number; expected: number };

/**
 * Forecast bookings for the next `days` days from the weekly rhythm. `from` is
 * an IST "YYYY-MM-DD" string; each future day inherits its weekday's average.
 */
export function forecastNext(appts: Appt[], from: string, days: number, weeks: number): Forecast[] {
  const stats = dayStats(appts, weeks);
  const out: Forecast[] = [];
  // Anchor at IST noon so the weekday is stable regardless of DST-free IST.
  const start = new Date(`${from}T12:00:00+05:30`);
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const iso = d.toISOString();
    const weekday = istParts(iso).weekday;
    const ymd = new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
    }).format(d);
    out.push({ date: ymd, weekday, expected: Math.round(stats[weekday].perWeek) });
  }
  return out;
}

/**
 * Staffing pressure: a weekday's peak-hour average demand vs the number of
 * stylists on the roster. >1 means the busiest hour typically needs more hands.
 */
export function staffingPressure(peakCell: Cell | null, stylists: number): number | null {
  if (!peakCell || stylists <= 0) return null;
  return peakCell.perWeek / stylists;
}
