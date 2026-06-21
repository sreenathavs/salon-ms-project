import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

function formatDay(d: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(d);
}

export default async function RedeemedPage({
  searchParams,
}: {
  searchParams: { code?: string };
}) {
  const code = searchParams.code;
  if (!code) redirect("/rewards");

  // Verify the voucher belongs to the logged-in customer before revealing it.
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = user?.phone ? `+${user.phone.replace(/^\+/, "")}` : null;
  if (!phone) redirect("/login?next=/rewards");

  const admin = createAdminClient();
  const { data: customer } = await admin
    .from("customers")
    .select("id")
    .eq("phone", phone)
    .limit(1)
    .maybeSingle();

  let reward: { name: string; expires_at: string | null } | null = null;
  if (customer) {
    const { data: redemption } = await admin
      .from("loyalty_redemptions")
      .select("expires_at, customer_id, loyalty_rewards(name)")
      .eq("voucher_code", code)
      .single();
    if (redemption && redemption.customer_id === customer.id) {
      reward = {
        // @ts-expect-error nested select typing is loose without generated types
        name: redemption.loyalty_rewards?.name ?? "Your reward",
        expires_at: redemption.expires_at,
      };
    }
  }

  return (
    <main className="container" style={{ textAlign: "center" }}>
      <div style={{ fontSize: 56, marginTop: 24 }}>🎁</div>
      <h1 style={{ fontSize: 26 }}>Reward unlocked!</h1>

      {reward ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>{reward.name}</p>
          <div
            className="card"
            style={{
              border: "2px dashed var(--accent)",
              background: "transparent",
            }}
          >
            <div className="muted" style={{ fontSize: 12 }}>Show this code at the salon</div>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 2, color: "var(--accent)" }}>
              {code}
            </div>
            {reward.expires_at && (
              <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>
                Valid until {formatDay(new Date(reward.expires_at))}
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="muted">Your voucher has been issued.</p>
      )}

      <Link href="/rewards" className="btn" style={{ marginTop: 16 }}>
        Back to rewards
      </Link>
    </main>
  );
}
