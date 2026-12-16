"use client";

import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout } from "@/lib/net";

/**
 * Lock-screen "your turn" alerts (Web Push). A phone opts in per match seat
 * (or per Truth or Dare room); the server sends a push when the opponent's
 * move hands this phone the turn and the app isn't on screen.
 */

export type PushGame = "hilo" | "pick" | "room";
/** Same format the server uses: "hilo:CODE:A", "pick:CODE:B", "room:CODE". */
export const pushTarget = (game: PushGame, code: string, seat?: "A" | "B" | null) =>
  game === "room" ? `room:${code}` : `${game}:${code}:${seat}`;

const key = (target: string) => `push:${target}`;
export const savedPushId = (target: string) => readLocal<{ id: string }>(key(target))?.id ?? null;

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

/**
 * Header for polls: tells the server this phone has the game on screen, so it
 * skips the push (the in-app chime plays instead). Only sent while visible.
 */
export function pushHeaders(target: string | null): Record<string, string> {
  if (!target || typeof document === "undefined" || document.visibilityState !== "visible") return {};
  const id = savedPushId(target);
  return id ? { "x-push-id": id } : {};
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

/** Ask permission (must run from a tap), subscribe, and register with the server. Returns an error message or null. */
export async function enablePush(game: PushGame, code: string, target: string, seatToken?: string | null): Promise<string | null> {
  if (!pushSupported()) {
    return isIOS() && !isStandalone()
      ? "On iPhone, first add Games Night to your Home Screen (Share → Add to Home Screen), then open it from there."
      : "This browser can't show notifications.";
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "Notifications are blocked — allow them for this site in your phone's settings.";
  try {
    const { publicKey } = await (await fetchWithTimeout("/api/push", { cache: "no-store" })).json();
    if (!publicKey) return "Notifications aren't set up on this server yet.";
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000);
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
    const res = await fetchWithTimeout("/api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(seatToken ? { "x-seat-token": seatToken } : {}) },
      body: JSON.stringify({ game, code, subscription: sub.toJSON() }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || typeof body.id !== "string") return body.error ?? "Couldn't turn on alerts.";
    writeLocal(key(target), { id: body.id });
    return null;
  } catch {
    return "Couldn't turn on alerts — check your connection and try again.";
  }
}

export async function disablePush(target: string) {
  const id = savedPushId(target);
  writeLocal(key(target), null);
  if (!id) return;
  try {
    await fetchWithTimeout("/api/push", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
  } catch {
    /* offline: the server drops it when the match is cleaned up */
  }
}

/** Clear this game's alerts from the notification tray (the player is looking at it now). */
export async function clearPushNotifications(tag: string) {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const list = (await reg?.getNotifications({ tag })) ?? [];
    list.forEach((n) => n.close());
  } catch {
    /* ignore */
  }
}
