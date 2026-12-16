"use client";

import { useEffect, useState } from "react";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout } from "@/lib/net";
import {
  clearPushNotifications,
  disablePush,
  enablePush,
  isIOS,
  isStandalone,
  pushSupported,
  pushTarget,
  savedPushId,
  type PushGame,
} from "@/lib/push-client";

type Mode = "hidden" | "ios-install" | "off" | "on";
const HINT_KEY = "push-ios-hint-dismissed";

let serverHasPush: Promise<boolean> | null = null;
const checkServer = () =>
  (serverHasPush ??= fetchWithTimeout("/api/push", { cache: "no-store" })
    .then((r) => r.json())
    .then((b) => Boolean(b.publicKey))
    .catch(() => {
      serverHasPush = null;
      return false;
    }));

/**
 * "Alert me when it's my turn" — lock-screen notifications for one match seat
 * (or a Truth or Dare room). Hidden when the server or browser can't do push.
 */
export function PushToggle({
  game,
  code,
  seat = null,
  seatToken = null,
}: {
  game: PushGame;
  code: string;
  seat?: "A" | "B" | null;
  seatToken?: string | null;
}) {
  const target = pushTarget(game, code, seat);
  const tag = game === "room" ? `room-${code}` : `${game}-${code}`;
  const [mode, setMode] = useState<Mode>("hidden");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await checkServer();
      if (cancelled || !ok) return;
      if (!pushSupported()) {
        if (isIOS() && !isStandalone() && !readLocal(HINT_KEY)) setMode("ios-install");
        return;
      }
      setMode(savedPushId(target) && Notification.permission === "granted" ? "on" : "off");
    })();
    // Opening the game clears its alerts from the notification tray.
    const clear = () => document.visibilityState === "visible" && void clearPushNotifications(tag);
    clear();
    document.addEventListener("visibilitychange", clear);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", clear);
    };
  }, [target, tag]);

  if (mode === "hidden") return null;

  if (mode === "ios-install") {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-white/70">
        <span className="text-base leading-none">📲</span>
        <p className="flex-1">
          Want an alert on your lock screen when it&apos;s your turn? On iPhone, add Games Night to your Home Screen
          first: tap <b>Share</b> → <b>Add to Home Screen</b>, then open it from there.
        </p>
        <button
          type="button"
          aria-label="Dismiss"
          className="px-1 text-white/50 hover:text-white"
          onClick={() => {
            writeLocal(HINT_KEY, true);
            setMode("hidden");
          }}
        >
          ✕
        </button>
      </div>
    );
  }

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (mode === "on") {
      await disablePush(target);
      setMode("off");
    } else {
      const err = await enablePush(game, code, target, seatToken);
      if (err) setError(err);
      else setMode("on");
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-1">
      {mode === "on" ? (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className="self-start rounded-full border border-emerald-300/30 bg-emerald-400/10 px-3 py-1 text-xs text-emerald-200 hover:bg-emerald-400/20 disabled:opacity-60"
        >
          🔔 Lock-screen alerts on · <span className="underline">turn off</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={toggle}
          disabled={busy}
          className="flex items-center gap-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-left text-sm text-amber-100 hover:bg-amber-300/20 disabled:opacity-60"
        >
          <span className="text-lg">🔔</span>
          <span className="flex-1">
            <b>Alert me when it&apos;s my turn</b>
            <span className="block text-xs text-amber-100/70">Works even with your phone locked.</span>
          </span>
          <span className="rounded-full bg-amber-300 px-3 py-1 text-xs font-bold text-black">{busy ? "…" : "Turn on"}</span>
        </button>
      )}
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}
