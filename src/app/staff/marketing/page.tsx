import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { inSegment, segmentLabel, LAPSED_DAYS, type SegmentId } from "@/lib/marketing/segments";
import { sendCampaign, saveAutomation } from "./actions";

type Automation = {
  kind: "birthday" | "winback" | "festival";
  is_enabled: boolean;
  config: { days?: number; date?: string; label?: string } | null;
  body: string;
};
type Campaign = {
  id: string; name: string; segment: string; audience_count: number; sent_count: number; created_at: string;
};

const SEGMENTS: SegmentId[] = ["all", "lapsed", "recent"];

function fmtDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export default async function MarketingPage({
  searchParams,
}: {
  searchParams: { error?: string; sent?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/marketing");
  if (!ctx.isAdmin) redirect("/staff");

  const adminMem = ctx.memberships.find((m) => m.role === "owner" || m.role === "manager");
  if (!adminMem) redirect("/staff");
  const orgId = adminMem.organization_id;

  const supabase = createClient();
  const [{ data: org }, { data: custData }, { data: apptData }, { data: autoData }, { data: campData }] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    supabase.from("customers").select("id, phone").eq("organization_id", orgId),
    supabase.from("appointments").select("customer_id, starts_at").eq("status", "completed"),
    supabase.from("automations").select("kind, is_enabled, config, body").eq("organization_id", orgId),
    supabase.from("campaigns").select("id, name, segment, audience_count, sent_count, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(20),
  ]);

  const salon = org?.name ?? "your salon";
  const lastVisit = new Map<string, string>();
  for (const a of (apptData ?? []) as { customer_id: string; starts_at: string }[]) {
    const cur = lastVisit.get(a.customer_id);
    if (!cur || a.starts_at > cur) lastVisit.set(a.customer_id, a.starts_at);
  }
  const withPhone = ((custData ?? []) as { id: string; phone: string }[]).filter((c) => c.phone);
  const segCount = (seg: SegmentId) => withPhone.filter((c) => inSegment(seg, lastVisit.get(c.id) ?? null)).length;

  const autos = new Map((autoData ?? []).map((a) => [a.kind, a as Automation]));
  const campaigns = (campData ?? []) as Campaign[];

  const auto = (kind: Automation["kind"]): Automation =>
    autos.get(kind) ?? { kind, is_enabled: false, config: {}, body: "" };

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Marketing</h1>
      <p className="muted" style={{ marginTop: 0 }}>Campaigns &amp; lifecycle automations · sent via WhatsApp/SMS</p>

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}
      {searchParams.sent && (
        <div className="card" style={{ background: "#f0fdf4", borderColor: "#bbf7d0" }}>
          <strong>✅ Queued {searchParams.sent} message{searchParams.sent === "1" ? "" : "s"}.</strong>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>They send on the next dispatch (stub simulates delivery until a WhatsApp BSP is wired).</div>
        </div>
      )}

      {/* Compose a campaign */}
      <h2 style={sectionStyle}>New campaign</h2>
      <div className="card">
        <form action={sendCampaign} style={{ display: "grid", gap: 10 }}>
          <input type="hidden" name="organizationId" value={orgId} />
          <Field label="Campaign name">
            <input name="name" placeholder="Monsoon hair offer" required style={inputStyle} />
          </Field>
          <Field label="Audience">
            <select name="segment" defaultValue="all" style={inputStyle}>
              {SEGMENTS.map((s) => (
                <option key={s} value={s}>{segmentLabel(s)} · {segCount(s)}</option>
              ))}
            </select>
          </Field>
          <Field label="Message">
            <textarea name="body" rows={4} required placeholder={`Hi {name}! Treat yourself at ${salon} this week — 20% off all services. Book now 💜`} style={{ ...inputStyle, resize: "vertical" }} />
          </Field>
          <span className="muted" style={{ fontSize: 12 }}>Personalise with <code>{"{name}"}</code> and <code>{"{salon}"}</code>.</span>
          <button className="btn" type="submit">Send campaign</button>
        </form>
      </div>

      {/* Lifecycle automations */}
      <h2 style={sectionStyle}>Automations</h2>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>Run automatically on the scheduled dispatch — once per customer per period.</p>

      <AutomationCard
        orgId={orgId} kind="birthday" title="🎂 Birthday" auto={auto("birthday")}
        hint="Sends on a customer's birthday (needs their date of birth on file)."
        defaultBody={`Happy birthday, {name}! 🎉 Celebrate with a treat at {salon} — enjoy a special birthday offer this month. 💜`}
      />
      <AutomationCard
        orgId={orgId} kind="winback" title="💔 Win-back lapsed" auto={auto("winback")}
        hint={`Sends to customers who haven't visited in N days (default ${LAPSED_DAYS}).`}
        defaultBody={`We miss you, {name}! It's been a while — come back to {salon} and enjoy 15% off your next visit. 💜`}
      />
      <AutomationCard
        orgId={orgId} kind="festival" title="🎊 Festival" auto={auto("festival")}
        hint="Sends to everyone on the date you set (e.g. Diwali)."
        defaultBody={`Happy festival, {name}! 🪔 Celebrate with {salon} — special festive offers all week. Book your slot now!`}
      />

      {/* Recent campaigns */}
      <h2 style={sectionStyle}>Recent campaigns</h2>
      {campaigns.length === 0 ? (
        <div className="card"><span className="muted">No campaigns sent yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {campaigns.map((c) => (
            <div key={c.id} className="card" style={{ margin: 0, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>
                <div style={{ fontWeight: 600 }}>{c.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>{segmentLabel(c.segment as SegmentId)} · {fmtDate(c.created_at)}</div>
              </span>
              <span style={{ fontWeight: 700 }}>{c.sent_count}/{c.audience_count}</span>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function AutomationCard({
  orgId, kind, title, hint, auto, defaultBody,
}: {
  orgId: string; kind: Automation["kind"]; title: string; hint: string; auto: Automation; defaultBody: string;
}) {
  const thisYear = new Date().getFullYear();
  const festivalDate = auto.config?.date ? `${thisYear}-${auto.config.date}` : "";
  return (
    <details className="card" style={{ margin: "0 0 8px" }} open={auto.is_enabled}>
      <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontWeight: 700 }}>{title}</span>
        <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: auto.is_enabled ? "#dcfce7" : "#e5e7eb", color: auto.is_enabled ? "#166534" : "#374151" }}>
          {auto.is_enabled ? "On" : "Off"}
        </span>
      </summary>
      <form action={saveAutomation} style={{ display: "grid", gap: 10, marginTop: 12 }}>
        <input type="hidden" name="organizationId" value={orgId} />
        <input type="hidden" name="kind" value={kind} />
        <span className="muted" style={{ fontSize: 12 }}>{hint}</span>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
          <input type="checkbox" name="isEnabled" value="true" defaultChecked={auto.is_enabled} />
          Enabled
        </label>
        {kind === "winback" && (
          <Field label="Lapsed after (days)">
            <input name="days" type="number" min={1} step="1" defaultValue={auto.config?.days ?? 60} style={inputStyle} />
          </Field>
        )}
        {kind === "festival" && (
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="Festival date" style={{ flex: 1 }}>
              <input name="date" type="date" defaultValue={festivalDate} style={inputStyle} />
            </Field>
            <Field label="Label" style={{ flex: 1 }}>
              <input name="label" defaultValue={auto.config?.label ?? ""} placeholder="Diwali" style={inputStyle} />
            </Field>
          </div>
        )}
        <Field label="Message">
          <textarea name="body" rows={3} defaultValue={auto.body || defaultBody} style={{ ...inputStyle, resize: "vertical" }} />
        </Field>
        <button className="btn" type="submit">Save</button>
      </form>
    </details>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
    </label>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
