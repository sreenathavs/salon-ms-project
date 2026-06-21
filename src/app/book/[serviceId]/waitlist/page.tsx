import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { joinWaitlist } from "./actions";

export default async function WaitlistJoinPage({
  params,
  searchParams,
}: {
  params: { serviceId: string };
  searchParams: { error?: string };
}) {
  // Prefill the phone if the visitor happens to be logged in.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = user?.phone ? user.phone.replace(/^\+?91/, "") : "";

  let serviceName: string | null = null;
  try {
    const { data } = await createAdminClient()
      .from("services")
      .select("name")
      .eq("id", params.serviceId)
      .maybeSingle();
    serviceName = data?.name ?? null;
  } catch {
    serviceName = null;
  }

  return (
    <main className="container">
      <Link href={`/book/${params.serviceId}`} className="muted" style={{ textDecoration: "none" }}>
        ← Back to slots
      </Link>

      <h1 style={{ fontSize: 22, marginTop: 12 }}>Join the waitlist</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {serviceName ? `Fully booked for ${serviceName}?` : "Fully booked?"} Pop your name down and
        we&apos;ll text you the moment a chair opens up.
      </p>

      {searchParams.error && (
        <div role="alert" className="card" style={{ background: "#fef2f2", color: "#b91c1c" }}>
          {searchParams.error}
        </div>
      )}

      <form action={joinWaitlist} style={{ display: "grid", gap: 12, marginTop: 8 }}>
        <input type="hidden" name="serviceId" value={params.serviceId} />
        <label style={{ display: "grid", gap: 4 }}>
          <span className="muted" style={{ fontSize: 13 }}>Your name</span>
          <input name="name" required placeholder="Aarav" style={inputStyle} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span className="muted" style={{ fontSize: 13 }}>Mobile number</span>
          <input
            name="phone"
            required
            inputMode="numeric"
            defaultValue={phone}
            placeholder="98765 43210"
            style={inputStyle}
          />
        </label>
        <button className="btn" type="submit">
          Join the waitlist
        </button>
      </form>
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "14px 14px",
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--card)",
  color: "var(--fg)",
  fontSize: 16,
};
