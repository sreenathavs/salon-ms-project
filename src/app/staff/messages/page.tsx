import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { runDispatchNow } from "./actions";

type Message = {
  id: string;
  to_phone: string;
  channel: string;
  template: string;
  body: string;
  status: string;
  provider: string | null;
  error: string | null;
  scheduled_at: string;
  sent_at: string | null;
  created_at: string;
};

const TEMPLATE_LABEL: Record<string, string> = {
  booking_confirmation: "Booking confirmation",
  booking_reminder: "Reminder",
  invoice: "Invoice",
};

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  queued: { bg: "#fef9c3", fg: "#854d0e", label: "Queued" },
  sent: { bg: "#dcfce7", fg: "#166534", label: "Sent" },
  skipped: { bg: "#e5e7eb", fg: "#374151", label: "Skipped" },
  failed: { bg: "#fee2e2", fg: "#991b1b", label: "Failed" },
};

function fmt(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata",
  }).format(new Date(iso));
}

export default async function MessagesPage() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/messages");
  if (ctx.memberships.length === 0) redirect("/staff");

  const supabase = createClient();
  const { data } = await supabase
    .from("message_outbox")
    .select("id, to_phone, channel, template, body, status, provider, error, scheduled_at, sent_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const messages = (data ?? []) as Message[];
  const queued = messages.filter((m) => m.status === "queued").length;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Messages</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        WhatsApp confirmations & reminders · {queued} queued
      </p>

      <div className="card" style={{ fontSize: 13 }}>
        Delivery runs on a schedule (the <code>/api/notify/dispatch</code> cron). Automated sending
        needs a WhatsApp BSP + DLT-approved templates — until then the <strong>stub</strong> adapter
        simulates delivery (rows show <em>Sent · stub</em>).
        {ctx.isAdmin && (
          <form action={runDispatchNow} style={{ marginTop: 10 }}>
            <button className="btn" type="submit" style={{ minHeight: 44 }}>Send queued now</button>
          </form>
        )}
      </div>

      {messages.length === 0 ? (
        <div className="card"><span className="muted">No messages yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {messages.map((m) => {
            const s = STATUS_STYLE[m.status] ?? STATUS_STYLE.queued;
            return (
              <div key={m.id} className="card" style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>
                    {TEMPLATE_LABEL[m.template] ?? m.template}
                    <span className="muted" style={{ fontWeight: 400 }}> · {m.to_phone}</span>
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: s.bg, color: s.fg }}>
                    {s.label}{m.provider ? ` · ${m.provider}` : ""}
                  </span>
                </div>
                <p className="muted" style={{ fontSize: 13, margin: "8px 0 6px", whiteSpace: "pre-wrap" }}>{m.body}</p>
                <div className="muted" style={{ fontSize: 11 }}>
                  {m.sent_at ? `Sent ${fmt(m.sent_at)}` : `Scheduled ${fmt(m.scheduled_at)}`}
                  {m.error ? ` · ${m.error}` : ""}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
