import type { ReactNode } from "react";

export interface GradientTextProps {
  /** The text to paint with the brand gradient. */
  children?: ReactNode;
  /** Render italic — the signature treatment for a highlighted word in a serif headline. */
  italic?: boolean;
}

/**
 * Paints its text with the violet→fuchsia brand gradient. Use it to highlight
 * a single word or phrase inside a headline — often italic, against the Fraunces
 * display serif.
 */
export function GradientText({ children, italic = false }: GradientTextProps) {
  return (
    <span className="gradient-text" style={italic ? { fontStyle: "italic" } : undefined}>
      {children}
    </span>
  );
}
