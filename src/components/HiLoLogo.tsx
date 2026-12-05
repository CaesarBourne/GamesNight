/**
 * Higher or Lower logo: a cyan lightning-bolt arrow pointing up beside an
 * orange one pointing down. Plain SVG, so it works in server and client
 * components and scales with the font size (1em) unless sized via className.
 */
export function HiLoLogo({ className = "inline-block size-[1em] align-[-0.15em]", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id="hilo-up" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a5f3fc" />
          <stop offset="0.5" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#0891b2" />
        </linearGradient>
        <linearGradient id="hilo-down" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ea580c" />
          <stop offset="0.5" stopColor="#fb923c" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      {/* up bolt */}
      <polygon
        points="17,3 30,20 21,20 25,36 18,36 20,61 8,30 14,30 11,20 4,20"
        fill="url(#hilo-up)"
        stroke="#ecfeff"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* down bolt (the up bolt flipped and shifted right) */}
      <polygon
        points="47,61 60,44 51,44 55,28 48,28 50,3 38,34 44,34 41,44 34,44"
        fill="url(#hilo-down)"
        stroke="#fff7ed"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
