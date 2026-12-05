"use client";

import { useEffect, useState } from "react";
import { isMuted, setMuted, sfx, unlockAudio } from "@/lib/sfx";

/** 🔊/🔇 button. Also unlocks audio on the first tap anywhere (browser autoplay rules). */
export function SoundToggle() {
  const [muted, setM] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (!cancelled) setM(isMuted());
    })();
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", unlock);
    };
  }, []);

  return (
    <button
      type="button"
      onClick={() => {
        const next = !muted;
        setMuted(next);
        setM(next);
        if (!next) sfx.beep();
      }}
      aria-label={muted ? "Turn sound on" : "Mute sound"}
      className="grid size-9 place-items-center rounded-full border border-white/15 text-lg hover:bg-white/10"
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
