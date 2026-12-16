"use client";

import { useEffect, useRef } from "react";
import { isMuted, sfx } from "@/lib/sfx";

/**
 * "Your turn!" alert for online matches: a loud chime, a buzz on phones that
 * support vibration, and a flashing tab title while the page is in the
 * background, so the player waiting on their opponent knows to come back.
 */

const ORIGINAL = { title: "" };
let flashTimer: ReturnType<typeof setInterval> | null = null;

function stopFlash() {
  if (flashTimer) clearInterval(flashTimer);
  flashTimer = null;
  if (ORIGINAL.title) document.title = ORIGINAL.title;
  document.removeEventListener("visibilitychange", onVisible);
  window.removeEventListener("focus", stopFlash);
}

function onVisible() {
  if (document.visibilityState === "visible") stopFlash();
}

function flashTitle(text: string) {
  if (document.visibilityState === "visible" && document.hasFocus()) return;
  if (flashTimer) return;
  ORIGINAL.title = document.title;
  let on = false;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? text : ORIGINAL.title;
  }, 1000);
  document.title = text;
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", stopFlash);
}

/** When this player last sent a move: their own move never alerts them. */
let ownMoveAt = 0;
const OWN_MOVE_MS = 2000;

/** Call before sending a move and again once its result is on screen. */
export function markOwnMove() {
  ownMoveAt = Date.now();
}

export function alertTurn(text = "🔔 Your turn!") {
  if (typeof window === "undefined") return;
  if (Date.now() - ownMoveAt < OWN_MOVE_MS) return;
  sfx.yourTurn();
  if (!isMuted()) {
    try {
      navigator.vibrate?.([250, 120, 250, 120, 400]);
    } catch {
      /* not supported (iPhone) */
    }
  }
  flashTitle(text);
}

/**
 * Fires `alertTurn` when `key` goes from null ("waiting on the other player")
 * to a value ("you have something to do"). Pass a key that changes with each
 * new thing to do, or null while it's the opponent's move. Nothing fires for
 * the state already on screen when the page loads.
 */
export function useTurnAlert(key: string | null, text?: string) {
  const prev = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const p = prev.current;
    prev.current = key;
    if (p === undefined) return; // first load
    if (key !== null && p === null) alertTurn(text);
  }, [key, text]);
  useEffect(() => () => stopFlash(), []);
}
