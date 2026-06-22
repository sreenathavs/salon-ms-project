import { describe, it, expect } from "vitest";
import {
  tierFor,
  nextTierProgress,
  daysBetween,
  computeEarn,
  canRedeem,
  type AccountState,
} from "@/lib/loyalty/engine";

const base: AccountState = { lifetimePoints: 0, currentStreak: 0, longestStreak: 0, lastVisitDate: null };

describe("tierFor", () => {
  it("maps lifetime points to the right tier", () => {
    expect(tierFor(0)).toBe("bronze");
    expect(tierFor(499)).toBe("bronze");
    expect(tierFor(500)).toBe("silver");
    expect(tierFor(1500)).toBe("gold");
    expect(tierFor(4000)).toBe("platinum");
    expect(tierFor(99999)).toBe("platinum");
  });
});

describe("nextTierProgress", () => {
  it("reports distance and fraction to the next tier", () => {
    const p = nextTierProgress(0)!;
    expect(p.next).toBe("silver");
    expect(p.pointsToNext).toBe(500);
    expect(p.fraction).toBe(0);
    expect(nextTierProgress(250)!.fraction).toBeCloseTo(0.5, 5);
  });
  it("is null at the top tier", () => {
    expect(nextTierProgress(4000)).toBeNull();
  });
});

describe("daysBetween", () => {
  it("counts whole days between IST dates", () => {
    expect(daysBetween("2026-06-01", "2026-06-10")).toBe(9);
    expect(daysBetween("2026-06-10", "2026-06-10")).toBe(0);
  });
});

describe("computeEarn", () => {
  it("earns 1 point per ₹10 at bronze with no streak", () => {
    const r = computeEarn(base, 100000, "2026-06-22");
    expect(r.basePoints).toBe(100);
    expect(r.tierBonus).toBe(0);
    expect(r.newStreak).toBe(1);
    expect(r.totalPoints).toBe(100);
    expect(r.newTier).toBe("bronze");
  });

  it("applies the tier multiplier as bonus points", () => {
    const silver: AccountState = { ...base, lifetimePoints: 600, currentStreak: 1, lastVisitDate: "2026-06-01" };
    const r = computeEarn(silver, 100000, "2026-06-11");
    expect(r.basePoints).toBe(100);
    expect(r.tierBonus).toBe(10); // 1.1× → +10%
    expect(r.newStreak).toBe(2); // within the 45-day window
  });

  it("awards a streak-milestone bonus every 3rd visit", () => {
    const acct: AccountState = { ...base, lifetimePoints: 0, currentStreak: 2, lastVisitDate: "2026-06-01" };
    const r = computeEarn(acct, 50000, "2026-06-15");
    expect(r.newStreak).toBe(3);
    expect(r.streakBonus).toBe(50);
  });

  it("resets the streak after the window lapses", () => {
    const acct: AccountState = { ...base, currentStreak: 5, lastVisitDate: "2026-01-01" };
    const r = computeEarn(acct, 10000, "2026-06-01");
    expect(r.newStreak).toBe(1);
  });

  it("flags a tier change when lifetime crosses a threshold", () => {
    const acct: AccountState = { ...base, lifetimePoints: 480 };
    const r = computeEarn(acct, 300000, "2026-06-22"); // +300 pts → 780 lifetime
    expect(r.newTier).toBe("silver");
    expect(r.tierChanged).toBe(true);
  });
});

describe("canRedeem", () => {
  const reward = { cost_points: 150, min_tier: "silver" as const, is_active: true };
  it("allows redemption when eligible", () => {
    expect(canRedeem(200, 600, reward).ok).toBe(true);
  });
  it("blocks an inactive reward", () => {
    expect(canRedeem(200, 600, { ...reward, is_active: false }).ok).toBe(false);
  });
  it("blocks when short on points", () => {
    const r = canRedeem(100, 600, reward);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("50 more");
  });
  it("blocks below the required tier", () => {
    const r = canRedeem(500, 100, { ...reward, min_tier: "gold" });
    expect(r.ok).toBe(false);
  });
});
