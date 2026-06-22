import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import {
  matchRule,
  maskToDays,
  hourRangeLabel,
  adjustLabel,
  WEEKDAY_LABELS,
  type PricingRule,
} from "@/lib/pricing/dynamic";
import { addRule, toggleRule, deleteRule } from "./actions";

type Row = {
  id: string;
  label: string;
  weekday_mask: number;
  start_hour: number;
  end_hour: number;
  adjust_pct: number;
  priority: number;
  is_active: boolean;
};

function toRule(r: Row): PricingRule {
  return {
    id: r.id,
    label: r.label,
    weekdayMask: r.weekday_mask,
    startHour: r.start_hour,
    endHour: r.end_hour,
    adjustPct: r.adjust_pct,
    priority: r.priority,
  };
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/pricing");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Dynamic pricing</h1>
        <div className="card">No branch to price yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;

  const supabase = createClient();
  const { data } = await supabase
    .from("pricing_rules")
    .select("id, label, weekday_mask, start_hour, end_hour, adjust_pct, priority, is_active")
    .eq("branch_id", selectedId)
    .order("priority", { ascending: false })
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as Row[];

  const activeRules = rows.filter((r) => r.is_active).map(toRule);
  const nowRule = matchRule(activeRules, new Date());

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Dynamic pricing</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Charge more at the rush, less when it&apos;s quiet. Rules adjust a service&apos;s price for slots
        in a weekday × time window — GST stays correct.
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/pricing?branch=${br.id}`}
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

      {/* Live status */}
      <div className="card" style={{ margin: "0 0 16px", background: nowRule ? "#fff7ed" : undefined, borderColor: nowRule ? "#fed7aa" : undefined }}>
        {nowRule ? (
          <span style={{ fontSize: 14 }}>
            🔆 Right now: <strong>{nowRule.label}</strong> · {adjustLabel(nowRule.adjustPct)} on services booked for this hour.
          </span>
        ) : (
          <span className="muted" style={{ fontSize: 14 }}>Right now: standard pricing (no rule active this hour).</span>
        )}
      </div>

      {/* Existing rules */}
      <h2 style={sectionStyle}>Rules</h2>
      {rows.length === 0 ? (
        <div className="card"><span className="muted">No pricing rules yet — add one below.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.map((r) => (
            <div key={r.id} className="card" style={{ margin: 0, opacity: r.is_active ? 1 : 0.55 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "start", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700 }}>
                    {r.label}{" "}
                    <span style={{ color: r.adjust_pct >= 0 ? "#ea580c" : "#16a34a", fontWeight: 800 }}>
                      {adjustLabel(r.adjust_pct)}
                    </span>
                  </div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {maskToDays(r.weekday_mask)} · {hourRangeLabel(r.start_hour, r.end_hour)}
                    {r.priority > 0 ? ` · priority ${r.priority}` : ""}
                    {!r.is_active ? " · paused" : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <form action={toggleRule}>
                    <input type="hidden" name="branchId" value={selectedId} />
                    <input type="hidden" name="ruleId" value={r.id} />
                    <input type="hidden" name="active" value={(!r.is_active).toString()} />
                    <button type="submit" style={ghostBtn}>{r.is_active ? "Pause" : "Resume"}</button>
                  </form>
                  <form action={deleteRule}>
                    <input type="hidden" name="branchId" value={selectedId} />
                    <input type="hidden" name="ruleId" value={r.id} />
                    <button type="submit" style={{ ...ghostBtn, color: "#dc2626" }}>Delete</button>
                  </form>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add rule */}
      <h2 style={sectionStyle}>Add a rule</h2>
      <form action={addRule} className="card" style={{ margin: 0, display: "grid", gap: 12 }}>
        <input type="hidden" name="branchId" value={selectedId} />

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Name</span>
          <input name="label" placeholder="Weekend peak" required style={inputStyle} />
        </label>

        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Days</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {WEEKDAY_LABELS.map((d, i) => (
              <label key={d} style={dayChip}>
                <input type="checkbox" name="wd" value={i} defaultChecked={i >= 5} style={{ marginRight: 6 }} />
                {d}
              </label>
            ))}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>Leave all unticked to apply every day.</span>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>From (hour)</span>
            <input name="startHour" type="number" min={0} max={23} step={1} defaultValue={17} style={inputStyle} />
          </label>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>To (hour)</span>
            <input name="endHour" type="number" min={1} max={24} step={1} defaultValue={21} style={inputStyle} />
          </label>
        </div>
        <span className="muted" style={{ fontSize: 12, marginTop: -6 }}>24-hour clock, IST. e.g. 17 → 21 means 5pm–9pm.</span>

        <div style={{ display: "flex", gap: 10 }}>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Adjustment (%)</span>
            <input name="adjustPct" type="number" min={-90} max={200} step={1} defaultValue={15} style={inputStyle} />
          </label>
          <label style={{ display: "grid", gap: 4, flex: 1 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Priority</span>
            <input name="priority" type="number" min={0} max={99} step={1} defaultValue={0} style={inputStyle} />
          </label>
        </div>
        <span className="muted" style={{ fontSize: 12, marginTop: -6 }}>
          Positive = surcharge (peak), negative = discount (off-peak). Higher priority wins when windows overlap.
        </span>

        <button className="btn" type="submit">Add rule</button>
      </form>

      <p className="muted" style={{ fontSize: 12, marginTop: 16 }}>
        Prices are computed from the slot&apos;s time at booking and at checkout, so the customer sees the
        same amount they&apos;re billed. Products and prepaid/package sessions are never surcharged.
        Pair this with the <Link href="/staff/forecast">Demand forecast</Link> to price the rush.
      </p>
    </main>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "7px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
const dayChip: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", padding: "7px 12px", borderRadius: 9999,
  border: "1px solid var(--border)", fontSize: 14, cursor: "pointer",
};
