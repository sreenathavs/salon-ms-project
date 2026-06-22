import type { ReactNode } from "react";

export type CardVariant = "default" | "feature";

export interface CardProps {
  /** `feature` draws the violet→fuchsia gradient border for hero/highlight cards. */
  variant?: CardVariant;
  /** Adds a hover-raise affordance — use for tappable/linked cards. */
  interactive?: boolean;
  /** Card content. */
  children?: ReactNode;
  /** Extra class names appended after the design-system classes. */
  className?: string;
}

/**
 * The surface primitive: a soft, bordered container with a subtle shadow.
 * `feature` swaps the border for the brand gradient; `interactive` makes it
 * lift on hover for tappable cards.
 */
export function Card({ variant = "default", interactive = false, children, className }: CardProps) {
  const classes = [
    "card",
    variant === "feature" ? "card-feature" : "",
    interactive ? "card-tap" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return <div className={classes}>{children}</div>;
}
