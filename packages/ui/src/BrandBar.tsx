export interface BrandBarProps {
  /** Leading part of the wordmark (rendered plain). Defaults to "Salon". */
  name?: string;
  /** Trailing part of the wordmark (painted with the brand gradient). Defaults to "MS". */
  accent?: string;
  /** Where the wordmark links. */
  homeHref?: string;
  /** Label for the trailing call-to-action chip. Pass empty to hide it. */
  ctaLabel?: string;
  /** Where the call-to-action chip links. */
  ctaHref?: string;
}

/**
 * The sticky top brand bar: a tilted gradient mark, a Fraunces wordmark whose
 * tail is gradient-painted, and an optional pill call-to-action on the right.
 * Gives every screen a consistent identity.
 */
export function BrandBar({
  name = "Salon",
  accent = "MS",
  homeHref = "/",
  ctaLabel = "Book",
  ctaHref = "/book",
}: BrandBarProps) {
  return (
    <header className="app-bar">
      <div className="app-bar__inner">
        <a className="brand" href={homeHref} aria-label={`${name}${accent} home`}>
          <span className="brand__dot" aria-hidden="true" />
          <span className="brand__name">
            {name}
            <span className="brand__accent">{accent}</span>
          </span>
        </a>
        {ctaLabel ? (
          <a className="brand__cta" href={ctaHref}>
            {ctaLabel}
          </a>
        ) : null}
      </div>
    </header>
  );
}
