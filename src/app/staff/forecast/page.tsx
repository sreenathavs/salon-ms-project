import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import {
  demandGrid,
  dayStats,
  peakHourByDay,
  rankCells,
  forecastNext,
  staffingPressure,
  WEEKDAYS,
  type Appt,
  type Cell,
} from "@/lib/predict/demand";

const WINDOW_WEEKS = 12;
const WINDOW_DAYS = WINDOW_WEEKS * 7;
const FORECAST_DAYS = 7;

function istToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(now);
}
function hourLabel(h: number): string {
  const ampm = h < 12 ? "a" : "p";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${ampm}`;
}
function dayLabel(ymd: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata",
  }).format(new Date(`${ymd}T12:00:00+05:30`));
}
function cellText(c: Cell): string {
  return `${WEEKDAYS[c.weekday]} ${hourLabel(c.hour)}`;
}

export default async function ForecastPage({
  searchParams,
}: {
  searchParams: { branch?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/forecast");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Forecast</h1>
        <div className="card">No branch to analyse yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const now = new Date();
  const windowStart = new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString();

  const supabase = createClient();
  const [{ data: apptData }, { count: stylistCount }] = await Promise.all([
    supabase
      .from("appointments")
      .select("starts_at, status")
      .eq("branch_id", selectedId)
      .neq("status", "cancelled")
      .gte("starts_at", windowStart),
    supabase
      .from("stylists")
      .select("id", { count: "exact", head: true })
      .eq("branch_id", selectedId)
      .eq("is_active", true),
  ]);

  const appts: Appt[] = ((apptData ?? []) as { starts_at: string }[]).map((a) => ({ at: a.starts_at }));
  const stylists = stylistCount ?? 0;

  const grid = demandGrid(appts, WINDOW_WEEKS);
  const days = dayStats(appts, WINDOW_WEEKS);
  const peaks = peakHourByDay(grid);
  const { busiest, quietest } = rankCells(grid, 3);
  const forecast = forecastNext(appts, istToday(now), FORECAST_DAYS, WINDOW_WEEKS);
  const maxExpected = Math.max(1, ...forecast.map((f) => f.expected));

  // Busiest day overall + its staffing pressure.
  const busiestDay = [...days].sort((a, b) => b.count - a.count)[0];
  const busiestPeak = busiestDay ? peaks[busiestDay.weekday] : null;
  const pressure = staffingPressure(busiestPeak, stylists);

  const hours: number[] = [];
  for (let h = grid.minHour; h <= grid.maxHour; h++) hours.push(h);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Demand forecast</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Your weekly rhythm from the last {WINDOW_WEEKS} weeks — staff up for the rush, fill the quiet slots.
      </p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/forecast?branch=${br.id}`}
              className="card"
              style={{
                margin: 0, padding: "8px 12px", textDecoration: "none", color: "var(--fg)",
                fontWeight: br.id === selectedId ? 700 : 400,
                border: br.id === selectedId ? "1px solid var(--accent)" : "1px solid var(--border)",
              }}
            >
              {br.name}
            </Link>
          ))}
        </div>
      )}

      {grid.total === 0 ? (
        <div className="card"><span className="muted">No appointments in the last {WINDOW_WEEKS} weeks to forecast from yet.</span></div>
      ) : (
        <>
          {/* 7-day forecast */}
          <h2 style={sectionStyle}>Next 7 days</h2>
          <div className="card" style={{ margin: 0, display: "grid", gap: 8 }}>
            {forecast.map((f) => (
              <div key={f.date} style={{ display: "grid", gridTemplateColumns: "120px 1fr 36px", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 13 }}>{dayLabel(f.date)}</span>
                <span style={{ background: "var(--bg)", borderRadius: 6, height: 12, overflow: "hidden", border: "1px solid var(--border)" }}>
                  <span style={{ display: "block", height: "100%", width: `${(f.expected / maxExpected) * 100}%`, background: "#6366f1" }} />
                </span>
                <span style={{ fontSize: 13, fontWeight: 700, textAlign: "right" }}>{f.expected}</span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Expected bookings/day, from each weekday&apos;s average. A planning guide, not a guarantee.
          </p>

          {/* Heatmap */}
          <h2 style={sectionStyle}>When you&apos;re busy</h2>
          <div className="card" style={{ margin: 0, padding: 0, overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 11 }}>
              <thead>
                <tr>
                  <th style={thLeft}>Day</th>
                  {hours.map((h) => <th key={h} style={th}>{hourLabel(h)}</th>)}
                </tr>
              </thead>
              <tbody>
                {WEEKDAYS.map((wd, wi) => (
                  <tr key={wd}>
                    <td style={tdLabel}>{wd}</td>
                    {hours.map((h) => {
                      const cell = grid.byCell.get(`${wi}:${h}`);
                      const count = cell?.count ?? 0;
                      const ratio = grid.peakPerWeek > 0 ? (cell?.perWeek ?? 0) / grid.peakPerWeek : 0;
                      return (
                        <td key={h} style={heatStyle(ratio)} title={`${WEEKDAYS[wi]} ${hourLabel(h)} · ${(cell?.perWeek ?? 0).toFixed(1)}/wk`}>
                          {count > 0 ? count : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
            Total bookings per slot over {WINDOW_WEEKS} weeks — darker is busier. Hover for the weekly average.
          </p>

          {/* Staffing */}
          {busiestDay && busiestPeak && (
            <>
              <h2 style={sectionStyle}>Staffing</h2>
              <div className="card" style={{ margin: 0 }}>
                <p style={{ margin: "0 0 6px" }}>
                  Busiest: <strong>{WEEKDAYS[busiestDay.weekday]}</strong> around{" "}
                  <strong>{hourLabel(busiestPeak.hour)}</strong> — about{" "}
                  <strong>{busiestPeak.perWeek.toFixed(1)}</strong> bookings in that hour.
                </p>
                {stylists > 0 ? (
                  <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                    {pressure !== null && pressure > 1.2
                      ? `⚠ That's ~${pressure.toFixed(1)}× your ${stylists} stylist${stylists === 1 ? "" : "s"} — consider an extra hand or staggered shifts.`
                      : `Your ${stylists} stylist${stylists === 1 ? "" : "s"} comfortably cover the peak.`}
                  </p>
                ) : (
                  <p className="muted" style={{ fontSize: 13, margin: 0 }}>
                    Add your team in <Link href="/staff/settings">Settings</Link> to see staffing pressure.
                  </p>
                )}
              </div>
            </>
          )}

          {/* Quiet slots */}
          <h2 style={sectionStyle}>Quiet slots to fill</h2>
          {quietest.length === 0 ? (
            <div className="card"><span className="muted">Not enough data to spot quiet slots yet.</span></div>
          ) : (
            <div className="card" style={{ margin: 0 }}>
              <p style={{ margin: "0 0 8px" }}>
                Your slowest open hours — a time-boxed offer can pull demand here:
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {quietest.map((c) => (
                  <span key={`${c.weekday}:${c.hour}`} style={chip}>{cellText(c)}</span>
                ))}
              </div>
              <p className="muted" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
                Spin up an off-peak code in <Link href="/staff/coupons">Coupons</Link> or a campaign in{" "}
                <Link href="/staff/marketing">Marketing</Link>.
              </p>
            </div>
          )}

          {busiest.length > 0 && (
            <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>
              Peak hours: {busiest.map(cellText).join(" · ")}.
            </p>
          )}
        </>
      )}
    </main>
  );
}

/** Indigo wash whose intensity tracks demand vs the busiest slot. */
function heatStyle(ratio: number): React.CSSProperties {
  return {
    padding: "8px 6px",
    textAlign: "center",
    borderTop: "1px solid var(--border)",
    borderLeft: "1px solid var(--border)",
    background: ratio > 0 ? `rgba(99, 102, 241, ${(0.1 + ratio * 0.82).toFixed(3)})` : "transparent",
    color: ratio > 0.5 ? "#fff" : "var(--fg)",
    fontWeight: ratio >= 0.999 ? 700 : 500,
    whiteSpace: "nowrap",
  };
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const th: React.CSSProperties = { padding: "8px 6px", textAlign: "center", color: "var(--muted, #888)", fontWeight: 600, whiteSpace: "nowrap" };
const thLeft: React.CSSProperties = { ...th, textAlign: "left", paddingLeft: 12 };
const tdLabel: React.CSSProperties = { padding: "8px 6px 8px 12px", borderTop: "1px solid var(--border)", fontWeight: 700, whiteSpace: "nowrap" };
const chip: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, border: "1px solid var(--border)", borderRadius: 9999, padding: "4px 12px",
};
