import { describe, it, expect } from "vitest";
import {
  waLink,
  bookingConfirmationText,
  bookingReminderText,
  reviewRequestText,
  invoiceText,
  rebookNudgeText,
} from "@/lib/notify/whatsapp";

describe("waLink", () => {
  it("targets a chat when a phone is given, else a chooser", () => {
    expect(waLink("+91 98000 00001", "hi")).toBe("https://wa.me/919800000001?text=hi");
    expect(waLink(null, "hi there")).toBe("https://wa.me/?text=hi%20there");
  });
});

describe("message builders", () => {
  const when = new Date("2026-06-22T10:30:00+05:30");
  it("booking confirmation names the salon, service and customer", () => {
    const t = bookingConfirmationText({ salonName: "Glow", serviceName: "Cut", start: when, customerName: "Asha" });
    expect(t).toContain("Glow");
    expect(t).toContain("Cut");
    expect(t).toContain("Asha");
  });
  it("reminder and review messages carry their context", () => {
    expect(bookingReminderText({ salonName: "Glow", serviceName: "Cut", start: when })).toContain("reminder");
    expect(reviewRequestText({ salonName: "Glow", reviewUrl: "https://x/review/1" })).toContain("https://x/review/1");
    expect(invoiceText({ salonName: "Glow", number: "GLO/1", totalPaise: 118000 })).toContain("GLO/1");
  });
  it("rebook nudge differs for due vs overdue", () => {
    const due = rebookNudgeText({ salonName: "Glow", serviceName: "Cut", customerName: "Asha", overdue: false });
    const od = rebookNudgeText({ salonName: "Glow", serviceName: "Cut", customerName: "Asha", overdue: true });
    expect(due).toContain("about due");
    expect(od).toContain("been a while");
    expect(od).toContain("Cut");
  });
});
