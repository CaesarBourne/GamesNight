"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Roulette-style ticker: highlights indices 0..count-1 in turn, slowing down,
 * and always lands on `target`. `active` is the currently highlighted index.
 */
export function useSpin() {
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    const t = timers;
    return () => t.current.forEach(clearTimeout);
  }, []);

  const spin = useCallback(
    (count: number, target: number, onDone: () => void, minSteps = 16) => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      const start = Math.floor(Math.random() * count);
      let steps = (((target - start) % count) + count) % count;
      while (steps < minSteps) steps += count;

      setSpinning(true);
      setActive(start);
      let at = 0;
      for (let k = 1; k <= steps; k++) {
        const p = k / steps;
        at += 40 + 420 * p * p * p; // ease-out: fast at first, crawling at the end
        const idx = (start + k) % count;
        timers.current.push(setTimeout(() => setActive(idx), at));
      }
      timers.current.push(
        setTimeout(() => {
          setSpinning(false);
          onDone();
        }, at + 450),
      );
    },
    [],
  );

  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setSpinning(false);
    setActive(null);
  }, []);

  return { active, spinning, spin, reset };
}
