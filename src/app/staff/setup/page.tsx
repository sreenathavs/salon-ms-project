import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createSalon } from "./actions";

export default async function SetupPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/setup");

  // Already running a salon? Skip setup.
  const { data: already } = await supabase.from("memberships").select("id").limit(1);
  if (already && already.length > 0) redirect("/staff");

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>
        ← Staff
      </Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>Set up your salon</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        This creates your salon and makes you the owner. You can invite staff next.
      </p>

      {searchParams.error && (
        <p style={{ color: "#dc2626" }} role="alert">
          {searchParams.error}
        </p>
      )}

      <form action={createSalon} style={{ display: "grid", gap: 12 }}>
        <Field label="Salon name *">
          <input name="orgName" required placeholder="Glow & Co." style={inputStyle} />
        </Field>
        <Field label="Branch name" hint="Defaults to the salon name">
          <input name="branchName" placeholder="Banjara Hills" style={inputStyle} />
        </Field>
        <div style={{ display: "flex", gap: 10 }}>
          <Field label="City" style={{ flex: 1 }}>
            <input name="city" placeholder="Hyderabad" style={inputStyle} />
          </Field>
          <Field label="Contact mobile" style={{ flex: 1 }}>
            <input name="phone" inputMode="numeric" placeholder="98765 43210" style={inputStyle} />
          </Field>
        </div>
        <Field label="Address">
          <input name="address" placeholder="Shop no, street, area" style={inputStyle} />
        </Field>
        <Field label="GSTIN" hint="Shown on every GST invoice">
          <input name="gstin" placeholder="36ABCDE1234F1Z5" style={inputStyle} />
        </Field>
        <Field label="UPI VPA" hint="For UPI QR / collect at checkout (no gateway needed)">
          <input name="upiVpa" placeholder="glowandco@upi" style={inputStyle} />
        </Field>
        <div style={{ display: "flex", gap: 10 }}>
          <Field label="Opens (hour)" style={{ flex: 1 }}>
            <input name="openHour" type="number" min={0} max={23} defaultValue={10} style={inputStyle} />
          </Field>
          <Field label="Closes (hour)" style={{ flex: 1 }}>
            <input name="closeHour" type="number" min={0} max={23} defaultValue={20} style={inputStyle} />
          </Field>
        </div>
        <button className="btn" type="submit" style={{ marginTop: 6 }}>
          Create salon
        </button>
      </form>
    </main>
  );
}

function Field({
  label,
  hint,
  children,
  style,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span>
      {children}
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px 14px",
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--bg)",
  color: "var(--fg)",
  fontSize: 16,
};
