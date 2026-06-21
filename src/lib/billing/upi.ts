// UPI intent helpers — no payment gateway needed. A `upi://pay?...` deep link
// opens any UPI app (PhonePe/GPay/Paytm) on Android with the amount pre-filled;
// the customer pays the salon's VPA directly. (Reconciliation is manual until a
// gateway is wired — see PRD "Payments". This is the dependency-free MVP path.)

export type UpiIntent = {
  vpa: string; // payee VPA, e.g. glowandco@upi
  payeeName: string;
  amountPaise: number;
  note?: string;
};

/** Build a `upi://pay` deep link. Amount is rendered in rupees with 2 decimals. */
export function upiIntentUrl({ vpa, payeeName, amountPaise, note }: UpiIntent): string {
  const params = new URLSearchParams({
    pa: vpa,
    pn: payeeName,
    am: (amountPaise / 100).toFixed(2),
    cu: "INR",
  });
  if (note) params.set("tn", note);
  return `upi://pay?${params.toString()}`;
}

/** Basic VPA sanity check (name@handle). Not exhaustive — UX guard only. */
export function isValidVpa(vpa: string): boolean {
  return /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(vpa.trim());
}
