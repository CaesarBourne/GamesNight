"use client";

import type { CSSProperties } from "react";
import { BurstLayer, PALETTE, type Burst } from "./PlayerWheel";

/**
 * Alternative "who's next" pickers. Each is a pure CSS 3D transition: the
 * parent bumps `id` with a new `target`, the element transitions to a final
 * transform that lands on that player, and the parent calls back after
 * PICKER_MS[style]. Extra full turns scale with `id`, so every spin moves forward.
 */
import type { PickerStyle } from "@/games/truth-or-dare/state";
export type { PickerStyle };

export const PICKERS: { id: PickerStyle; emoji: string; label: string }[] = [
  { id: "wheel", emoji: "🎡", label: "Wheel" },
  { id: "dice", emoji: "🎲", label: "3D Dice" },
  { id: "bottle", emoji: "🍾", label: "Bottle" },
  { id: "carousel", emoji: "🎠", label: "Carousel" },
];

export const PICKER_MS: Record<Exclude<PickerStyle, "wheel">, number> = {
  dice: 2400,
  bottle: 3200,
  carousel: 3400,
};

export type Pick = { target: number; id: number };

type Props = {
  players: string[];
  pick: Pick;
  winner: number | null;
  burst: Burst | null;
};

const EASE = "cubic-bezier(0.15, 0.75, 0.2, 1)";

function WinnerLabel({
  players,
  winner,
}: {
  players: string[];
  winner: number | null;
}) {
  return (
    <div className="grid h-16 place-items-center text-center short:hidden">
      {winner !== null && (
        <div className="animate-card-in">
          <p className="max-w-[16rem] truncate bg-gradient-to-r from-rose-300 via-fuchsia-300 to-amber-200 bg-clip-text text-3xl font-black text-transparent">
            {players[winner]}
          </p>
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/60">
            you&apos;re up
          </p>
        </div>
      )}
    </div>
  );
}

/* ── 3D dice ──────────────────────────────────────────── */

// Face transforms and the cube rotation that brings each face to the front.
const FACES = [
  { face: "", show: [0, 0] },
  { face: "rotateY(90deg)", show: [0, -90] },
  { face: "rotateY(180deg)", show: [0, 180] },
  { face: "rotateY(-90deg)", show: [0, 90] },
  { face: "rotateX(90deg)", show: [-90, 0] },
  { face: "rotateX(-90deg)", show: [90, 0] },
];

