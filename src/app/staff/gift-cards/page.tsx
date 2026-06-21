import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR } from "@/lib/billing/gst";
import { effectiveStatus, isRedeemable, type GiftCardState } from "@/lib/giftcards/engine";
import { issueGiftCard, voidGiftCard } from "./actions";

type Card = GiftCardState & {
  id: string;
  code: string;
  initial_paise: number;
  recipient_name: string | null;
  recipient_phone: string | null;
  created_at: string;
};

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  active: { bg: "#dcfce7", fg: "#166534", label: "Active" },
  void: { bg: "#e5e7eb", fg: "#374151", label: "Void" },
  expired: { bg: "#fee2e2", fg: "#991b1b", label: "Expired" },
};

function fmtDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

export default async function GiftCardsPage({
  searchParams,
}: {
  searchParams: { branch?: string; error?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/gift-cards");
  if (ctx.memberships.length === 0) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Gift cards</h1>
        <div className="card">No branch yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const orgId = ctx.branches.find((b) => b.id === selectedId)!.organization_id;

  const supabase = createClient();
  const { data } = await supabase
    .from("gift_cards")
    .select("id, code, initial_paise, balance_paise, status, expires_at, recipient_name, recipient_phone, created_at")
    .eq("organization_id", orgId)
    .order("created_at", { ascending: false })
    .limit(100);
  const cards = (data ?? []) as Card[];

  const outstanding = cards.filter((c) => isRedeemable(c)).reduce((s, c) => s + c.balance_paise, 0);

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Gift cards</h1>
      <p className="muted" style={{ marginTop: 0 }}>Outstanding balance {formatINR(outstanding)}</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/gift-cards?branch=${br.id}`}
              className="card"
              style={{
                margin: 0, padding: "8px 12px", textDecoration: "none", color: "var(--fg)",
                fontWeight: br.id === selectedId ? 700 : 400,
                border: br.id === selectedId ? "1px solid var(--accent)" : "1px solid var(--border)",
              }}
            >
              {br.name}
            </Link>
          ))}
        </div>
      )}

      {searchParams.error && <p style={{ color: "#dc2626" }} role="alert">{searchParams.error}</p>}

      <details className="card">
        <summary style={{ cursor: "pointer", fontWeight: 700 }}>+ Sell a gift card</summary>
        <form action={issueGiftCard} style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <input type="hidden" name="branchId" value={selectedId} />
          <Field label="Amount (₹)">
            <input name="amount" type="number" min={1} step="1" required style={inputStyle} />
          </Field>
          <div style={{ display: "flex", gap: 10 }}>
            <Field label="Recipient name (optional)" style={{ flex: 1 }}>
              <input name="recipientName" style={inputStyle} />
            </Field>
            <Field label="Recipient mobile (optional)" style={{ flex: 1 }}>
              <input name="recipientPhone" inputMode="numeric" placeholder="98765 43210" style={inputStyle} />
            </Field>
          </div>
          <Field label="Valid for (months, optional)" hint="Blank = no expiry">
            <input name="validityMonths" type="number" min={1} step="1" defaultValue={12} style={inputStyle} />
          </Field>
          <Field label="Note (optional)" hint="e.g. paid by UPI">
            <input name="note" style={inputStyle} />
          </Field>
          <button className="btn" type="submit">Issue gift card</button>
        </form>
      </details>

      {cards.length === 0 ? (
        <div className="card"><span className="muted">No gift cards yet.</span></div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {cards.map((c) => {
            const st = effectiveStatus(c);
            const badge = STATUS_STYLE[st] ?? STATUS_STYLE.active;
            return (
              <div key={c.id} className="card" style={{ margin: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontWeight: 700, fontFamily: "monospace", letterSpacing: 0.5 }}>{c.code}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: badge.bg, color: badge.fg }}>
                    {badge.label}
                  </span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 }}>
                  <span style={{ fontWeight: 800, fontSize: 18 }}>{formatINR(c.balance_paise)}</span>
                  <span className="muted" style={{ fontSize: 12 }}>of {formatINR(c.initial_paise)}</span>
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                  {c.recipient_name || c.recipient_phone ? (
                    <>For {c.recipient_name ?? ""}{c.recipient_name && c.recipient_phone ? " · " : ""}{c.recipient_phone ?? ""} · </>
                  ) : null}
                  Issued {fmtDate(c.created_at)}
                  {c.expires_at ? ` · expires ${fmtDate(c.expires_at)}` : " · no expiry"}
                </div>
                {ctx.isAdmin && st === "active" && (
                  <form action={voidGiftCard} style={{ marginTop: 8 }}>
                    <input type="hidden" name="giftCardId" value={c.id} />
                    <button type="submit" style={ghostBtn}>Void</button>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

function Field({ label, hint, children, style }: { label: string; hint?: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <label style={{ display: "grid", gap: 4, ...style }}>
      <span style={{ fontWeight: 600, fontSize: 13 }}>{label}</span>
      {children}
      {hint && <span className="muted" style={{ fontSize: 12 }}>{hint}</span>}
    </label>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%", padding: "11px 13px", borderRadius: 12, border: "1px solid var(--border)",
  background: "var(--bg)", color: "var(--fg)", fontSize: 16,
};
const ghostBtn: React.CSSProperties = {
  padding: "8px 12px", borderRadius: 10, border: "1px solid var(--border)",
  background: "transparent", color: "var(--fg)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
