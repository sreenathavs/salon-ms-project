import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { summariseRatings, displayRating, stars } from "@/lib/reviews/engine";
import { Avatar } from "../Avatar";

function reviewDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

type Stylist = {
  id: string;
  name: string;
  title: string | null;
  bio: string | null;
  specialties: string[];
  avatar_url: string | null;
  portfolio_urls: string[];
  instagram: string | null;
  rating: number | null;
};

export default async function StylistProfile({ params }: { params: { id: string } }) {
  let stylist: Stylist | null = null;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("stylists")
      .select("id, name, title, bio, specialties, avatar_url, portfolio_urls, instagram, rating")
      .eq("id", params.id)
      .eq("is_active", true)
      .maybeSingle();
    stylist = data;
  } catch {
    stylist = null;
  }

  if (!stylist) notFound();

  // Real reviews (public marketing content) — read service-role like the profile.
  let reviews: { rating: number; comment: string | null; created_at: string }[] = [];
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("reviews")
      .select("rating, comment, created_at")
      .eq("stylist_id", stylist.id)
      .order("created_at", { ascending: false })
      .limit(20);
    reviews = data ?? [];
  } catch {
    reviews = [];
  }
  const summary = summariseRatings(reviews);
  const shown = displayRating(stylist.rating, summary);
  const comments = reviews.filter((r) => r.comment && r.comment.trim().length > 0).slice(0, 5);

  return (
    <main className="container">
      <Link href="/stylists" className="muted" style={{ textDecoration: "none" }}>
        ← All artists
      </Link>

      <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 12 }}>
        <Avatar url={stylist.avatar_url} name={stylist.name} size={76} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 22, margin: 0 }}>{stylist.name}</h1>
          {stylist.title && (
            <div className="muted" style={{ fontSize: 14 }}>
              {stylist.title}
            </div>
          )}
          <div style={{ display: "flex", gap: 12, marginTop: 4, fontSize: 13 }}>
            {shown.value != null && (
              <span style={{ fontWeight: 700 }}>
                ★ {shown.value.toFixed(1)}
                {summary.count > 0 && (
                  <span className="muted" style={{ fontWeight: 500 }}> ({summary.count})</span>
                )}
              </span>
            )}
            {stylist.instagram && (
              <a
                href={`https://instagram.com/${stylist.instagram}`}
                target="_blank"
                rel="noopener noreferrer"
                className="muted"
              >
                @{stylist.instagram}
              </a>
            )}
          </div>
        </div>
      </div>

      {stylist.bio && <p style={{ marginTop: 16 }}>{stylist.bio}</p>}

      {stylist.specialties.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
          {stylist.specialties.map((sp) => (
            <span
              key={sp}
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: "5px 10px",
                borderRadius: 999,
                background: "var(--card)",
              }}
            >
              {sp}
            </span>
          ))}
        </div>
      )}

      {/* Portfolio — "the look" gallery */}
      {stylist.portfolio_urls.length > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>The look book</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {stylist.portfolio_urls.map((url, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={url}
                alt={`${stylist.name} portfolio ${i + 1}`}
                style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 12 }}
              />
            ))}
          </div>
        </>
      )}

      {/* Client reviews */}
      {summary.count > 0 && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 22, marginBottom: 8 }}>
            Reviews <span className="muted" style={{ fontWeight: 500 }}>({summary.count})</span>
          </h2>
          <div className="card" style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 0 }}>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{summary.averageLabel}</div>
            <div>
              <div style={{ color: "#f59e0b", fontSize: 16 }}>{stars(summary.average)}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                from {summary.count} visit{summary.count > 1 ? "s" : ""}
              </div>
            </div>
          </div>
          {comments.map((r, i) => (
            <div key={i} className="card" style={{ marginTop: 8 }}>
              <div style={{ color: "#f59e0b", fontSize: 14 }}>{stars(r.rating)}</div>
              <p style={{ margin: "6px 0 4px" }}>{r.comment}</p>
              <div className="muted" style={{ fontSize: 12 }}>{reviewDate(r.created_at)}</div>
            </div>
          ))}
        </>
      )}

      <div style={{ position: "sticky", bottom: 16, marginTop: 24 }}>
        <Link href={`/book?stylist=${stylist.id}`} className="btn">
          Book with {stylist.name.split(" ")[0]}
        </Link>
      </div>
    </main>
  );
}
