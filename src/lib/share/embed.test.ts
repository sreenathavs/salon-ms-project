import { describe, it, expect } from "vitest";
import {
  normaliseOrigin,
  bookingUrl,
  stylistUrl,
  embedButtonHtml,
  bioLine,
  shareText,
  waShareUrl,
} from "@/lib/share/embed";

describe("normaliseOrigin & url builders", () => {
  it("strips trailing slashes", () => {
    expect(normaliseOrigin("https://x.com///")).toBe("https://x.com");
  });
  it("builds booking + stylist URLs", () => {
    expect(bookingUrl("https://x.com/")).toBe("https://x.com/book");
    expect(bookingUrl("https://x.com", "b1")).toBe("https://x.com/book?branch=b1");
    expect(stylistUrl("https://x.com", "s1")).toBe("https://x.com/book?stylist=s1");
  });
});

describe("embedButtonHtml", () => {
  it("is a self-contained styled anchor", () => {
    const html = embedButtonHtml("https://x.com/book");
    expect(html).toContain('href="https://x.com/book"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain("Book now");
    expect(embedButtonHtml("https://x.com/book", "Reserve")).toContain("Reserve");
  });
});

describe("copy + share helpers", () => {
  it("renders bio and share text with the salon + url", () => {
    expect(bioLine("Glow", "https://x.com/book")).toContain("Glow");
    expect(bioLine("Glow", "https://x.com/book")).toContain("https://x.com/book");
    expect(shareText("Glow", "https://x.com/book")).toContain("Glow");
  });
  it("builds a wa.me share link carrying the message", () => {
    const url = waShareUrl("Glow", "https://x.com/book");
    expect(url.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(url)).toContain("https://x.com/book");
  });
});
