export interface StarRatingProps {
  /** Radio-group name (set this when several ratings share a page). */
  name?: string;
  /** Number of stars. Defaults to 5. */
  max?: number;
  /** Pre-selected rating (1…max) for display. */
  value?: number;
}

/**
 * A pure-CSS star rating: a reversed row of radio inputs so hovering or
 * checking a star fills it and everything to its left. No client JS — works
 * inside a plain `<form>`. Amber fill on the design-system track colour.
 */
export function StarRating({ name = "rating", max = 5, value }: StarRatingProps) {
  // Render high→low so the CSS sibling selector can fill leftward.
  const stars = Array.from({ length: max }, (_, i) => max - i);
  return (
    <div className="star-rating" role="radiogroup" aria-label="Rating">
      {stars.map((n) => (
        <span key={n} style={{ display: "contents" }}>
          <input
            type="radio"
            id={`${name}-${n}`}
            name={name}
            value={n}
            defaultChecked={value === n}
          />
          <label htmlFor={`${name}-${n}`} aria-label={`${n} star${n === 1 ? "" : "s"}`} />
        </span>
      ))}
    </div>
  );
}
