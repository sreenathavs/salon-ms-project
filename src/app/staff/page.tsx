import Link from "next/link";
import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/staff/context";
import { claimInvites } from "@/lib/staff/invites";

function roleLabel(role: string): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default async function StaffHome() {
  let ctx = await getStaffContext();
  if (!ctx) redirect("/login?next=/staff");

  // Pick up any invites sent to this mobile number, then re-resolve.
  const added = await claimInvites(ctx.userId, ctx.phone);
  if (added > 0) ctx = (await getStaffContext()) ?? ctx;

  // No salon yet — onboard.
  if (ctx.memberships.length === 0) {
    return (
      <main className="container">
        <Link href="/" className="muted" style={{ textDecoration: "none" }}>
          ← Home
        </Link>
        <h1 style={{ fontSize: 24, marginTop: 12 }}>Staff</h1>
        <div className="card">
          <strong>You&apos;re not part of a salon yet.</strong>
          <p className="muted" style={{ marginBottom: 12 }}>
            Run your own salon on SalonMS, or ask your owner to invite{" "}
            {ctx.phone ? <strong>{ctx.phone}</strong> : "your mobile number"} from their dashboard.
          </p>
          <Link href="/staff/setup" className="btn">
            Set up your salon
          </Link>
        </div>
      </main>
    );
  }

  const topRole = ctx.memberships.some((m) => m.role === "owner")
    ? "owner"
    : ctx.memberships[0].role;

  return (
    <main className="container">
      <Link href="/" className="muted" style={{ textDecoration: "none" }}>
        ← Home
      </Link>
      <h1 style={{ fontSize: 24, marginTop: 12 }}>Front desk</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Signed in as <strong>{roleLabel(topRole)}</strong>
        {ctx.branches.length > 0 && <> · {ctx.branches.map((b) => b.name).join(", ")}</>}
      </p>

      <div style={{ display: "grid", gap: 12, marginTop: 8 }}>
        <Tile href="/staff/calendar" title="Today's calendar" desc="Appointments, walk-ins, check-out" />
        <Tile href="/staff/waitlist" title="Waitlist" desc="Live queue & walk-ins" />
        <Tile href="/staff/sale" title="Sell products" desc="Walk-in retail, GST bill" />
        <Tile href="/staff/gift-cards" title="Gift cards" desc="Sell & redeem stored-value cards" />
        <Tile href="/staff/packages" title="Packages" desc="Prepaid session bundles" />
        <Tile href="/staff/memberships" title="Memberships" desc="Paid plans with standing perks" />
        <Tile href="/staff/customers" title="Customers" desc="Visit history, spend & loyalty" />
        {ctx.isAdmin && (
          <Tile href="/staff/share" title="Share & embed" desc="Book button for Insta, Google & web" />
        )}
        <Tile href="/staff/inventory" title="Inventory" desc="Stock levels & low-stock alerts" />
        {ctx.isAdmin && (
          <Tile href="/staff/purchase-orders" title="Purchase orders" desc="Restock from suppliers & payables" />
        )}
        <Tile href="/staff/messages" title="Messages" desc="WhatsApp confirmations & reminders" />
        {ctx.isAdmin && (
          <Tile href="/staff/coupons" title="Coupons" desc="Discount codes & festival offers" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/marketing" title="Marketing" desc="Campaigns & lifecycle automations" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/reports" title="Reports" desc="Revenue, GST, top services & ratings" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/analytics" title="Retention" desc="Cohorts, repeat rate & lapsed clients" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/rebook" title="Smart re-book" desc="Who's due back — predictive nudges" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/forecast" title="Demand forecast" desc="Busy/quiet times & staffing guide" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/pricing" title="Dynamic pricing" desc="Peak & off-peak rate rules" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/chain" title="Chain overview" desc="Network totals, per-branch & add a branch" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/catalog" title="Master catalog" desc="Brand-wide services, pushed to branches" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/settlement" title="Network settlement" desc="Cross-branch gift cards & loyalty liability" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/franchise" title="Franchise royalties" desc="Royalty & brand-fee statements" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/payroll" title="Payroll" desc="Stylist commission & tips" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/api" title="API keys" desc="Open API for partners & your site" />
        )}
        {ctx.isAdmin && (
          <Tile href="/staff/settings" title="Settings" desc="Salon, services, staff, GST & UPI" />
        )}
      </div>
    </main>
  );
}

function Tile({ href, title, desc }: { href: string; title: string; desc: string }) {
  return (
    <Link
      href={href}
      className="card"
      style={{ display: "block", textDecoration: "none", color: "var(--fg)" }}
    >
      <div style={{ fontWeight: 700 }}>{title}</div>
      <div className="muted" style={{ fontSize: 13 }}>
        {desc}
      </div>
    </Link>
  );
}
