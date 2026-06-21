import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

// Helper: paise -> ₹ with Indian formatting.
function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

/**
 * Phase 1 booking stub — Step 1: pick a service.
 * Reads the live catalog from Supabase. Until env vars + data exist, it falls
 * back to a friendly empty state so the scaffold runs without a backend.
 */
export default async function BookPage() {
  let services:
    | { id: string; name: string; price_paise: number; duration_min: number }[]
    | null = null;

  try {
    const supabase = createClient();
    const { data } = await supabase
      .from("services")
      .select("id, name, price_paise, duration_min")
      .eq("is_active", true)
      .order("name");
    services = data;
  } catch {
    services = null; // Supabase not configured yet.
  }

  return (
    <main className="container">
      <Link href="/" className="muted" style={{ textDecoration: "none" }}>
        ← Back
      </Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>Pick a service</h1>

      {services && services.length > 0 ? (
        services.map((s) => (
          <Link
            key={s.id}
            href={`/book/${s.id}`}
            className="card"
            style={{ display: "block", textDecoration: "none", color: "var(--fg)" }}
          >
            <strong>{s.name}</strong>
            <div className="muted">
              {s.duration_min} min · {formatINR(s.price_paise)}{" "}
              <span style={{ fontSize: 12 }}>(incl. GST)</span>
            </div>
          </Link>
        ))
      ) : (
        <div className="card">
          <strong>No services yet.</strong>
          <p className="muted" style={{ marginBottom: 0 }}>
            Configure Supabase (.env.local), run the migration, and seed a
            service to see the live catalog here.
          </p>
        </div>
      )}
    </main>
  );
}
