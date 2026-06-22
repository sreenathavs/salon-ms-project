import type { ReactNode } from "react";

export type PillTone = "brand" | "good" | "warn" | "bad";

export interface PillProps {
  /** Colour intent. `brand` is the default gradient-tint; the rest are status tones. */
  tone?: PillTone;
  /** Pill content — a short label, count, or tag. Often led by an emoji. */
  children?: ReactNode;
}

const TONE_CLASS: Record<PillTone, string> = {
  brand: "pill",
  good: "pill pill-good",
  warn: "pill pill-warn",
  bad: "pill pill-bad",
};

/**
 * A small rounded badge for statuses, counts, and tags. The default `brand`
 * tone uses the gradient tint; `good` / `warn` / `bad` carry semantic colour.
 */
export function Pill({ tone = "brand", children }: PillProps) {
  return <span className={TONE_CLASS[tone]}>{children}</span>;
}
