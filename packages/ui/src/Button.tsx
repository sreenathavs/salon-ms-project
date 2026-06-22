import type { ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost";

export interface ButtonProps {
  /** Visual emphasis. `primary` is the gradient CTA, `secondary` an outlined action, `ghost` the quietest. */
  variant?: ButtonVariant;
  /** Button label / content. */
  children?: ReactNode;
  /** Render as an anchor pointing here instead of a `<button>`. */
  href?: string;
  /** Disable the button (ignored when `href` is set). */
  disabled?: boolean;
  /** Click handler. */
  onClick?: () => void;
  /** Native button type when not rendered as a link. */
  type?: "button" | "submit" | "reset";
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "btn",
  secondary: "btn btn-secondary",
  ghost: "btn btn-ghost",
};

/**
 * The primary call-to-action: a full-width gradient pill that lifts on hover.
 * `secondary` (outlined) and `ghost` (transparent) step the emphasis down.
 * Renders an `<a>` when `href` is set, otherwise a native `<button>`.
 */
export function Button({
  variant = "primary",
  children,
  href,
  disabled,
  onClick,
  type = "button",
}: ButtonProps) {
  const className = VARIANT_CLASS[variant];
  if (href) {
    return (
      <a className={className} href={href} onClick={onClick}>
        {children}
      </a>
    );
  }
  return (
    <button className={className} type={type} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
