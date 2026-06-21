import Link from "next/link";

export default function Home() {
  return (
    <main className="container">
      <h1 style={{ fontSize: 30, lineHeight: 1.15, marginBottom: 8 }}>
        Book your look
        <br />
        in under 60 seconds. ✨
      </h1>
      <p className="muted" style={{ marginTop: 0 }}>
        Real-time slots · UPI · WhatsApp reminders · GST bills
      </p>

      <Link href="/book" className="btn" style={{ marginTop: 24 }}>
        Book now
      </Link>

      <div className="card" style={{ marginTop: 28 }}>
        <strong>Why SalonMS?</strong>
        <ul className="muted" style={{ paddingLeft: 18, marginBottom: 0 }}>
          <li>Pay with any UPI app or card</li>
          <li>Get reminders on WhatsApp</li>
          <li>Earn points &amp; rewards every visit</li>
        </ul>
      </div>
    </main>
  );
}
