import { describe, it, expect } from "vitest";
import { isRedeemable, applicableAmount, effectiveStatus, type GiftCardState } from "@/lib/giftcards/engine";

const now = new Date("2026-06-22T12:00:00+05:30");
const card = (o: Partial<GiftCardState> = {}): GiftCardState => ({
  status: "active", balance_paise: 50000, expires_at: null, ...o,
});

describe("isRedeemable", () => {
  it("accepts an active, in-credit, unexpired card", () => {
    expect(isRedeemable(card(), now)).toBe(true);
  });
  it("rejects non-active, zero-balance, or expired cards", () => {
    expect(isRedeemable(card({ status: "void" }), now)).toBe(false);
    expect(isRedeemable(card({ balance_paise: 0 }), now)).toBe(false);
    expect(isRedeemable(card({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe(false);
  });
});

describe("applicableAmount", () => {
  it("covers the lesser of balance and due", () => {
    expect(applicableAmount(50000, 30000)).toBe(30000);
    expect(applicableAmount(20000, 30000)).toBe(20000);
    expect(applicableAmount(20000, -5)).toBe(0);
  });
});

describe("effectiveStatus", () => {
  it("treats a lapsed active card as expired", () => {
    expect(effectiveStatus(card({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe("expired");
    expect(effectiveStatus(card(), now)).toBe("active");
    expect(effectiveStatus(card({ status: "void" }), now)).toBe("void");
  });
});