export function DicePicker({ players, pick, winner, burst }: Props) {
  const n = players.length;
  const landing = pick.id % 6; // vary which face lands
  const labels = FACES.map((_, j) => (pick.target - landing + j + 6 * n) % n);
  const [x, y] = FACES[landing].show;
  const turns = pick.id * 720;
  const size = 9; // rem

  return (
    <div className="relative mx-auto flex w-full max-w-[19rem] flex-col items-center gap-6 pt-6">
      <div
        className="relative"
        style={{
          perspective: "900px",
          width: `${size}rem`,
          height: `${size}rem`,
        }}
      >
        <div
          className="size-full"
          style={{
            transform: "rotateX(-16deg) rotateY(22deg)",
            transformStyle: "preserve-3d",
          }}
        >
          <div
            className="relative size-full motion-reduce:!transition-none"
            style={{
              transformStyle: "preserve-3d",
              transform: `rotateX(${turns + x}deg) rotateY(${turns + y}deg) rotateZ(${pick.id * 360}deg)`,
              transition: `transform ${PICKER_MS.dice}ms ${EASE}`,
            }}
          >
            {FACES.map((f, j) => {
              const p = labels[j];
              const lit = winner !== null && j === landing;
              return (
                <div
                  key={j}
                  className={`absolute inset-0 grid place-items-center rounded-[1.4rem] border-2 bg-gradient-to-br p-3 text-center shadow-[inset_0_0_25px_rgba(0,0,0,0.35)] ${
                    PALETTE[p % PALETTE.length]
                  } ${lit ? "border-white" : "border-white/30"}`}
                  style={{
                    transform: `${f.face} translateZ(${size / 2}rem)`,
                    backfaceVisibility: "hidden",
                  }}
                >
                  <span className="absolute left-3 top-3 size-2.5 rounded-full bg-white/70" />
                  <span className="absolute bottom-3 right-3 size-2.5 rounded-full bg-white/70" />
                  <span className="line-clamp-2 break-words text-2xl font-black leading-tight drop-shadow">
                    {players[p]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {/* floor shadow */}
        <div
          key={pick.id}
          className="dice-shadow absolute -bottom-8 left-1/2 h-4 w-32 -translate-x-1/2 rounded-[50%] bg-black/50 blur-md"
        />
        <BurstLayer burst={burst} />
      </div>
      <WinnerLabel players={players} winner={winner} />
    </div>
  );
}

/* ── Spin the bottle ──────────────────────────────────── */

export function BottlePicker({ players, pick, winner, burst }: Props) {
  const n = players.length;
  const startAngle = n === 2 ? 180 : -90;
  const angleOf = (i: number) => startAngle + (i * 360) / n;
  // Bottle neck points up (-90°) at rest.
  const rotation =
    pick.id === 0 ? 0 : pick.id * 1440 + angleOf(pick.target) + 90;

  return (
    <div className="mx-auto flex w-full max-w-[19rem] flex-col gap-2">
      <div className="relative aspect-square w-full">
        <div className="absolute inset-[10%] rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.16),transparent_70%)] ring-1 ring-white/10" />

        {players.map((name, i) => {
          const a = (angleOf(i) * Math.PI) / 180;
          const lit = winner === i;
          return (
            <div
              key={name}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{
                left: `${50 + 42 * Math.cos(a)}%`,
                top: `${50 + 42 * Math.sin(a)}%`,
              }}
            >
              {lit && (
                <span className="wheel-ring absolute inset-0 rounded-full bg-emerald-400/50" />
              )}
              <div
                className={`relative max-w-24 truncate rounded-full bg-gradient-to-br px-3 py-1.5 text-sm font-bold shadow-lg transition ${
                  PALETTE[i % PALETTE.length]
                } ${lit ? "scale-125 ring-4 ring-white" : winner !== null ? "opacity-40" : ""}`}
              >
                {name}
              </div>
            </div>
          );
        })}

        <div className="absolute inset-0 grid place-items-center">
          <svg
            viewBox="0 0 40 140"
            className="h-[52%] drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)] motion-reduce:!transition-none"
            style={{
              transform: `rotate(${rotation}deg)`,
              transition: `transform ${PICKER_MS.bottle}ms ${EASE}`,
            }}
          >
            <defs>
              <linearGradient id="glass" x1="0" x2="1">
                <stop offset="0" stopColor="#065f46" />
                <stop offset="0.35" stopColor="#10b981" />
                <stop offset="0.6" stopColor="#047857" />
                <stop offset="1" stopColor="#022c22" />
              </linearGradient>
            </defs>
            <rect x="14" y="2" width="12" height="9" rx="2" fill="#fbbf24" />
            <path
              d="M15 10 h10 v26 c0 8 13 14 13 30 v64 a8 8 0 0 1 -8 8 h-20 a8 8 0 0 1 -8 -8 v-64 c0 -16 13 -22 13 -30 z"
              fill="url(#glass)"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1.2"
            />
            <rect
              x="6"
              y="80"
              width="28"
              height="30"
              rx="3"
              fill="#fde68a"
              opacity="0.9"
            />
            <text x="20" y="99" textAnchor="middle" fontSize="11">
              💋
            </text>
            <path
              d="M9 70 v58"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <BurstLayer burst={burst} />
      </div>
      <WinnerLabel players={players} winner={winner} />
    </div>
  );
}

/* ── 3D name carousel ─────────────────────────────────── */

export function CarouselPicker({ players, pick, winner, burst }: Props) {
  const n = players.length;
  const step = 360 / n;
  const cardW = 120; // px
  const radius = Math.max(
    110,
    Math.round(cardW / 2 / Math.tan(Math.PI / n)) + 24,
  );
  const rotation = -(pick.target * step) - pick.id * 1080;

  return (
    <div className="relative mx-auto flex w-full max-w-[19rem] flex-col items-center gap-4 pt-4">
      <div className="relative h-56 w-full" style={{ perspective: "1000px" }}>
        <div
          className="absolute left-1/2 top-1/2 motion-reduce:!transition-none"
          style={{
            transformStyle: "preserve-3d",
            transform: `translateZ(-${radius}px) rotateY(${rotation}deg)`,
            transition: `transform ${PICKER_MS.carousel}ms ${EASE}`,
          }}
        >
          {players.map((name, i) => {
            const lit = winner === i;
            return (
              <div
                key={name}
                className={`absolute flex h-44 flex-col items-center justify-center gap-3 rounded-3xl border-2 bg-gradient-to-br p-3 text-center shadow-2xl ${
                  PALETTE[i % PALETTE.length]
                } ${lit ? "border-white shadow-[0_0_50px_rgba(244,63,94,0.8)]" : "border-white/25"}`}
                style={
                  {
                    width: cardW,
                    left: -cardW / 2,
                    top: -88,
                    transform: `rotateY(${i * step}deg) translateZ(${radius}px)`,
                    backfaceVisibility: "hidden",
                  } as CSSProperties
                }
              >
                <span className="grid size-14 place-items-center rounded-full bg-black/25 text-2xl font-black">
                  {name.slice(0, 1).toUpperCase()}
                </span>
                <span className="line-clamp-2 break-words text-lg font-black leading-tight">
                  {name}
                </span>
              </div>
            );
          })}
        </div>
        <BurstLayer burst={burst} />
      </div>
      <WinnerLabel players={players} winner={winner} />
    </div>
  );
}
