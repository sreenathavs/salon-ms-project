import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { Avatar } from "../Avatar";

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
            {stylist.rating != null && <span style={{ fontWeight: 700 }}>★ {stylist.rating.toFixed(1)}</span>}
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

      <div style={{ position: "sticky", bottom: 16, marginTop: 24 }}>
        <Link href={`/book?stylist=${stylist.id}`} className="btn">
          Book with {stylist.name.split(" ")[0]}
        </Link>
      </div>
    </main>
  );
}
