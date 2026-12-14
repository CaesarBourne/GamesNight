/**
 * Guess My Pick logo: a mystery silhouette with a glowing question mark,
 * peeking out from behind a pink-violet card. Plain SVG (server or client).
 */
export function PickLogo({ className = "inline-block size-[1em] align-[-0.15em]", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <defs>
        <linearGradient id="pick-card" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f472b6" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="pick-mark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fef08a" />
          <stop offset="1" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      {/* tilted card behind */}
      <rect x="10" y="6" width="40" height="52" rx="8" fill="#a78bfa" opacity="0.45" transform="rotate(-10 30 32)" />
      {/* main card */}
      <rect x="14" y="6" width="40" height="52" rx="8" fill="url(#pick-card)" stroke="#fdf2f8" strokeWidth="1.5" />
      {/* silhouette */}
      <circle cx="34" cy="27" r="9" fill="#1e1030" />
      <path d="M19 55 C20 42 27 38 34 38 C41 38 48 42 49 55 Z" fill="#1e1030" />
      {/* question mark on the head */}
      <path
        d="M30.5 24.5 C30.5 21.5 32.2 20 34.2 20 C36.4 20 38 21.4 38 23.4 C38 25.8 34.6 26.2 34.6 29"
        fill="none"
        stroke="url(#pick-mark)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="34.6" cy="32.6" r="1.6" fill="#fde047" />
    </svg>
  );
}
