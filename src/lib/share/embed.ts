// Pure helpers for the public "Book" widget — shareable links, an embeddable
// button snippet, and ready-to-paste social copy. No I/O; the page resolves the
// site origin and salon name and feeds these.

/** Strip any trailing slash so we can append paths cleanly. */
export function normaliseOrigin(raw: string): string {
  return raw.replace(/\/+$/, "");
}

/** Public booking URL, optionally deep-linked to a branch (Phase 4 location step). */
export function bookingUrl(origin: string, branchId?: string | null): string {
  const base = `${normaliseOrigin(origin)}/book`;
  return branchId ? `${base}?branch=${branchId}` : base;
}

/** Deep link to a stylist's public profile + booking. */
export function stylistUrl(origin: string, stylistId: string): string {
  return `${normaliseOrigin(origin)}/book?stylist=${stylistId}`;
}

/**
 * An embeddable "Book" button — a self-contained anchor with inline styles so it
 * renders the same pasted into a website, Linktree/link-in-bio, or an email.
 */
export function embedButtonHtml(url: string, label = "Book now"): string {
  return (
    `<a href="${url}" target="_blank" rel="noopener" ` +
    `style="display:inline-block;padding:12px 22px;border-radius:9999px;` +
    `background:#111;color:#fff;font:600 15px/1 system-ui,-apple-system,sans-serif;` +
    `text-decoration:none">${label} →</a>`
  );
}

/** A one-line bio link suitable for an Instagram / Google Business profile. */
export function bioLine(salon: string, url: string): string {
  return `✨ Book your appointment at ${salon}: ${url}`;
}

/** A friendly share message (used for the WhatsApp / generic share text). */
export function shareText(salon: string, url: string): string {
  return (
    `Book your next appointment at ${salon} online — pick a service, stylist & time in ` +
    `under a minute ✨\n${url}`
  );
}

/** wa.me share link carrying the booking message (no number = chooser). */
export function waShareUrl(salon: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(shareText(salon, url))}`;
}
