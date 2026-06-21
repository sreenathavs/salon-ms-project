import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatINR } from "@/lib/billing/gst";
import { formatSlotTime } from "@/lib/booking/slots";
import { getPaymentProvider } from "@/lib/payments";
import { payDeposit } from "./actions";

function authPhone(user: { phone?: string | null } | null): string | null {
  if (!user?.phone) return null;
  return `+${user.phone.replace(/^\+/, "")}`;
}

function formatDay(d: Date) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata",
  }).format(d);
}

export default async function DepositPage({
  params,
  searchParams,
}: {
  params: { appointmentId: string };
  searchParams: { error?: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const phone = authPhone(user);
  if (!phone) redirect(`/login?next=/book/deposit/${params.appointmentId}`);

  const admin = createAdminClient();
  const { data: apptRaw } = await admin
    .from("appointments")
    .select("starts_at, status, deposit_paid, services(name), branches(name, deposit_paise), customers(phone)")
    .eq("id", params.appointmentId)
    .maybeSingle();

  const a = apptRaw as unknown as {
    starts_at: string;
    deposit_paid: boolean;
    services: { name: string } | null;
    branches: { name: string; deposit_paise: number } | null;
    customers: { phone: string } | null;
  } | null;

  if (!a || a.customers?.phone !== phone) redirect("/");
  // Already paid, or no deposit required → straight to confirmation.
  if (a.deposit_paid || (a.branches?.deposit_paise ?? 0) <= 0) {
    redirect(`/book/confirmed?id=${params.appointmentId}`);
  }

  const amount = a.branches!.deposit_paise;
  const start = new Date(a.starts_at);
  const isSandbox = getPaymentProvider().id === "stub";

  return (
    <main className="container">
      <h1 style={{ fontSize: 22, marginTop: 12 }}>Secure your slot</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {a.branches?.name ?? "The salon"} asks for a small deposit to hold your booking. It&apos;s
        adjusted against your final bill.
      </p>

      <div className="card">
        <div style={{ fontSize: 18, fontWeight: 700 }}>{a.services?.name ?? "Your service"}</div>
        <div className="muted" style={{ marginTop: 6 }}>{formatDay(start)}</div>
        <div className="muted">at {formatSlotTime(start)} (IST)</div>
        <hr style={{ border: "none", borderTop: "1px solid var(--border)", margin: "12px 0" }} />
        <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}>
          <span>Deposit due now</span>
          <span>{formatINR(amount)}</span>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>Credited to your bill at checkout.</div>
      </div>

      {searchParams.error && <p role="alert" style={{ color: "#dc2626" }}>{searchParams.error}</p>}

      <form action={payDeposit}>
        <input type="hidden" name="appointmentId" value={params.appointmentId} />
        <button className="btn" type="submit">Pay {formatINR(amount)} deposit</button>
      </form>

      {isSandbox && (
        <p className="muted" style={{ fontSize: 12, marginTop: 10, textAlign: "center" }}>
          ⚠️ Sandbox mode — no real payment is taken. Wire a gateway (set
          <code style={{ margin: "0 4px" }}>PAYMENT_PROVIDER</code>) to charge for real.
        </p>
      )}

      <p style={{ textAlign: "center", marginTop: 12 }}>
        <Link href="/book" className="muted" style={{ fontSize: 13 }}>Cancel</Link>
      </p>
    </main>
  );
}
