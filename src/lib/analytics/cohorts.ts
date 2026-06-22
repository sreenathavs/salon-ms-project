// Cohort & retention analytics — pure functions over "visit" events (a paid
// bill tied to a customer). No I/O: the page resolves IST month keys and feeds
// these. A customer's cohort is the month of their first visit; retention asks
// how many of that cohort came back in each later month.

export type Visit = {
  customerId: string;
  month: string; // IST "YYYY-MM" of the visit
  at: string; // ISO timestamp (for recency / lapse checks)
  spendPaise: number;
};

export type CohortRow = {
  month: string; // cohort label = first-visit month
  size: number; // customers acquired that month
  retained: number[]; // retained[k] = how many were active k months later (retained[0] === size)
};

export type Retention = {
  totalCustomers: number;
  repeatCustomers: number; // visited on ≥2 distinct days
  repeatRate: number; // 0..1
  activeThisMonth: number;
  newThisMonth: number; // first-ever visit is this month
  returningThisMonth: number; // active this month, acquired earlier
  lapsed: number; // last visit older than lapseDays and not active this month
  avgVisits: number; // bills per customer
  avgSpendPaise: number; // lifetime spend per customer (in window)
};

/** `count` month keys ending at (and including) `endMonth`, ascending. */
export function monthsEndingAt(endMonth: string, count: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    let yy = y;
    let mm = m - i;
    while (mm <= 0) {
      mm += 12;
      yy -= 1;
    }
    out.push(`${yy}-${String(mm).padStart(2, "0")}`);
  }
  return out;
}

/** First (earliest) visit month per customer. */
export function firstVisitMonth(visits: Visit[]): Map<string, string> {
  const first = new Map<string, string>();
  for (const v of visits) {
    const cur = first.get(v.customerId);
    if (!cur || v.month < cur) first.set(v.customerId, v.month);
  }
  return first;
}

/** Set of distinct active months per customer. */
function activeMonths(visits: Visit[]): Map<string, Set<string>> {
  const active = new Map<string, Set<string>>();
  for (const v of visits) {
    let s = active.get(v.customerId);
    if (!s) {
      s = new Set();
      active.set(v.customerId, s);
    }
    s.add(v.month);
  }
  return active;
}

/**
 * Triangular cohort × age grid over `months` (ascending). Each row is the set
 * of customers first seen in that month; retained[k] counts how many were still
 * active k months later. Older cohorts have wider rows.
 */
export function cohortMatrix(visits: Visit[], months: string[]): CohortRow[] {
  const first = firstVisitMonth(visits);
  const active = activeMonths(visits);
  const index = new Map(months.map((m, i) => [m, i]));

  const byCohort = new Map<string, string[]>();
  for (const [cust, fm] of first) {
    if (!index.has(fm)) continue; // first visit predates the window — not a cohort we can chart
    const arr = byCohort.get(fm) ?? [];
    arr.push(cust);
    byCohort.set(fm, arr);
  }

  const rows: CohortRow[] = [];
  for (const m of months) {
    const custs = byCohort.get(m);
    if (!custs) continue;
    const start = index.get(m)!;
    const maxAge = months.length - 1 - start;
    const retained = new Array<number>(maxAge + 1).fill(0);
    for (const cust of custs) {
      const seen = active.get(cust)!;
      for (let age = 0; age <= maxAge; age++) {
        if (seen.has(months[start + age])) retained[age] += 1;
      }
    }
    rows.push({ month: m, size: custs.length, retained });
  }
  return rows;
}

/** Retention as a fraction of cohort size (retained[0] is always 1). */
export function retentionPct(row: CohortRow): number[] {
  return row.retained.map((r) => (row.size > 0 ? r / row.size : 0));
}

/** Headline new-vs-returning, repeat-rate, lapse and per-customer averages. */
export function retentionSummary(
  visits: Visit[],
  opts: { thisMonth: string; now: Date; lapseDays: number },
): Retention {
  const first = firstVisitMonth(visits);
  const active = activeMonths(visits);

  const visitCount = new Map<string, number>();
  const lastAt = new Map<string, string>();
  const spend = new Map<string, number>();
  for (const v of visits) {
    visitCount.set(v.customerId, (visitCount.get(v.customerId) ?? 0) + 1);
    spend.set(v.customerId, (spend.get(v.customerId) ?? 0) + v.spendPaise);
    const cur = lastAt.get(v.customerId);
    if (!cur || v.at > cur) lastAt.set(v.customerId, v.at);
  }

  const customers = [...first.keys()];
  const total = customers.length;
  const lapseBefore = new Date(opts.now.getTime() - opts.lapseDays * 86400000).toISOString();

  let repeat = 0;
  let activeNow = 0;
  let newNow = 0;
  let returningNow = 0;
  let lapsed = 0;
  let totalVisits = 0;
  let totalSpend = 0;

  for (const c of customers) {
    const isActiveNow = active.get(c)!.has(opts.thisMonth);
    if ((visitCount.get(c) ?? 0) >= 2) repeat += 1;
    if (isActiveNow) {
      activeNow += 1;
      if (first.get(c) === opts.thisMonth) newNow += 1;
      else returningNow += 1;
    } else if ((lastAt.get(c) ?? "") < lapseBefore) {
      lapsed += 1;
    }
    totalVisits += visitCount.get(c) ?? 0;
    totalSpend += spend.get(c) ?? 0;
  }

  return {
    totalCustomers: total,
    repeatCustomers: repeat,
    repeatRate: total > 0 ? repeat / total : 0,
    activeThisMonth: activeNow,
    newThisMonth: newNow,
    returningThisMonth: returningNow,
    lapsed,
    avgVisits: total > 0 ? totalVisits / total : 0,
    avgSpendPaise: total > 0 ? Math.round(totalSpend / total) : 0,
  };
}
