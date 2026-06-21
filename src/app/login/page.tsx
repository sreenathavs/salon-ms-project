"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// India-first: default to +91 and accept a 10-digit mobile number.
function toE164(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(-10);
  return digits.length === 10 ? `+91${digits}` : null;
}

type Step = "phone" | "otp";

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

  return (
    <main className="container">
      <h1 style={{ fontSize: 24 }}>
        {step === "phone" ? "Enter your mobile" : "Enter the OTP"}
      </h1>

      {step === "phone" ? (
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
