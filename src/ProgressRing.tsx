const RADIUS = 27;
const LENGTH = 2 * Math.PI * RADIUS;

/** Decorative: the same count is given as text to screen readers next to it. */
export function ProgressRing({ left, total }: { left: number; total: number }) {
  return (
    <div className="ring" aria-hidden="true">
      <svg viewBox="0 0 62 62">
        <circle cx="31" cy="31" r={RADIUS} />
        {left < total && (
          <circle
            className="filled"
            cx="31"
            cy="31"
            r={RADIUS}
            strokeDasharray={LENGTH}
            strokeDashoffset={(LENGTH * left) / total}
          />
        )}
      </svg>
      <span>{left}</span>
    </div>
  );
}
