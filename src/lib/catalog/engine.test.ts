import { describe, it, expect } from "vitest";
import {
  brandFields,
  shouldSyncPrice,
  pushPatch,
  canLocalisePrice,
  emptyResult,
  type MasterService,
  type LinkedService,
} from "@/lib/catalog/engine";

const master = (o: Partial<MasterService> = {}): MasterService => ({
  id: "m1", name: "Cut", category: "Hair", price_paise: 80000, gst_rate: 18,
  hsn_sac: "999721", duration_min: 45, price_locked: false, ...o,
});

describe("brandFields", () => {
  it("carries the always-synced brand attributes", () => {
    expect(brandFields(master())).toEqual({ name: "Cut", category: "Hair", gst_rate: 18, hsn_sac: "999721", duration_min: 45 });
  });
});

describe("shouldSyncPrice", () => {
  const existing = (o: Partial<LinkedService> = {}): LinkedService => ({ id: "s1", price_paise: 90000, price_overridden: false, ...o });
  it("adopts the master price for a new branch service", () => {
    expect(shouldSyncPrice(master(), null)).toBe(true);
  });
  it("forces the price when HQ locks it", () => {
    expect(shouldSyncPrice(master({ price_locked: true }), existing({ price_overridden: true }))).toBe(true);
  });
  it("preserves an unlocked local override", () => {
    expect(shouldSyncPrice(master(), existing({ price_overridden: true }))).toBe(false);
    expect(shouldSyncPrice(master(), existing({ price_overridden: false }))).toBe(true);
  });
});

describe("pushPatch", () => {
  it("includes brand fields + link, and the price when syncing", () => {
    const patch = pushPatch(master(), null);
    expect(patch.master_service_id).toBe("m1");
    expect(patch.price_paise).toBe(80000);
    expect(patch.name).toBe("Cut");
  });
  it("omits the price when an unlocked override is preserved", () => {
    const patch = pushPatch(master(), { id: "s1", price_paise: 90000, price_overridden: true });
    expect(patch.price_paise).toBeUndefined();
  });
  it("clears the override flag on a locked push", () => {
    const patch = pushPatch(master({ price_locked: true }), { id: "s1", price_paise: 90000, price_overridden: true });
    expect(patch.price_paise).toBe(80000);
    expect(patch.price_overridden).toBe(false);
  });
});

describe("canLocalisePrice & emptyResult", () => {
  it("allows local pricing unless HQ locked it", () => {
    expect(canLocalisePrice(null)).toBe(true);
    expect(canLocalisePrice({ price_locked: false })).toBe(true);
    expect(canLocalisePrice({ price_locked: true })).toBe(false);
  });
  it("seeds an empty push result", () => {
    expect(emptyResult(3)).toEqual({ created: 0, updated: 0, branches: 3 });
  });
});
