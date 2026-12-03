"use client";

import type { CSSProperties } from "react";

export const PALETTE = [
  "from-fuchsia-500 to-rose-600",
  "from-violet-500 to-indigo-600",
  "from-amber-400 to-orange-600",
  "from-emerald-400 to-teal-600",
  "from-sky-400 to-blue-600",
  "from-pink-400 to-fuchsia-600",
];

export type Burst = {
  id: number;
  parts: { emoji: string; x: number; y: number; r: number; delay: number }[];
};

const BURST_EMOJI = ["🔥", "💋", "✨", "💖", "😈", "🫦", "💫"];

export function makeBurst(): Burst {
  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  return {
    id: Date.now(),
    parts: Array.from({ length: 16 }, () => ({
      emoji: BURST_EMOJI[Math.floor(Math.random() * BURST_EMOJI.length)],
      x: rand(-150, 150),
      y: rand(-150, 110),
      r: rand(-90, 90),
      delay: rand(0, 0.15),
    })),
  };
}

export function PlayerWheel({
  players,
  active,
  winner,
  spinning,
  burst,
}: {
  players: string[];
  active: number | null;
  winner: number | null;
  spinning: boolean;
  burst: Burst | null;
}) {
  const startAngle = players.length === 2 ? 180 : -90;
  const shown = winner ?? active;

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[19rem]">
      {/* rings */}
      <div className="absolute inset-[12%] rounded-full border border-white/10 bg-[radial-gradient(circle,rgba(168,85,247,0.18),transparent_70%)]" />
      <div
        className={`absolute inset-[4%] rounded-full border-2 border-dashed border-rose-400/25 ${
          spinning ? "animate-[spin_2.5s_linear_infinite]" : ""
        }`}
      />

      {/* player nodes */}
      {players.map((name, i) => {
        const angle = ((startAngle + (i * 360) / players.length) * Math.PI) / 180;
        const isActive = shown === i;
        const isWinner = winner === i;
        return (
          <div
            key={name}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${50 + 40 * Math.cos(angle)}%`, top: `${50 + 40 * Math.sin(angle)}%` }}
          >
            {isWinner && <span className="wheel-ring absolute inset-0 rounded-full bg-rose-400/60" />}
            <div
              className={`relative grid size-14 place-items-center rounded-full bg-gradient-to-br text-xl font-black shadow-lg transition-all duration-150 ${
                PALETTE[i % PALETTE.length]
              } ${
                isActive
                  ? "scale-125 ring-4 ring-white shadow-[0_0_30px_rgba(244,63,94,0.8)]"
                  : "opacity-45 grayscale-[40%]"
              }`}
            >
              {name.slice(0, 1).toUpperCase()}
            </div>
            <p
              className={`absolute left-1/2 top-full mt-2 max-w-24 -translate-x-1/2 truncate text-center text-xs font-semibold transition ${
                isActive ? "text-white" : "text-white/40"
              }`}
            >
              {name}
            </p>
          </div>
        );
      })}

      {/* centre */}
      <div className="absolute inset-[24%] grid place-items-center text-center">
        {winner !== null ? (
          <div className="animate-card-in">
            <p className="max-w-[9rem] truncate bg-gradient-to-r from-rose-300 via-fuchsia-300 to-amber-200 bg-clip-text text-3xl font-black text-transparent">
              {players[winner]}
            </p>
            <p className="mt-1 text-xs font-semibold uppercase tracking-[0.25em] text-white/60">
              you&apos;re up
            </p>
          </div>
        ) : (
          <p key={active ?? -1} className="tick-pop max-w-[9rem] truncate text-2xl font-black text-white/90">
            {active !== null ? players[active] : "🎲"}
          </p>
        )}
      </div>

      <BurstLayer burst={burst} />
    </div>
  );
}

/** Emoji confetti that explodes from the centre when a player is picked. */
export function BurstLayer({ burst }: { burst: Burst | null }) {
  if (!burst) return null;
  return (
    <div key={burst.id} className="pointer-events-none absolute left-1/2 top-1/2 z-10">
      {burst.parts.map((p, i) => (
        <span
          key={i}
          className="particle absolute text-2xl"
          style={
            {
              "--x": `${p.x}px`,
              "--y": `${p.y}px`,
              "--r": `${p.r}deg`,
              animationDelay: `${p.delay}s`,
            } as CSSProperties
          }
        >
          {p.emoji}
        </span>
      ))}
    </div>
  );
}
