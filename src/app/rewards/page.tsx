import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureReferralCode } from "@/lib/loyalty/referral";
import {
  canRedeem,
  nextTierProgress,
  tierInfo,
  REFERRAL_REFERRER_POINTS,
  type Tier,
} from "@/lib/loyalty/engine";
import { redeemReward } from "./actions";

function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

const TIER_EMOJI: Record<Tier, string> = {
  bronze: "🥉",
  silver: "🥈",
  gold: "🥇",
  platinum: "💎",
};

function rewardValueLabel(kind: string, value: number) {
  if (kind === "discount_amount") return `${formatINR(value)} off`;
  if (kind === "discount_percent") return `${value}% off`;
  return "Free add-on";
}

type Reward = {
  id: string;
  name: string;
  description: string | null;
  cost_points: number;
  kind: string;
  value: number;
  min_tier: Tier;
  is_active: boolean;
};

export default async function RewardsPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  // Gate on login — points are tied to a verified mobile number.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = user?.phone ? `+${user.phone.replace(/^\+/, "")}` : null;
  if (!phone) redirect("/login?next=/rewards");

  const admin = createAdminClient();

  // Resolve the customer by phone (one brand in this build).
  const { data: customer } = await admin
    .from("customers")
    .select("id, organization_id, referral_code")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();

  // Load-or-show-empty: account, catalog, recent activity.
  let account: {
    id: string;
    points_balance: number;
    lifetime_points: number;
    tier: Tier;
    current_streak: number;
    longest_streak: number;
  } | null = null;
  let rewards: Reward[] = [];
  let activity: { id: string; type: string; points: number; reason: string | null; created_at: string }[] = [];
  let referral: { code: string; count: number } | null = null;

  if (customer) {
    // Ensure the customer has a shareable referral code, and count successes.
    const code = await ensureReferralCode(admin, customer);
    if (code) {
      const { count } = await admin
        .from("referrals")
        .select("id", { count: "exact", head: true })
        .eq("referrer_customer_id", customer.id)
        .eq("status", "rewarded");
      referral = { code, count: count ?? 0 };
    }

    const { data: acct } = await admin
      .from("loyalty_accounts")
      .select("id, points_balance, lifetime_points, tier, current_streak, longest_streak")
      .eq("organization_id", customer.organization_id)
      .eq("customer_id", customer.id)
      .maybeSingle();
    account = acct;

    const { data: cat } = await admin
      .from("loyalty_rewards")
      .select("id, name, description, cost_points, kind, value, min_tier, is_active")
      .eq("organization_id", customer.organization_id)
      .eq("is_active", true)
      .order("cost_points", { ascending: true });
    rewards = cat ?? [];

    if (acct) {
      const { data: txns } = await admin
        .from("loyalty_transactions")
        .select("id, type, points, reason, created_at")
        .eq("account_id", acct.id)
        .order("created_at", { ascending: false })
        .limit(8);
      activity = txns ?? [];
    }
  }

  const balance = account?.points_balance ?? 0;
  const lifetime = account?.lifetime_points ?? 0;
  const tier = account?.tier ?? "bronze";
  const streak = account?.current_streak ?? 0;
  const ti = tierInfo(tier);
  const progress = nextTierProgress(lifetime);

  return (
    <main className="container">
      <Link href="/" className="muted" style={{ textDecoration: "none" }}>
        ← Home
      </Link>

      {searchParams.error && (
        <div role="alert" className="card" style={{ background: "#fef2f2", color: "#b91c1c" }}>
          {searchParams.error}
        </div>
      )}

      {/* Balance + tier hero */}
      <div
        className="card"
        style={{
          background: "linear-gradient(135deg, var(--accent), #4c1d95)",
          color: "#fff",
        }}
      >
        <div style={{ fontSize: 13, opacity: 0.85 }}>Your points</div>
        <div style={{ fontSize: 40, fontWeight: 800, lineHeight: 1.1 }}>{balance}</div>
        <div style={{ marginTop: 8, fontWeight: 700 }}>
          {TIER_EMOJI[tier]} {ti.label}
          {ti.multiplier > 1 && (
            <span style={{ opacity: 0.85, fontWeight: 600 }}> · {ti.multiplier}× earning</span>
          )}
        </div>
        {progress ? (
          <div style={{ marginTop: 10 }}>
            <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,0.25)" }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: "#fff",
                  width: `${Math.round(progress.fraction * 100)}%`,
                }}
              />
            </div>
            <div style={{ fontSize: 12, marginTop: 6, opacity: 0.9 }}>
              {progress.pointsToNext} pts to {tierInfo(progress.next).label}
            </div>
          </div>
        ) : (
          <div style={{ fontSize: 12, marginTop: 10, opacity: 0.9 }}>Top tier — you&apos;re a legend ✨</div>
        )}
      </div>

      {/* Streak */}
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontSize: 28 }}>🔥</div>
        <div>
          <div style={{ fontWeight: 700 }}>
            {streak > 0 ? `${streak}-visit streak` : "Start a streak"}
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            {streak > 0
              ? "Keep visiting to earn milestone bonuses."
              : "Book again within 45 days to build a streak."}
          </div>
        </div>
      </div>

      {/* Invite friends */}
      {referral &&
        (() => {
          const h = headers();
          const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
          const proto = h.get("x-forwarded-proto") ?? "https";
          const shareUrl = host ? `${proto}://${host}/book?ref=${referral.code}` : `/book?ref=${referral.code}`;
          const waText = encodeURIComponent(
            `Come glow with me ✨ Book at Glow & Co. with my code ${referral.code} — we both earn rewards! ${shareUrl}`
          );
          return (
            <div className="card">
              <div style={{ fontWeight: 700 }}>Invite friends, both earn 🎁</div>
              <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
                Your friend gets a welcome bonus and you earn{" "}
                <strong>{REFERRAL_REFERRER_POINTS} pts</strong> when they book their first visit.
                {referral.count > 0 && ` You've referred ${referral.count} so far!`}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginTop: 10,
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px dashed var(--accent)",
                }}
              >
                <span style={{ fontWeight: 800, letterSpacing: 1, color: "var(--accent)" }}>
                  {referral.code}
                </span>
                <a
                  href={`https://wa.me/?text=${waText}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn"
                  style={{ width: "auto", padding: "8px 14px", minHeight: 0 }}
                >
                  Share on WhatsApp
                </a>
              </div>
            </div>
          );
        })()}

      {/* Reward catalog */}
      <h2 style={{ fontSize: 18, marginBottom: 8 }}>Redeem your points</h2>
      {rewards.length === 0 ? (
        <div className="card">
          <span className="muted">No rewards available yet — check back soon.</span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {rewards.map((r) => {
            const gate = canRedeem(balance, lifetime, r);
            return (
              <div key={r.id} className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700 }}>{r.name}</div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {rewardValueLabel(r.kind, r.value)}
                    {r.description ? ` · ${r.description}` : ""}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "var(--accent)", marginTop: 4 }}>
                    {r.cost_points} pts
                  </div>
                </div>
                {gate.ok ? (
                  <form action={redeemReward}>
                    <input type="hidden" name="rewardId" value={r.id} />
                    <button type="submit" className="btn" style={{ width: "auto", padding: "10px 16px" }}>
                      Redeem
                    </button>
                  </form>
                ) : (
                  <span className="muted" style={{ fontSize: 12, maxWidth: 110, textAlign: "right" }}>
                    {gate.reason}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Activity */}
      {activity.length > 0 && (
        <>
          <h2 style={{ fontSize: 18, marginBottom: 8, marginTop: 20 }}>Recent activity</h2>
          <div className="card" style={{ padding: 0 }}>
            {activity.map((t, i) => (
              <div
                key={t.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "12px 14px",
                  borderTop: i === 0 ? "none" : "1px solid var(--border)",
                }}
              >
                <span className="muted" style={{ fontSize: 13 }}>{t.reason ?? t.type}</span>
                <span style={{ fontWeight: 700, color: t.points >= 0 ? "#16a34a" : "#b91c1c" }}>
                  {t.points >= 0 ? `+${t.points}` : t.points}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
    </main>
  );
}
