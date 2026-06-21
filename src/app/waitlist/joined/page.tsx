import Link from "next/link";

export default function WaitlistJoinedPage() {
  return (
    <main className="container" style={{ textAlign: "center" }}>
      <div style={{ fontSize: 56, marginTop: 24 }}>📝</div>
      <h1 style={{ fontSize: 26 }}>You&apos;re on the list!</h1>
      <p className="muted">
        We&apos;ll text you the moment a slot opens up. Keep an eye on your phone 💜
      </p>
      <Link href="/" className="btn" style={{ marginTop: 16 }}>
        Done
      </Link>
    </main>
  );
}
