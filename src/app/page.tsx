import Link from "next/link";

export default function Home() {
  return (
    <main className="container">
      <span className="eyebrow">Walk in fresh ✦ Walk out flawless</span>

      <h1 style={{ marginTop: 10 }}>
        Book your look in under{" "}
        <span className="gradient-text" style={{ fontStyle: "italic" }}>
          60 seconds.
        </span>
      </h1>

      <p className="muted" style={{ fontSize: 17, marginTop: 4 }}>
        Real-time slots, paid by any UPI app, reminders on WhatsApp, and a proper
        GST bill in your inbox. No calls, no waiting.
      </p>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "16px 0 24px" }}>
        <span className="pill">⚡ Instant slots</span>
        <span className="pill">💸 UPI &amp; cards</span>
        <span className="pill">🎁 Points every visit</span>
      </div>

      <Link href="/book" className="btn">
        Book an appointment →
      </Link>

      <div style={{ display: "flex", gap: 12, marginTop: 14 }}>
        <Link href="/stylists" className="btn btn-secondary">
          Meet the artists
        </Link>
        <Link href="/rewards" className="btn btn-secondary">
          My rewards
        </Link>
      </div>

      <div className="card card-feature" style={{ marginTop: 28 }}>
        <h3 style={{ marginBottom: 12 }}>Why book here</h3>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
          <li style={{ display: "flex", gap: 12 }}>
            <span aria-hidden="true" style={{ fontSize: 20 }}>📲</span>
            <span>
              <strong>Pay your way.</strong>{" "}
              <span className="muted">Any UPI app, card, or pay at the chair.</span>
            </span>
          </li>
          <li style={{ display: "flex", gap: 12 }}>
            <span aria-hidden="true" style={{ fontSize: 20 }}>💬</span>
            <span>
              <strong>Never miss a slot.</strong>{" "}
              <span className="muted">Confirmations &amp; reminders on WhatsApp.</span>
            </span>
          </li>
          <li style={{ display: "flex", gap: 12 }}>
            <span aria-hidden="true" style={{ fontSize: 20 }}>✨</span>
            <span>
              <strong>Get rewarded.</strong>{" "}
              <span className="muted">Earn points &amp; perks on every visit.</span>
            </span>
          </li>
        </ul>
      </div>

      <p style={{ textAlign: "center", marginTop: 26 }}>
        <Link href="/staff" className="muted" style={{ fontSize: 13.5, fontWeight: 600 }}>
          Salon staff? Open the front desk →
        </Link>
      </p>
    </main>
  );
}
