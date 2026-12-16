"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalize, type GameState } from "@/games/truth-or-dare/state";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout } from "@/lib/net";
import { pushHeaders, pushTarget } from "@/lib/push-client";

const GAME = "truth-or-dare";
const POLL_MS = 1000;

/** `remote`: the change came from another phone in the room (seen by polling). */
export type Transition = (prev: GameState | null, next: GameState, remote: boolean) => void;
export type RoomStatus = "local" | "connecting" | "live" | "reconnecting" | "missing";

/**
 * Holds the game state. Without a room it lives on this device (setup is
 * remembered in localStorage). With a room it's shared through the database:
 * phones poll for changes, and writes use optimistic concurrency — if another
 * phone wrote first, the same change is re-applied on top of theirs.
 *
 * `onTransition` fires on every change (local or remote), which is where the
 * game starts its animations.
 */
export function useGameStore(room: string | null, onTransition: Transition) {
  const [state, setState] = useState<GameState | null>(null);
  const [status, setStatus] = useState<RoomStatus>(room ? "connecting" : "local");
  const stateRef = useRef<GameState | null>(null);
  const versionRef = useRef(0);
  const pendingRef = useRef(0);
  const offsetRef = useRef(0); // serverNow - Date.now()
  const transitionRef = useRef(onTransition);
  useEffect(() => {
    transitionRef.current = onTransition;
  });

  const commit = useCallback(
    (next: GameState, remote = false) => {
      const prev = stateRef.current;
      stateRef.current = next;
      setState(next);
      if (!room) {
        writeLocal("players", { players: next.players });
        writeLocal(`mode:${GAME}`, next.mode);
        writeLocal("picker", next.picker);
      }
      transitionRef.current(prev, next, remote);
    },
    [room],
  );

  const syncClock = (serverNow: unknown) => {
    if (typeof serverNow === "number") offsetRef.current = serverNow - Date.now();
  };

  // Load: from localStorage, or the room (then keep polling it).
  useEffect(() => {
    let cancelled = false;
    if (!room) {
      (async () => {
        await Promise.resolve();
        if (cancelled) return;
        commit(
          normalize({
            players: readLocal<{ players: string[] }>("players")?.players ?? [],
            mode: readLocal(`mode:${GAME}`) ?? undefined,
            picker: readLocal("picker") ?? undefined,
          }),
        );
      })();
      return () => {
        cancelled = true;
      };
    }

    let inFlight = false;
    async function poll() {
      if (inFlight) return; // a slow request is still out — don't stack more
      inFlight = true;
      try {
        const res = await fetchWithTimeout(`/api/rooms/${room}?v=${versionRef.current}`, {
          cache: "no-store",
          headers: pushHeaders(pushTarget("room", room!)),
        });
        if (cancelled) return;
        if (res.status === 404) return setStatus("missing");
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (cancelled) return;
        syncClock(body.serverNow);
        setStatus("live");
        // Don't let a poll that raced our own write roll the screen back.
        if (body.state && pendingRef.current === 0 && body.version !== versionRef.current) {
          versionRef.current = body.version;
          commit(normalize(body.state), true);
        }
      } catch {
        if (!cancelled) setStatus("reconnecting");
      } finally {
        inFlight = false;
      }
    }
    poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [room, commit]);

  /** Send a change; if another phone wrote first, redo it on top of theirs (up to 3 times). */
  const push = useCallback(
    async (change: (s: GameState) => GameState, first: GameState) => {
      pendingRef.current++;
      try {
        let next = first;
        for (let tries = 0; tries < 4; tries++) {
          const res = await fetchWithTimeout(`/api/rooms/${room}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", ...pushHeaders(pushTarget("room", room!)) },
            body: JSON.stringify({ state: next, baseVersion: versionRef.current }),
          });
          const body = await res.json().catch(() => ({}));
          syncClock(body.serverNow);
          if (res.ok) {
            versionRef.current = body.version;
            setStatus("live");
            return;
          }
          if (res.status !== 409 || !body.state) return;
          versionRef.current = body.version;
          const latest = normalize(body.state);
          next = change(latest);
          commit(next);
          if (next === latest) return; // nothing left to apply
        }
      } catch {
        setStatus("reconnecting");
      } finally {
        pendingRef.current--;
      }
    },
    [room, commit],
  );

  /** Apply a change (a pure function of the state) here and, in a room, everywhere. */
  const update = useCallback(
    (change: (s: GameState) => GameState) => {
      const cur = stateRef.current;
      if (!cur) return;
      const next = change(cur);
      if (next === cur) return;
      commit(next);
      if (room) void push(change, next);
    },
    [room, commit, push],
  );

  /** "Now" on the server's clock, so every phone's hourglass agrees. */
  const now = useCallback(() => Date.now() + offsetRef.current, []);

  return { state, status, update, now };
}
