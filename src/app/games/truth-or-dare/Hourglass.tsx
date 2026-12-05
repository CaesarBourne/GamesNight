"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "@/lib/sfx";

/**
 * Sand-timer for the current card. Sand drains from the top bulb into the
 * bottom one; when it runs out `onExpire` fires once (the player has to take
 * the shot). `deadline` is epoch ms on the shared clock returned by `now()`.
 */
export function Hourglass({
  deadline,
  total,
  now,
  onExpire,
  paused = false,
}: {
  deadline: number;
  total: number;
  now: () => number;
  onExpire: () => void;
  paused?: boolean;
}) {
  const [left, setLeft] = useState(() => Math.max(0, deadline - now()));
  const fired = useRef(false);
  const expireRef = useRef(onExpire);
  const pausedRef = useRef(paused);
  const lastTick = useRef<number | null>(null);
  useEffect(() => {
    expireRef.current = onExpire;
    pausedRef.current = paused;
  });

  useEffect(() => {
    fired.current = false;
    const tick = () => {
      const ms = Math.max(0, deadline - now());
      setLeft(ms);
      // Tick-tock for the last 5 seconds.
      const sec = Math.ceil(ms / 1000);
      if (ms > 0 && sec <= 5 && sec !== lastTick.current && !pausedRef.current) sfx.tick();
      lastTick.current = sec;
      if (ms === 0 && !fired.current) {
        fired.current = true;
        expireRef.current();
      }
    };
    const id = setInterval(tick, 250);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [deadline, now]);

  // Before the card has flipped in, the deadline is more than `total` away.
  const frac = Math.min(1, left / total); // 1 = full top, 0 = empty
  const secs = Math.ceil(Math.min(left, total) / 1000);
  const urgent = secs <= 10 && left > 0;
  const running = left > 0 && left <= total && !paused;

  const topY = 8 + 22 * (1 - frac); // sand surface in the top bulb (8 → 30)
  const bottomH = 22 * (1 - frac); // sand pile in the bottom bulb

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border px-2 py-1 ${
        urgent ? "hourglass-urgent border-rose-400/60 bg-rose-500/10" : "border-white/15 bg-white/5"
      }`}
      role="timer"
      aria-label={`${secs} seconds left`}
    >
      <svg viewBox="0 0 40 60" className="h-9 w-6" aria-hidden>
        <defs>
          <clipPath id="hg-bulbs">
            <path d="M9 6 C9 20 18 25 18 30 C18 35 9 40 9 54 H31 C31 40 22 35 22 30 C22 25 31 20 31 6 Z" />
          </clipPath>
        </defs>
        <g clipPath="url(#hg-bulbs)">
          <rect x="0" y={topY} width="40" height={Math.max(0, 30 - topY)} fill="#fbbf24" />
          <rect x="0" y={54 - bottomH} width="40" height={bottomH} fill="#f59e0b" />
          {running && <rect className="hourglass-stream" x="19.2" y="29" width="1.6" height="25" fill="#fcd34d" />}
        </g>
        <path
          d="M9 6 C9 20 18 25 18 30 C18 35 9 40 9 54 H31 C31 40 22 35 22 30 C22 25 31 20 31 6 Z"
          fill="rgba(255,255,255,0.08)"
          stroke="rgba(255,255,255,0.7)"
          strokeWidth="2"
        />
        <rect x="5" y="2" width="30" height="5" rx="2" fill="#a16207" />
        <rect x="5" y="53" width="30" height="5" rx="2" fill="#a16207" />
      </svg>
      <span className={`text-[11px] font-bold tabular-nums ${urgent ? "text-rose-300" : "text-white/70"}`}>
        {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
      </span>
    </div>
  );
}
