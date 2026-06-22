import type { ReactNode } from "react";

export interface EyebrowProps {
  /** Eyebrow text — a short uppercase kicker above a heading. */
  children?: ReactNode;
}

/**
 * A small uppercase, letter-spaced kicker that sits above a page title to set
 * context (e.g. "Front desk", "Walk in fresh"). Rendered in the brand accent.
 */
export function Eyebrow({ children }: EyebrowProps) {
  return <span className="eyebrow">{children}</span>;
}
