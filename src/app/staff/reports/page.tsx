import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getStaffContext } from "@/lib/staff/context";
import { formatINR, financialYear } from "@/lib/billing/gst";
import { istDateTime } from "@/lib/booking/slots";
import { summariseRatings, stars } from "@/lib/reviews/engine";
import { isRedeemable } from "@/lib/giftcards/engine";

function istYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata",
  }).format(d);
}
function monthLabel(d: Date): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
}

type Invoice = {
  total_paise: number; subtotal_paise: number; discount_paise: number;
  tip_paise: number; gift_card_paise: number;
  cgst_paise: number; sgst_paise: number; igst_paise: number;
  status: string; created_at: string;
};

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: { branch?: string; period?: string };
}) {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff/reports");
  if (!ctx.isAdmin) redirect("/staff");
  if (ctx.branches.length === 0) {
    return (
      <main className="container">
        <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
        <h1 style={{ fontSize: 22, marginTop: 12 }}>Reports</h1>
        <div className="card">No branch to report on yet.</div>
      </main>
    );
  }

  const selectedId = searchParams.branch && ctx.branches.some((b) => b.id === searchParams.branch)
    ? searchParams.branch
    : ctx.branches[0].id;
  const period = searchParams.period === "fy" ? "fy" : "month";

  const now = new Date();
  const todayYmd = istYmd(now);
  const [yy, mm] = todayYmd.split("-").map(Number);
  const fyStartYear = mm >= 4 ? yy : yy - 1;
  const windowYmd = period === "fy" ? `${fyStartYear}-04-01` : todayYmd.slice(0, 7) + "-01";
  const todayStart = istDateTime(todayYmd, 0).toISOString();
  const windowStart = istDateTime(windowYmd, 0).toISOString();
  const windowLabel = period === "fy" ? `FY ${financialYear(now)}` : monthLabel(now);

  const supabase = createClient();
  const [{ data: invData }, { data: itemData }, { data: apptData }, { data: reviewData }, { data: cardData }, { data: couponData }] =
    await Promise.all([
      supabase
        .from("invoices")
        .select("total_paise, subtotal_paise, discount_paise, tip_paise, gift_card_paise, cgst_paise, sgst_paise, igst_paise, status, created_at")
        .eq("branch_id", selectedId)
        .gte("created_at", windowStart),
      supabase
        .from("invoice_items")
        .select("description, product_id, line_total_paise, qty, invoices!inner(branch_id, status, created_at)")
        .eq("invoices.branch_id", selectedId)
        .gte("invoices.created_at", windowStart),
      supabase
        .from("appointments")
        .select("status, starts_at")
        .eq("branch_id", selectedId)
        .gte("starts_at", windowStart),
      supabase
        .from("reviews")
        .select("rating")
        .eq("branch_id", selectedId)
        .gte("created_at", windowStart),
      supabase
        .from("gift_cards")
        .select("initial_paise, balance_paise, status, expires_at, created_at")
        .eq("branch_id", selectedId),
      supabase
        .from("coupon_redemptions")
        .select("amount_paise, invoices!inner(branch_id, created_at)")
        .eq("invoices.branch_id", selectedId)
        .gte("invoices.created_at", windowStart),
    ]);

  const invoices = ((invData ?? []) as Invoice[]).filter((i) => i.status === "paid");
  const todayInv = invoices.filter((i) => i.created_at >= todayStart);

  const sum = <T,>(rows: T[], pick: (i: T) => number) => rows.reduce((s, i) => s + pick(i), 0);
  const gst = (i: Invoice) => i.cgst_paise + i.sgst_paise + i.igst_paise;

  const revenue = sum(invoices, (i) => i.total_paise);
  const gstCollected = sum(invoices, gst);
  const bills = invoices.length;
  const avgTicket = bills > 0 ? Math.round(revenue / bills) : 0;
  const discounts = sum(invoices, (i) => i.discount_paise);
  const tips = sum(invoices, (i) => i.tip_paise);
  const giftRedeemed = sum(invoices, (i) => i.gift_card_paise);
  const todayRevenue = sum(todayInv, (i) => i.total_paise);

  // Service vs retail split (gross, incl. GST) from line items.
  const items = ((itemData ?? []) as unknown as {
    description: string; product_id: string | null; line_total_paise: number; qty: number;
    invoices: { branch_id: string; status: string; created_at: string } | null;
  }[]).filter((it) => it.invoices?.status === "paid");
  const retailRevenue = sum(items.filter((it) => it.product_id), (it) => it.line_total_paise);
  const serviceRevenue = sum(items.filter((it) => !it.product_id), (it) => it.line_total_paise);

  // Top services (services only).
  const byService = new Map<string, { qty: number; gross: number }>();
  for (const it of items.filter((x) => !x.product_id)) {
    const cur = byService.get(it.description) ?? { qty: 0, gross: 0 };
    cur.qty += it.qty;
    cur.gross += it.line_total_paise;
    byService.set(it.description, cur);
  }
  const topServices = [...byService.entries()].sort((a, b) => b[1].gross - a[1].gross).slice(0, 5);

  const appts = (apptData ?? []) as { status: string }[];
  const apptCount = (s: string) => appts.filter((a) => a.status === s).length;
  const rating = summariseRatings((reviewData ?? []) as { rating: number }[]);

  // Gift cards (by issuing branch).
  const cards = (cardData ?? []) as { initial_paise: number; balance_paise: number; status: "active" | "void" | "expired"; expires_at: string | null; created_at: string }[];
  const giftSold = sum(cards.filter((c) => c.created_at >= windowStart), (c) => c.initial_paise);
  const giftOutstanding = sum(cards.filter((c) => isRedeemable(c)), (c) => c.balance_paise);

  const coupons = (couponData ?? []) as { amount_paise: number }[];
  const couponCount = coupons.length;
  const couponValue = sum(coupons, (c) => c.amount_paise);

  const exportHref = (type: string) => `/api/reports/export?branch=${selectedId}&period=${period}&type=${type}`;

  return (
    <main className="container">
      <Link href="/staff" className="muted" style={{ textDecoration: "none" }}>← Front desk</Link>
      <h1 style={{ fontSize: 22, marginTop: 12, marginBottom: 2 }}>Reports</h1>
      <p className="muted" style={{ marginTop: 0 }}>{windowLabel} · FY {financialYear(now)}</p>

      {ctx.branches.length > 1 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          {ctx.branches.map((br) => (
            <Link
              key={br.id}
              href={`/staff/reports?branch=${br.id}&period=${period}`}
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

      {/* Period toggle */}
      <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
        <PeriodTab href={`/staff/reports?branch=${selectedId}&period=month`} active={period === "month"} label="This month" />
        <PeriodTab href={`/staff/reports?branch=${selectedId}&period=fy`} active={period === "fy"} label="This FY" />
      </div>

      {/* Today */}
      <h2 style={sectionStyle}>Today</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Revenue" value={formatINR(todayRevenue)} />
        <Metric label="Bills" value={String(todayInv.length)} />
      </div>

      {/* Window */}
      <h2 style={sectionStyle}>{period === "fy" ? "This financial year" : "This month"}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <Metric label="Revenue (incl. GST)" value={formatINR(revenue)} />
        <Metric label="GST collected" value={formatINR(gstCollected)} />
        <Metric label="Bills" value={String(bills)} />
        <Metric label="Avg ticket" value={formatINR(avgTicket)} />
      </div>

      {/* Money breakdown */}
      <h2 style={sectionStyle}>Where the money came from</h2>
      <div className="card" style={{ display: "grid", gap: 6 }}>
        <Line label="Service revenue" value={formatINR(serviceRevenue)} />
        <Line label="Retail revenue" value={formatINR(retailRevenue)} />
        <Line label="Discounts given" value={"− " + formatINR(discounts)} muted />
        <Line label="Tips collected" value={formatINR(tips)} muted />
        <Line label="Gift cards redeemed" value={formatINR(giftRedeemed)} muted />
      </div>
      <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>
        Taxable value (net of GST): {formatINR(sum(invoices, (i) => i.subtotal_paise))}.
        File CGST/SGST/IGST as per your GSTR — these are a working summary, not a filing.
      </p>

      {/* GST exports */}
      <h2 style={sectionStyle}>GST &amp; accounting export</h2>
      <div className="card" style={{ display: "grid", gap: 8, fontSize: 14 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          Download for {windowLabel} (CSV, opens in Excel / imports into Tally &amp; Zoho Books):
        </span>
        <ExportLink href={exportHref("register")} label="Sales / invoice register" />
        <ExportLink href={exportHref("gstr1")} label="GSTR-1 summary (by GST rate)" />
        <ExportLink href={exportHref("hsn")} label="HSN/SAC summary (GSTR-1 table 12)" />
      </div>

      <h2 style={sectionStyle}>Accounting software</h2>
      <div className="card" style={{ display: "grid", gap: 8, fontSize: 14 }}>
        <span className="muted" style={{ fontSize: 13 }}>
          Direct imports for {windowLabel} — each paid bill becomes a sales voucher / invoice:
        </span>
        <ExportLink href={exportHref("tally")} label="Tally Prime — sales vouchers" format="XML" />
        <ExportLink href={exportHref("zoho")} label="Zoho Books — invoices" format="CSV" />
        <span className="muted" style={{ fontSize: 12 }}>
          Tally: Gateway → Import → Vouchers. Zoho: Sales → Invoices → Import. Ledger/tax names map to
          your chart of accounts on first import.
        </span>
      </div>

      {/* Gift cards & coupons */}
      <h2 style={sectionStyle}>Gift cards &amp; coupons</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <Metric label="Cards sold" value={formatINR(giftSold)} />
        <Metric label="Card liability" value={formatINR(giftOutstanding)} />
        <Metric label="Coupons used" value={`${couponCount} · ${formatINR(couponValue)}`} />
      </div>

      {/* Top services */}
      <h2 style={sectionStyle}>Top services</h2>
      {topServices.length === 0 ? (
        <div className="card"><span className="muted">No billed services in this period yet.</span></div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          {topServices.map(([name, s], i) => (
            <div key={name} style={{ display: "flex", justifyContent: "space-between", padding: "12px 14px", borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
              <span>{name} <span className="muted" style={{ fontSize: 12 }}>×{s.qty}</span></span>
              <span style={{ fontWeight: 700 }}>{formatINR(s.gross)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Appointments + rating */}
      <h2 style={sectionStyle}>Appointments</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        <Metric label="Completed" value={String(apptCount("completed"))} />
        <Metric label="No-shows" value={String(apptCount("no_show"))} />
        <Metric label="Cancelled" value={String(apptCount("cancelled"))} />
      </div>

      <h2 style={sectionStyle}>Customer rating</h2>
      <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
        {rating.count > 0 ? (
          <>
            <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{rating.averageLabel}</div>
            <div>
              <div style={{ color: "#f59e0b", fontSize: 16 }}>{stars(rating.average)}</div>
              <div className="muted" style={{ fontSize: 12 }}>{rating.count} review{rating.count > 1 ? "s" : ""} this period</div>
            </div>
          </>
        ) : (
          <span className="muted">No reviews in this period yet.</span>
        )}
      </div>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="card" style={{ margin: 0, padding: "14px 12px" }}>
      <div style={{ fontWeight: 800, fontSize: 20 }}>{value}</div>
      <div className="muted" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}

function Line({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between" }}>
      <span className={muted ? "muted" : undefined}>{label}</span>
      <span className={muted ? "muted" : undefined} style={{ fontWeight: muted ? 400 : 700 }}>{value}</span>
    </div>
  );
}

function PeriodTab({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      className="card"
      style={{
        margin: 0, padding: "6px 14px", textDecoration: "none", color: "var(--fg)", fontSize: 14,
        fontWeight: active ? 700 : 400,
        border: active ? "1px solid var(--accent)" : "1px solid var(--border)",
      }}
    >
      {label}
    </Link>
  );
}

function ExportLink({ href, label, format = "CSV" }: { href: string; label: string; format?: string }) {
  return (
    <a
      href={href}
      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", textDecoration: "none", color: "var(--fg)", fontWeight: 600 }}
    >
      <span>{label}</span>
      <span className="muted" style={{ fontSize: 13 }}>⬇ {format}</span>
    </a>
  );
}

const sectionStyle: React.CSSProperties = { fontSize: 16, marginTop: 24, marginBottom: 8 };
