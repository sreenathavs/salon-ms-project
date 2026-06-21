import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { submitReview } from "./actions";

function authPhone(user: { phone?: string | null } | null): string | null {
  if (!user?.phone) return null;
  return `+${user.phone.replace(/^\+/, "")}`;
}

type ApptDetail = {
  status: string;
  service: string | null;
  stylist: string | null;
  salon: string | null;
  customerPhone: string | null;
};

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: { appointmentId: string };
  searchParams: { done?: string; error?: string };
}) {
  // Gate on login — a review is tied to the customer's verified mobile.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = authPhone(user);
  if (!phone) redirect(`/login?next=/review/${params.appointmentId}`);

  const admin = createAdminClient();
  const { data: apptRaw } = await admin
    .from("appointments")
    .select("status, services(name), stylists(name), branches(name), customers(phone)")
    .eq("id", params.appointmentId)
    .maybeSingle();

  const a = apptRaw as unknown as {
    status: string;
    services: { name: string } | null;
    stylists: { name: string } | null;
    branches: { name: string } | null;
    customers: { phone: string } | null;
  } | null;

  const detail: ApptDetail | null = a
    ? {
        status: a.status,
        service: a.services?.name ?? null,
        stylist: a.stylists?.name ?? null,
        salon: a.branches?.name ?? null,
        customerPhone: a.customers?.phone ?? null,
      }
    : null;

  // Not this customer's visit — don't reveal anything.
  if (!detail || detail.customerPhone !== phone) {
    return (
      <main className="container" style={{ textAlign: "center" }}>
        <h1 style={{ fontSize: 22, marginTop: 24 }}>Review not found</h1>
        <p className="muted">This review link isn&apos;t for your account.</p>
        <Link href="/" className="btn" style={{ marginTop: 12 }}>Home</Link>
      </main>
    );
  }

  // Thank-you state after submitting.
  if (searchParams.done) {
    return (
      <main className="container" style={{ textAlign: "center" }}>
        <div style={{ fontSize: 56, marginTop: 24 }}>💜</div>
        <h1 style={{ fontSize: 24 }}>Thanks for the love!</h1>
        <p className="muted">Your feedback helps {detail.salon ?? "the salon"} and our artists shine.</p>
        <Link href="/rewards" className="btn" style={{ marginTop: 12 }}>See my rewards</Link>
        <Link
          href="/book"
          className="btn"
          style={{ marginTop: 12, background: "transparent", color: "var(--accent)", border: "1px solid var(--border)" }}
        >
          Book again
        </Link>
      </main>
    );
  }

  // Load any existing review so the form is pre-filled (editable).
  const { data: existing } = await admin
    .from("reviews")
    .select("rating, comment")
    .eq("appointment_id", params.appointmentId)
    .maybeSingle();

  return (
    <main className="container">
      <Link href="/" className="muted" style={{ textDecoration: "none" }}>← Home</Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>How was your visit? ✨</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {detail.service ?? "Your service"}
        {detail.stylist ? ` with ${detail.stylist}` : ""}
        {detail.salon ? ` · ${detail.salon}` : ""}
      </p>

      {searchParams.error && (
        <p role="alert" style={{ color: "#dc2626" }}>{searchParams.error}</p>
      )}

      <form action={submitReview} className="card" style={{ display: "grid", gap: 16 }}>
        <input type="hidden" name="appointmentId" value={params.appointmentId} />

        <div style={{ display: "grid", gap: 6, justifyItems: "center" }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Tap to rate</span>
          <div className="star-rating">
            {[5, 4, 3, 2, 1].map((n) => (
              <span key={n} style={{ display: "contents" }}>
                <input
                  type="radio"
                  id={`star${n}`}
                  name="rating"
                  value={n}
                  defaultChecked={existing?.rating === n}
                />
                <label htmlFor={`star${n}`} aria-label={`${n} star${n > 1 ? "s" : ""}`} />
              </span>
            ))}
          </div>
        </div>

        <label style={{ display: "grid", gap: 4 }}>
          <span style={{ fontWeight: 600, fontSize: 14 }}>Anything to add? (optional)</span>
          <textarea
            name="comment"
            rows={3}
            defaultValue={existing?.comment ?? ""}
            placeholder="Loved the balayage and the vibe 💇‍♀️"
            style={{
              width: "100%", padding: "12px 14px", borderRadius: 12, border: "1px solid var(--border)",
              background: "var(--bg)", color: "var(--fg)", fontSize: 16, fontFamily: "inherit", resize: "vertical",
            }}
          />
        </label>

        <button className="btn" type="submit">
          {existing ? "Update my review" : "Submit review"}
        </button>
      </form>
    </main>
  );
}
