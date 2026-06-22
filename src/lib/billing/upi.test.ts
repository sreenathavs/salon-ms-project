import { describe, it, expect } from "vitest";
import { upiIntentUrl, isValidVpa } from "@/lib/billing/upi";

describe("upiIntentUrl", () => {
  it("builds a upi://pay deep link with amount in rupees", () => {
    const url = upiIntentUrl({ vpa: "glow@upi", payeeName: "Glow & Co.", amountPaise: 118000, note: "Salon bill" });
    expect(url.startsWith("upi://pay?")).toBe(true);
    expect(url).toContain("pa=glow%40upi");
    expect(url).toContain("am=1180.00");
    expect(url).toContain("cu=INR");
    expect(url).toContain("tn=Salon+bill");
  });

  it("omits the note when absent", () => {
    const url = upiIntentUrl({ vpa: "glow@upi", payeeName: "Glow", amountPaise: 5000 });
    expect(url).not.toContain("tn=");
    expect(url).toContain("am=50.00");
  });
});

describe("isValidVpa", () => {
  it("accepts name@handle", () => {
    expect(isValidVpa("glow@upi")).toBe(true);
    expect(isValidVpa("glow.and-co@okhdfcbank")).toBe(true);
  });
  it("rejects malformed VPAs", () => {
    expect(isValidVpa("@upi")).toBe(false);
    expect(isValidVpa("glow@u")).toBe(false);
    expect(isValidVpa("glowupi")).toBe(false);
  });
});
