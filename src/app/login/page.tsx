"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// India-first: default to +91 and accept a 10-digit mobile number.
function toE164(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+91${digits}` : null;
}

type Step = "phone" | "otp" | "email";

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/book";

  const [step, setStep] = useState<Step>("phone");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [phone, setPhone] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const supabase = createClient();

  async function sendOtp() {
    setError(null);
    const e164 = toE164(mobile);
    if (!e164) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }
    setBusy(true);
    // NOTE: Supabase's default SMS provider is NOT DLT-compliant for India.
    // Swap in a DLT-registered provider via a custom SMS hook before launch.
    const { error } = await supabase.auth.signInWithOtp({ phone: e164 });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setPhone(e164);
    setStep("otp");
  }

  async function verifyOtp() {
    setError(null);
    if (!phone) return;
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({
      phone,
      token: otp.trim(),
      type: "sms",
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  // Staff sign-in with email + password — no SMS provider required.
  async function signInWithEmail() {
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push(next);
    router.refresh();
  }

  return (
    <main className="container">
      <span className="eyebrow">
        {step === "email" ? "Front desk" : "Welcome back"}
      </span>
      <h1 style={{ marginTop: 8 }}>
        {step === "email"
          ? "Staff sign-in"
          : step === "phone"
            ? "Enter your mobile"
            : "Enter the OTP"}
      </h1>

      {step === "email" ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Sign in with your work email and password.
          </p>
          <div className="card">
            <input
              type="email"
              autoComplete="username"
              autoFocus
              placeholder="you@salon.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={inputStyle}
            />
          </div>
          <div className="card" style={{ marginTop: 8 }}>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") signInWithEmail();
              }}
              style={inputStyle}
            />
          </div>
          <button className="btn" onClick={signInWithEmail} disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
          <p style={{ marginTop: 14 }}>
            <a
              onClick={() => {
                setError(null);
                setStep("phone");
              }}
              style={{ color: "var(--accent)", cursor: "pointer" }}
            >
              ← Use mobile OTP instead
            </a>
          </p>
        </>
      ) : step === "phone" ? (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            We&apos;ll send a one-time code over SMS.
          </p>
          <div className="card" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontWeight: 600 }}>+91</span>
            <input
              inputMode="numeric"
              autoFocus
              placeholder="98765 43210"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              style={inputStyle}
            />
          </div>
          <button className="btn" onClick={sendOtp} disabled={busy}>
            {busy ? "Sending…" : "Send OTP"}
          </button>
          <p style={{ marginTop: 14 }}>
            <a
              onClick={() => {
                setError(null);
                setStep("email");
              }}
              style={{ color: "var(--accent)", cursor: "pointer" }}
            >
              Staff? Sign in with email →
            </a>
          </p>
        </>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            Sent to {phone}.{" "}
            <a onClick={() => setStep("phone")} style={{ color: "var(--accent)", cursor: "pointer" }}>
              Change
            </a>
          </p>
          <div className="card">
            <input
              inputMode="numeric"
              autoFocus
              placeholder="6-digit code"
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              style={inputStyle}
            />
          </div>
          <button className="btn" onClick={verifyOtp} disabled={busy}>
            {busy ? "Verifying…" : "Verify & continue"}
          </button>
        </>
      )}

      {error && (
        <p style={{ color: "#dc2626", marginTop: 14 }} role="alert">
          {error}
        </p>
      )}
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  flex: 1,
  width: "100%",
  border: "none",
  background: "transparent",
  color: "var(--fg)",
  fontSize: 18,
  outline: "none",
};
