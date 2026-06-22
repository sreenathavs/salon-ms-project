import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import {
  branchPositions,
  totalToSettlePaise,
  estimatePaisePerPoint,
  pointsValuePaise,
  type SettlementPair,
} from "@/lib/settlement/engine";
import { generateSettlements, markSettled } from "./actions";

type SettlementRow = {
  id: string;
  period_month: string;
  issuing_branch_id: string;
  redeeming_branch_id: string;
  amount_paise: number;
  status: "open" | "settled";
};

function currentMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Kolkata" })
    .format(new Date())
    .slice(0, 7);
}
function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" })
    .format(new Date(Date.UTC(y, m - 1, 1)));
}
function monthWindow(ym: string): { start: string; end: string } {
  const [y, m] = ym.split("-").map(Number);
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return {
    start: `${ym}-01T00:00:00+05:30`,
    end: `${nextY}-${String(nextM).padStart(2, "0")}-01T00:00:00+05:30`,
  };
}
function one<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? v[0] ?? null : v ?? null;
}

export default async function SettlementPage({
  searchParams,
}: {
  searchParams: { month?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/settlement");
  if (!ctx.isAdmin) redirect("/staff");

  const hqOrgIds = new Set(
    ctx.memberships
      .filter((m) => m.branch_id === null && (m.role === "owner" || m.role === "manager"))
      .map((m) => m.organization_id),
  );
  const hqOrgId = [...hqOrgIds][0] ?? null;

  if (!hqOrgId) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Network settlement</h1>
        <div className="card" style={{ background: "#fffbeb", borderColor: "#fde68a" }}>
          <span className="muted" style={{ fontSize: 13 }}>
            Cross-branch settlement is reconciled by HQ (an org-wide owner/manager).
          </span>
        </div>
      </main>
    );
  }

  const month = /^\d{4}-\d{2}$/.test(searchParams.month ?? "") ? searchParams.month! : currentMonth();
  const { start, end } = monthWindow(month);
  const branches = ctx.branches.filter((b) => b.organization_id === hqOrgId);
  const branchName = new Map(branches.map((b) => [b.id, b.name]));

  const supabase = createClient();
  const [{ data: stData }, { data: acctData }, { data: earnData }, { data: rewardData }] = await Promise.all([
    supabase
      .from("gift_card_settlements")
      .select("id, period_month, issuing_branch_id, redeeming_branch_id, amount_paise, status")
      .eq("organization_id", hqOrgId)
      .eq("period_month", month)
      .order("amount_paise", { ascending: false }),
    supabase.from("loyalty_accounts").select("points_balance").eq("organization_id", hqOrgId),
    supabase
      .from("loyalty_transactions")
      .select("points, appointments(branch_id)")
      .eq("organization_id", hqOrgId)
      .eq("type", "earn")
      .gte("created_at", start)
      .lt("created_at", end),
    supabase
      .from("loyalty_rewards")
      .select("kind, cost_points, value")
      .eq("organization_id", hqOrgId)
      .eq("is_active", true),
  ]);

  const statements = (stData ?? []) as SettlementRow[];
  const pairs: SettlementPair[] = statements.map((s) => ({
    issuingBranchId: s.issuing_branch_id,
    redeemingBranchId: s.redeeming_branch_id,
    amountPaise: s.amount_paise,
  }));
  const positions = branchPositions(pairs).sort((a, b) => b.netPaise - a.netPaise);
  const openTotal = totalToSettlePaise(pairs.filter((_, i) => statements[i].status === "open"));

  // Loyalty network liability.
  const outstandingPoints = ((acctData ?? []) as { points_balance: number }[]).reduce((s, a) => s + a.points_balance, 0);
  const paisePerPoint = estimatePaisePerPoint((rewardData ?? []) as { kind: string; cost_points: number; value: number }[]);
  const pointsLiability = paisePerPoint != null ? pointsValuePaise(outstandingPoints, paisePerPoint) : null;

  const earnedByBranch = new Map<string, number>();
  for (const t of (earnData ?? []) as { points: number; appointments: { branch_id: string } | { branch_id: string }[] | null }[]) {
    const bid = one(t.appointments)?.branch_id;
    if (bid) earnedByBranch.set(bid, (earnedByBranch.get(bid) ?? 0) + t.points);
  }

  return (
    <main className="container">
      <Link href="/staff/chain" className="muted" style={{ textDecoration: "none" }}>← Chain overview</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Network settlement</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Cross-branch gift-card balances · {formatINR(openTotal)} to settle this period
      </p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      {/* Generate */}
      <div className="card">
        <strong style={{ fontSize: 14 }}>Gift-card settlement · {monthLabel(month)}</strong>
        <form action={generateSettlements} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
          <input type="hidden" name="orgId" value={hqOrgId} />
          <input name="month" type="month" defaultValue={month} style={{ ...inputStyle, flex: 1 }} />
          <button className="btn" type="submit" style={{ width: "auto", padding: "10px 16px", minHeight: 0 }}>Generate</button>
        </form>
        <span className="muted" style={{ fontSize: 12 }}>
          Nets cross-branch redemptions: the branch that <em>sold</em> a card owes the branch that
          honoured it. Re-running refreshes the figures.
        </span>
      </div>

      {/* Net positions */}
      {positions.length > 0 && (
        <>
          <h2 style={sectionStyle}>Net position</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {positions.map((p) => (
              <div key={p.branchId} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700 }}>{branchName.get(p.branchId) ?? "Branch"}</span>
                <span style={{ fontWeight: 700, color: p.netPaise > 0 ? "#166534" : p.netPaise < 0 ? "#b91c1c" : "var(--fg)" }}>
                  {p.netPaise > 0 ? `+${formatINR(p.netPaise)} owed` : p.netPaise < 0 ? `${formatINR(-p.netPaise)} owes` : "Even"}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Settlement pairs */}
      <h2 style={sectionStyle}>Owed between branches</h2>
      {statements.length === 0 ? (
        <div className="card"><span className="muted">No cross-branch redemptions for this month — generate above.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {statements.map((s) => (
            <div key={s.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 14 }}>
                <strong>{branchName.get(s.issuing_branch_id) ?? "Branch"}</strong>
                <span className="muted"> owes </span>
                <strong>{branchName.get(s.redeeming_branch_id) ?? "Branch"}</strong>
                <div className="muted" style={{ fontSize: 12 }}>{formatINR(s.amount_paise)} redeemed cross-branch</div>
              </span>
              <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {s.status === "settled" ? (
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: "#dcfce7", color: "#166534" }}>Settled</span>
                ) : (
                  <form action={markSettled}>
                    <input type="hidden" name="settlementId" value={s.id} />
                    <button type="submit" style={ghostBtn}>Mark settled</button>
                  </form>
                )}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Loyalty liability */}
      <h2 style={sectionStyle}>Loyalty liability</h2>
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>
          <div style={{ fontWeight: 800, fontSize: 20 }}>{outstandingPoints.toLocaleString("en-IN")} pts</div>
          <div className="muted" style={{ fontSize: 12 }}>outstanding brand-wide</div>
        </span>
        <span style={{ textAlign: "right" }}>
          <div style={{ fontWeight: 700 }}>{pointsLiability != null ? `≈ ${formatINR(pointsLiability)}` : "—"}</div>
          <div className="muted" style={{ fontSize: 12 }}>
            {paisePerPoint != null ? "est. redemption value" : "set a cash reward to estimate"}
          </div>
        </span>
      </div>
      {earnedByBranch.size > 0 && (
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <span className="muted" style={{ fontSize: 13 }}>Points earned in {monthLabel(month)}</span>
          {branches
            .map((b) => ({ b, pts: earnedByBranch.get(b.id) ?? 0 }))
            .sort((a, z) => z.pts - a.pts)
            .map(({ b, pts }) => (
              <div key={b.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between" }}>
                <span style={{ fontWeight: 600 }}>{b.name}</span>
                <span className="muted">{pts.toLocaleString("en-IN")} pts</span>
              </div>
            ))}
        </div>
      )}
      <p className="muted" style={{ fontSize: 12, marginTop: 14 }}>
        Points are a shared brand liability — earned at any branch, redeemable at any branch. The split
        above shows where they accrued this month for cost allocation.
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
  padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
