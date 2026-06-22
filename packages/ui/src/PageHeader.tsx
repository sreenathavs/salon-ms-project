import type { ReactNode } from "react";

export interface PageHeaderProps {
  /** Small uppercase kicker above the title. */
  eyebrow?: string;
  /** The page title — rendered in the Fraunces display serif. */
  title: ReactNode;
  /** Optional supporting line under the title. */
  subtitle?: ReactNode;
}

/**
 * The standard page intro: an optional eyebrow kicker, a large Fraunces serif
 * title, and a muted subtitle. The composition every screen opens with.
 */
export function PageHeader({ eyebrow, title, subtitle }: PageHeaderProps) {
  return (
    <header className="ds-page-header">
      {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
      <h1 className="ds-page-header__title">{title}</h1>
      {subtitle ? <p className="ds-page-header__subtitle">{subtitle}</p> : null}
    </header>
  );
}
