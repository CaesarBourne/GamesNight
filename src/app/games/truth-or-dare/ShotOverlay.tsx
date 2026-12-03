"use client";

/**
 * Passing a card costs a shot: a lens "magnifies" up from the Pass button and
 * plays a little scene of someone knocking back a shot. "Shot taken" appears
 * once the scene finishes.
 */
export function ShotOverlay({
  player,
  onTaken,
  onCancel,
  timeUp = false,
}: {
  player: string;
  onTaken: () => void;
  /** Omitted when the hourglass ran out — no going back then. */
  onCancel?: () => void;
  timeUp?: boolean;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${player} takes a shot`}
      className="shot-backdrop fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black/70 px-6 backdrop-blur-md"
    >
      <div className="shot-lens relative grid overflow-hidden aspect-square w-full max-w-[22rem] place-items-center rounded-full border-4 border-amber-300/70 bg-[radial-gradient(circle_at_50%_35%,#3b2a12_0%,#1a1208_70%)] shadow-[0_0_0_10px_rgba(252,211,77,0.12),0_0_80px_rgba(251,191,36,0.45)]">
        {/* falling ice cubes */}
        {[12, 30, 64, 82].map((left, i) => (
          <span
            key={left}
            className="shot-ice absolute top-0 text-2xl"
            style={{ left: `${left}%`, animationDelay: `${0.5 + i * 0.18}s` }}
          >
            🧊
          </span>
        ))}

        <svg viewBox="0 0 200 220" className="relative h-[82%] w-[82%] overflow-visible">
          {/* shoulders */}
          <ellipse cx="100" cy="222" rx="72" ry="44" fill="#7c3aed" />
          <ellipse cx="100" cy="222" rx="72" ry="44" fill="url(#shine)" />

          {/* head */}
          <g className="shot-head">
            <circle cx="100" cy="100" r="50" fill="#ffcc4d" />
            <ellipse className="shot-cheek" cx="72" cy="114" rx="9" ry="6" fill="#ff6b81" />
            <ellipse className="shot-cheek" cx="128" cy="114" rx="9" ry="6" fill="#ff6b81" />
            <ellipse className="shot-eye" cx="83" cy="92" rx="5.5" ry="7.5" fill="#3b2a12" />
            <ellipse className="shot-eye" cx="117" cy="92" rx="5.5" ry="7.5" fill="#3b2a12" />
            <path d="M75 78 q8 -7 16 0 M109 78 q8 -7 16 0" stroke="#3b2a12" strokeWidth="3" fill="none" strokeLinecap="round" />
            <ellipse className="shot-mouth" cx="104" cy="124" rx="9" ry="7" fill="#7a1f2b" />
          </g>

          {/* gulp bubbles */}
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              className="shot-bubble"
              cx={96 + i * 6}
              cy="160"
              r={3 + (i % 2)}
              fill="#fde68a"
              style={{ animationDelay: `${1.95 + i * 0.18}s` }}
            />
          ))}

          {/* hand + shot glass (drawn around the origin, moved by CSS) */}
          <g className="shot-glass">
            <path d="M-13 -20 L13 -20 L10 18 L-10 18 Z" fill="rgba(255,255,255,0.18)" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
            <path className="shot-liquid" d="M-11.5 -9 L11.5 -9 L9.6 15 L-9.6 15 Z" fill="#f59e0b" />
            <rect x="-11" y="15" width="22" height="5" rx="1.5" fill="#fff" opacity="0.85" />
            <circle cx="11" cy="10" r="10" fill="#ffcc4d" stroke="#e0a800" strokeWidth="1.5" />
          </g>

          <defs>
            <radialGradient id="shine" cx="0.35" cy="0.2" r="0.8">
              <stop offset="0" stopColor="#fff" stopOpacity="0.25" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>

        <span className="shot-glug absolute left-4 top-[30%] -rotate-12 text-2xl font-black text-amber-300 drop-shadow">
          GLUG!
        </span>
        <span className="shot-ahh absolute right-3 top-[18%] rotate-12 text-2xl font-black text-rose-300 drop-shadow">
          AHHH 🔥
        </span>
      </div>

      <p className="shot-caption text-center text-xl font-extrabold">
        {timeUp ? `⏳ Time's up, ${player}!` : `${player} passes…`} <span className="whitespace-nowrap text-amber-300">take a shot! 🥃</span>
      </p>

      <div className="shot-actions flex w-full max-w-[22rem] flex-col gap-2">
        <button
          onClick={onTaken}
          className="rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 py-4 text-lg font-black text-black shadow-lg shadow-orange-900/40 active:scale-95"
        >
          Shot taken ✅
        </button>
        {onCancel && (
          <button onClick={onCancel} className="py-2 text-sm text-white/50 hover:text-white/80">
            Back to the card
          </button>
        )}
      </div>
    </div>
  );
}
