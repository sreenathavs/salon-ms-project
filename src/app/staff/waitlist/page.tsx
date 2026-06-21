import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateWaitlistStatus, addWalkIn } from "./actions";

const OPEN_STATUSES = ["waiting", "notified", "seated"] as const;

function waitedMinutes(createdAt: string): number {
  return Math.max(0, Math.round((Date.now() - new Date(createdAt).getTime()) / 60000));
}

type Entry = {
  id: string;
  party_name: string;
  party_phone: string | null;
  party_size: number;
  status: string;
  source: string;
  service_id: string | null;
  created_at: string;
  services: { name: string } | null;
};

export default async function StaffWaitlistPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/staff/waitlist");

  // RLS scopes this to branches the staff member belongs to.
  const { data: branches } = await supabase.from("branches").select("id, name").order("name");

  if (!branches || branches.length === 0) {
    return (
      <main className="container">
        <h1 style={{ fontSize: 22 }}>Waitlist</h1>
        <div className="card">
          <strong>No salon access.</strong>
          <p className="muted" style={{ marginBottom: 0 }}>
            This screen is for salon staff. Your account isn&apos;t linked to a branch yet — add a
            membership row for your user to manage a queue.
          </p>
        </div>
      </main>
    );
  }

  const { data: entriesRaw } = await supabase
    .from("waitlist_entries")
    .select(
      "id, party_name, party_phone, party_size, status, source, service_id, created_at, services(name)"
    )
    .in("status", OPEN_STATUSES as unknown as string[])
    .order("created_at", { ascending: true });
  const entries = (entriesRaw ?? []) as unknown as Entry[];

  return (
    <main className="container">
      <h1 style={{ fontSize: 22 }}>Live waitlist</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {entries.length} waiting · oldest first
      </p>

      {/* Add a walk-in */}
      <form action={addWalkIn} className="card" style={{ display: "grid", gap: 10 }}>
        <strong>Add a walk-in</strong>
        {branches.length > 1 ? (
          <select name="branchId" style={inputStyle} defaultValue={branches[0].id}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        ) : (
          <input type="hidden" name="branchId" value={branches[0].id} />
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <input name="name" required placeholder="Name" style={{ ...inputStyle, flex: 2 }} />
          <input
            name="partySize"
            type="number"
            min={1}
            defaultValue={1}
            aria-label="Party size"
            style={{ ...inputStyle, width: 64 }}
          />
        </div>
        <input name="phone" inputMode="numeric" placeholder="Mobile (optional)" style={inputStyle} />
        <button className="btn" type="submit">
          Add to queue
        </button>
      </form>

      {/* The queue */}
      {entries.length === 0 ? (
        <div className="card">
          <span className="muted">Queue is empty. 🎉</span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {entries.map((e, i) => (
            <div key={e.id} className="card" style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <div style={{ fontWeight: 700 }}>
                  {i + 1}. {e.party_name}
                  {e.party_size > 1 && <span className="muted"> ·{e.party_size}</span>}
                </div>
                <span className="muted" style={{ fontSize: 12 }}>{waitedMinutes(e.created_at)}m</span>
              </div>
              <div className="muted" style={{ fontSize: 13 }}>
                {e.services?.name ?? "Any service"}
                {e.source === "walk_in" ? " · walk-in" : " · online"}
                {" · "}
                <StatusBadge status={e.status} />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {e.status === "waiting" && <Action id={e.id} status="notified" label="Notify" />}
                {(e.status === "waiting" || e.status === "notified") && (
                  <Action id={e.id} status="seated" label="Seat" primary />
                )}
                {e.status === "seated" && <Action id={e.id} status="served" label="Done" primary />}
                <Action id={e.id} status="no_show" label="No-show" />
                <Action id={e.id} status="cancelled" label="Remove" />
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  const label = status.replace("_", " ");
  return <span style={{ textTransform: "capitalize", fontWeight: 600 }}>{label}</span>;
}

function Action({
  id,
  status,
  label,
  primary,
}: {
  id: string;
  status: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <form action={updateWaitlistStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <button
        type="submit"
        style={{
          padding: "8px 12px",
          borderRadius: 10,
          border: primary ? "none" : "1px solid var(--border)",
          background: primary ? "var(--accent)" : "transparent",
          color: primary ? "#fff" : "var(--fg)",
          fontWeight: 600,
          fontSize: 13,
          cursor: "pointer",
        }}
      >
        {label}
      </button>
    </form>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "12px 14px",
  borderRadius: 12,
  border: "1px solid var(--border)",
  background: "var(--bg)",
  color: "var(--fg)",
  fontSize: 16,
};
