import { describe, it, expect } from "vitest";
import { hashKey, mintKey, normaliseScopes } from "@/lib/api/keys";

describe("hashKey", () => {
  it("is a deterministic 64-char SHA-256 hex", () => {
    const h = hashKey("slm_test");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(hashKey("slm_test")).toBe(h);
    expect(hashKey("slm_other")).not.toBe(h);
  });
});

describe("mintKey", () => {
  it("returns a slm_ key, its prefix and matching hash; never repeats", () => {
    const a = mintKey();
    const b = mintKey();
    expect(a.raw.startsWith("slm_")).toBe(true);
    expect(a.prefix).toBe(a.raw.slice(0, 12));
    expect(a.hash).toBe(hashKey(a.raw));
    expect(a.raw).not.toBe(b.raw);
  });
});

describe("normaliseScopes", () => {
  it("keeps known scopes and defaults to read-only", () => {
    expect(normaliseScopes(["read", "write"])).toEqual(["read", "write"]);
    expect(normaliseScopes(["write"])).toEqual(["write"]);
    expect(normaliseScopes(["bogus"])).toEqual(["read"]);
    expect(normaliseScopes([])).toEqual(["read"]);
    expect(normaliseScopes("write")).toEqual(["write"]);
  });
});
