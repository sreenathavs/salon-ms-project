import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { bookingUrl, embedButtonHtml, bioLine, waShareUrl } from "@/lib/share/embed";

/** Resolve the public site origin: explicit env override, else the request host. */
function siteOrigin(): string {
  const env = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (env) return env.replace(/\/+$/, "");
  const h = headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function SharePage() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/share");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) redirect("/staff");

  const origin = siteOrigin();
  const orgId = ctx.branches[0].organization_id;

  const supabase = createClient();
  const { data: org } = await supabase.from("organizations").select("name").eq("id", orgId).maybeSingle();
  const salon = org?.name ?? ctx.branches[0].name;

  const brandUrl = bookingUrl(origin);
  const multiBranch = ctx.branches.length > 1;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Share &amp; embed</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Put a “Book” button everywhere your clients find you — Instagram bio, Google Business, your
        website or a link-in-bio.
      </p>

      {/* Brand booking link */}
      <h2 style={sectionStyle}>Your booking link</h2>
      <LinkCard label="Brand-wide (asks for a location)" url={brandUrl} salon={salon} />

      {multiBranch && (
        <>
          <h2 style={sectionStyle}>Per-branch links</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
            Skip the location step — point each profile straight at its own branch.
          </p>
          <div style={{ display: "grid", gap: 10 }}>
            {ctx.branches
              .filter((b) => b.organization_id === orgId)
              .map((b) => (
                <LinkCard key={b.id} label={b.name} url={bookingUrl(origin, b.id)} salon={salon} />
              ))}
          </div>
        </>
      )}

      {/* Embed button */}
      <h2 style={sectionStyle}>Website / link-in-bio button</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Paste this HTML into your website or any tool that accepts an embed. It’s self-styled, so it
        looks the same everywhere.
      </p>
      <CodeBlock text={embedButtonHtml(brandUrl)} />
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="muted" style={{ fontSize: 13 }}>Preview:</span>
        <a
          href={brandUrl}
          target="_blank"
          rel="noopener"
          style={{ display: "inline-block", padding: "12px 22px", borderRadius: 9999, background: "#111", color: "#fff", font: "600 15px/1 system-ui, sans-serif", textDecoration: "none" }}
        >
          Book now →
        </a>
      </div>

      {/* Social captions */}
      <h2 style={sectionStyle}>Ready-to-paste copy</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        For your Instagram bio, a Google Business post, or a Stories link sticker.
      </p>
      <CodeBlock text={bioLine(salon, brandUrl)} />

      <h2 style={sectionStyle}>Google Business Profile</h2>
      <div className="card">
        <p style={{ margin: "0 0 8px" }}>
          In your Google Business Profile, open <strong>Bookings</strong> (or{" "}
          <strong>Edit profile → Booking</strong>) and paste your booking link as the appointment URL:
        </p>
        <CodeBlock text={brandUrl} inline />
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
          Customers then get a “Book” button right on your Google listing and Maps.
        </p>
      </div>

      {/* WhatsApp share */}
      <h2 style={sectionStyle}>Share now</h2>
      <a href={waShareUrl(salon, brandUrl)} target="_blank" rel="noopener" className="btn" style={{ display: "block", textAlign: "center" }}>
        Share on WhatsApp
      </a>

      <p className="muted" style={{ fontSize: 12, marginTop: 18 }}>
        Links use{" "}
        {process.env.NEXT_PUBLIC_SITE_URL ? "your configured domain" : "the current site address"}. Set{" "}
        <code>NEXT_PUBLIC_SITE_URL</code> to pin a custom domain on every link.
      </p>
    </main>
  );
}

function LinkCard({ label, url, salon }: { label: string; url: string; salon: string }) {
  return (
    <div className="card" style={{ margin: 0, display: "grid", gap: 8 }}>
      <span style={{ fontWeight: 700, fontSize: 14 }}>{label}</span>
      <input readOnly value={url} style={fieldStyle} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <a href={url} target="_blank" rel="noopener" style={ghostBtn}>Open</a>
        <a href={waShareUrl(salon, url)} target="_blank" rel="noopener" style={ghostBtn}>Share</a>
      </div>
    </div>
  );
}

function CodeBlock({ text, inline }: { text: string; inline?: boolean }) {
  return (
    <pre
      style={{
        margin: inline ? "0 0 8px" : "0 0 12px",
        padding: "12px 14px",
        borderRadius: 12,
        border: "1px solid var(--border)",
        background: "var(--bg)",
        color: "var(--fg)",
        fontSize: 13,
        whiteSpace: "pre-wrap",
        wordBreak: "break-all",
        overflowX: "auto",
      }}
    >
      <code>{text}</code>
    </pre>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const fieldStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 14, fontFamily: "monospace",
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 14px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13,
  textDecoration: "none", display: "inline-block",
};
