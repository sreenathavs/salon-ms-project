import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { Avatar } from "./Avatar";

type StylistCard = {
  id: string;
  name: string;
  title: string | null;
  specialties: string[];
  avatar_url: string | null;
  rating: number | null;
};

export default async function StylistsPage() {
  let stylists: StylistCard[] = [];
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("stylists")
      .select("id, name, title, specialties, avatar_url, rating")
      .eq("is_active", true)
      .order("name");
    stylists = data ?? [];
  } catch {
    stylists = [];
  }

  return (
    <main className="container">
      <Link href="/" className="muted" style={{ textDecoration: "none" }}>
        ← Home
      </Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>Meet the artists</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Find your match, then book the look.
      </p>

      {stylists.length === 0 ? (
        <div className="card">
          <span className="muted">No stylist profiles yet — check back soon.</span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {stylists.map((s) => (
            <Link
              key={s.id}
              href={`/stylists/${s.id}`}
              className="card"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                textDecoration: "none",
                color: "var(--fg)",
              }}
            >
              <Avatar url={s.avatar_url} name={s.name} size={56} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700 }}>{s.name}</div>
                {s.title && (
                  <div className="muted" style={{ fontSize: 13 }}>
                    {s.title}
                  </div>
                )}
                {s.specialties.length > 0 && (
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {s.specialties.slice(0, 3).join(" · ")}
                  </div>
                )}
              </div>
              {s.rating != null && (
                <div style={{ fontWeight: 700, fontSize: 14 }}>★ {s.rating.toFixed(1)}</div>
              )}
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
