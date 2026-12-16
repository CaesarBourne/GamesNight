"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, Kind, PublicState, Seat } from "@/games/guess-my-pick/engine";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout } from "@/lib/net";
import { pushHeaders, pushTarget } from "@/lib/push-client";
import { markOwnMove } from "@/lib/turn-alert";

const POLL_MS = 1000;

export type Tokens = { A?: string; B?: string };
export type MatchStatus = "connecting" | "live" | "reconnecting" | "missing";
type Away = { A: number | null; B: number | null };

const tokenKey = (code: string) => `pick:${code}`;
export const readTokens = (code: string) => readLocal<Tokens>(tokenKey(code)) ?? {};
export const saveTokens = (code: string, t: Tokens) => writeLocal(tokenKey(code), t);

/**
 * Keeps a Guess My Pick match in sync. The server owns the game; this hook
 * polls the public state and posts actions with this phone's seat token.
 * `myPick` is this phone's own pick (online only) — never the opponent's.
 */
export function usePickMatch(code: string) {
  const [state, setState] = useState<PublicState | null>(null);
  const [myPick, setMyPick] = useState<{ text: string; kind: Kind | null } | null>(null);
  const [away, setAway] = useState<Away>({ A: null, B: null });
  const [status, setStatus] = useState<MatchStatus>("connecting");
  const [tokens, setTokens] = useState<Tokens>({});
  const versionRef = useRef(0);
  const tokensRef = useRef<Tokens>({});
  const localRef = useRef<boolean | undefined>(undefined);

  const absorb = useCallback((body: Record<string, unknown>) => {
    const v = Number(body.version);
    if (body.state && v >= versionRef.current) {
      versionRef.current = v;
      const s = body.state as PublicState;
      localRef.current = s.local;
      setState(s);
    }
    // Pass-and-play never receives picks while polling (both players share the phone).
    if ("myPick" in body && !localRef.current) {
      const text = body.myPick as string | null;
      setMyPick(text ? { text, kind: (body.myKind as Kind | null) ?? null } : null);
    }
    if (body.away) setAway(body.away as Away);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    async function poll() {
      if (inFlight) return;
      inFlight = true;
      try {
        // No seat in pass-and-play, so a pick can't reach this shared screen by accident.
        const t = localRef.current ? null : (tokensRef.current.A ?? tokensRef.current.B ?? null);
        const res = await fetchWithTimeout(`/api/pick/${code}?v=${versionRef.current}`, {
          cache: "no-store",
          headers: {
            ...(t ? { "x-seat-token": t } : {}),
            ...pushHeaders(t ? pushTarget("pick", code, t === tokensRef.current.A ? "A" : "B") : null),
          },
        });
        if (cancelled) return;
        if (res.status === 404) return setStatus("missing");
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (cancelled) return;
        absorb(body);
        setStatus("live");
      } catch {
        if (!cancelled) setStatus("reconnecting");
      } finally {
        inFlight = false;
      }
    }
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      tokensRef.current = readTokens(code);
      setTokens(tokensRef.current);
      poll();
    })();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [code, absorb]);

  /** Send an action as `seat` (pass-and-play holds both seats). Returns an error message, if any. */
  const act = useCallback(
    async (action: Action, seat?: Seat): Promise<string | null> => {
      markOwnMove();
      const t = seat ? tokensRef.current[seat] : (tokensRef.current.A ?? tokensRef.current.B);
      try {
        const res = await fetchWithTimeout(`/api/pick/${code}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(t ? { "x-seat-token": t } : {}) },
          body: JSON.stringify(action),
        });
        const body = await res.json().catch(() => ({}));
        absorb(body);
        markOwnMove();
        if (typeof body.token === "string") {
          tokensRef.current = { ...tokensRef.current, B: body.token };
          saveTokens(code, tokensRef.current);
          setTokens(tokensRef.current);
        }
        return res.ok ? null : (body.error ?? "Something went wrong.");
      } catch {
        setStatus("reconnecting");
        return "You're offline — check your connection.";
      }
    },
    [code, absorb],
  );

  /** Pass-and-play: fetch one seat's own pick on demand (shown behind the pass screen). */
  const peek = useCallback(
    async (seat: Seat): Promise<string | null> => {
      const t = tokensRef.current[seat];
      if (!t) return null;
      try {
        const res = await fetchWithTimeout(`/api/pick/${code}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-seat-token": t },
          body: JSON.stringify({ type: "peek" }),
        });
        const body = await res.json();
        return typeof body.myPick === "string" ? body.myPick : null;
      } catch {
        return null;
      }
    },
    [code],
  );

  return { state, myPick, away, status, tokens, act, peek };
}
