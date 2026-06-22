import Link from "next/link";

// Helper: paise -> ₹ with Indian formatting.
function formatINR(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

type ServiceRow = {
  id: string;
  name: string;
  price_paise: number;
  duration_min: number;
  branch_id: string;
  branches: { name: string; city: string | null } | null;
};

/**
 * Phase 1 booking — Step 1: pick a service. For a multi-branch brand (Phase 4),
 * this first asks the customer to pick a **location**, then shows that branch's
 * menu. A single-branch brand skips straight to services. The customer record is
 * shared org-wide (by mobile), so booking at any branch builds one profile.
 */
export default async function BookPage({
  searchParams,
}: {
  searchParams: { stylist?: string; branch?: string };
}) {
  const stylistId = searchParams.stylist || null;
  const stylistQuery = stylistId ? `?stylist=${stylistId}` : "";

  let services: ServiceRow[] | null = null;
  let stylistName: string | null = null;

  try {
    // Guest browsing is unauthenticated, so the org-scoped RLS client returns
    // nothing. The public menu (active services + their branch) is read server
    // side with the service-role client, per the Phase-1 design — only the
    // fields rendered below ever reach the browser.
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const supabase = createAdminClient();
    const { data } = await supabase
      .from("services")
      .select("id, name, price_paise, duration_min, branch_id, branches(name, city)")
      .eq("is_active", true)
      .order("name");
    services = (data ?? []) as unknown as ServiceRow[];

    if (stylistId) {
      const { data: stylist } = await supabase
        .from("stylists")
        .select("name")
        .eq("id", stylistId)
        .maybeSingle();
      stylistName = stylist?.name ?? null;
    }
  } catch {
    services = null; // Supabase not configured yet.
  }

  // Distinct branches present in the menu.
  const branchMap = new Map<string, { id: string; name: string; city: string | null; count: number }>();
  for (const s of services ?? []) {
    const cur = branchMap.get(s.branch_id) ?? { id: s.branch_id, name: s.branches?.name ?? "Branch", city: s.branches?.city ?? null, count: 0 };
    cur.count += 1;
    branchMap.set(s.branch_id, cur);
  }
  const branches = [...branchMap.values()].sort((a, b) => a.name.localeCompare(b.name));

  const selectedBranch =
    searchParams.branch && branchMap.has(searchParams.branch) ? searchParams.branch : null;
  const multiBranch = branches.length > 1;

  // Show the location step when there are several branches and none is chosen yet.
  const showLocationStep = multiBranch && !selectedBranch;
  const visibleServices = (services ?? []).filter((s) => !selectedBranch || s.branch_id === selectedBranch);

  return (
    <main className="container">
      <Link
        href={selectedBranch ? `/book${stylistQuery}` : "/"}
        className="muted"
        style={{ textDecoration: "none" }}
      >
        ← {selectedBranch ? "Locations" : "Back"}
      </Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>
        {showLocationStep ? "Pick a location" : "Pick a service"}
      </h1>

      {stylistName && (
        <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span>
            Booking with <strong>{stylistName}</strong>
          </span>
          <Link href="/book" className="muted" style={{ fontSize: 13 }}>
            Clear
          </Link>
        </div>
      )}

      {services === null ? (
        <div className="card">
          <strong>No services yet.</strong>
          <p className="muted" style={{ marginBottom: 0 }}>
            Configure Supabase (.env.local), run the migration, and seed a service to see the live catalog here.
          </p>
        </div>
      ) : showLocationStep ? (
        branches.map((b) => (
          <Link
            key={b.id}
            href={`/book?branch=${b.id}${stylistId ? `&stylist=${stylistId}` : ""}`}
            className="card"
            style={{ display: "block", textDecoration: "none", color: "var(--fg)" }}
          >
            <strong>{b.name}</strong>
            <div className="muted">
              {b.city ? `${b.city} · ` : ""}{b.count} service{b.count === 1 ? "" : "s"}
            </div>
          </Link>
        ))
      ) : visibleServices.length > 0 ? (
        <>
          {selectedBranch && (
            <p className="muted" style={{ marginTop: 0 }}>
              {branchMap.get(selectedBranch)?.name}
              {branchMap.get(selectedBranch)?.city ? ` · ${branchMap.get(selectedBranch)?.city}` : ""}
            </p>
          )}
          {visibleServices.map((s) => (
            <Link
              key={s.id}
              href={`/book/${s.id}${stylistQuery}`}
              className="card"
              style={{ display: "block", textDecoration: "none", color: "var(--fg)" }}
            >
              <strong>{s.name}</strong>
              <div className="muted">
                {s.duration_min} min · {formatINR(s.price_paise)}{" "}
                <span style={{ fontSize: 12 }}>(incl. GST)</span>
              </div>
            </Link>
          ))}
        </>
      ) : (
        <div className="card">
          <strong>No services yet.</strong>
          <p className="muted" style={{ marginBottom: 0 }}>
            Seed a service to see the live catalog here.
          </p>
        </div>
      )}
    </main>
  );
}
