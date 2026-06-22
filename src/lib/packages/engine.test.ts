import { describe, it, expect } from "vitest";
import { sessionsLeft, isUsable, effectiveStatus, statusAfterConsume, type PackageState } from "@/lib/packages/engine";

const now = new Date("2026-06-22T12:00:00+05:30");
const pkg = (o: Partial<PackageState> = {}): PackageState => ({
  sessions_total: 5, sessions_used: 1, status: "active", expires_at: null, ...o,
});

describe("sessionsLeft", () => {
  it("never goes negative", () => {
    expect(sessionsLeft(pkg({ sessions_used: 2 }))).toBe(3);
    expect(sessionsLeft(pkg({ sessions_used: 9 }))).toBe(0);
  });
});

describe("isUsable", () => {
  it("requires active status, remaining sessions and validity", () => {
    expect(isUsable(pkg(), now)).toBe(true);
    expect(isUsable(pkg({ status: "void" }), now)).toBe(false);
    expect(isUsable(pkg({ sessions_used: 5 }), now)).toBe(false);
    expect(isUsable(pkg({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe(false);
  });
});

describe("effectiveStatus", () => {
  it("surfaces used / expired before the DB sweeps it", () => {
    expect(effectiveStatus(pkg(), now)).toBe("active");
    expect(effectiveStatus(pkg({ sessions_used: 5 }), now)).toBe("used");
    expect(effectiveStatus(pkg({ expires_at: "2026-01-01T00:00:00+05:30" }), now)).toBe("expired");
  });
});

describe("statusAfterConsume", () => {
  it("marks 'used' when consuming the last session", () => {
    expect(statusAfterConsume({ sessions_total: 5, sessions_used: 4 })).toBe("used");
    expect(statusAfterConsume({ sessions_total: 5, sessions_used: 3 })).toBe("active");
  });
});
