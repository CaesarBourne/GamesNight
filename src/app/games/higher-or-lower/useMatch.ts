"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Action, PublicState, Seat } from "@/games/higher-or-lower/engine";
import { readLocal, writeLocal } from "@/lib/local-cache";
import { fetchWithTimeout } from "@/lib/net";
import { pushHeaders, pushTarget } from "@/lib/push-client";
import { markOwnMove } from "@/lib/turn-alert";

const POLL_MS = 1000;

export type Tokens = { A?: string; B?: string };
export type MatchStatus = "connecting" | "live" | "reconnecting" | "missing";
type Away = { A: number | null; B: number | null };

const tokenKey = (code: string) => `hilo:${code}`;
export const readTokens = (code: string) => readLocal<Tokens>(tokenKey(code)) ?? {};
export const saveTokens = (code: string, t: Tokens) => writeLocal(tokenKey(code), t);

/**
 * Keeps a Higher or Lower match in sync. The server owns the game; this hook
 * only polls the public state and posts actions with this phone's seat token.
 * The secret number is never in `state` — `myTarget` is only filled in for
 * the setter's own phone in an online match.
 */
export function useMatch(code: string) {
  const [state, setState] = useState<PublicState | null>(null);
  const [myTarget, setMyTarget] = useState<number | null>(null);
  const [mySecret, setMySecret] = useState<number | null>(null);
  const [away, setAway] = useState<Away>({ A: null, B: null });
  const [status, setStatus] = useState<MatchStatus>("connecting");
  const [tokens, setTokens] = useState<Tokens>({});
  const versionRef = useRef(0);
  const tokensRef = useRef<Tokens>({});
  const offsetRef = useRef(0);

  /** Seat used for polling: none in pass-and-play, so the secret never reaches this phone. */
  const pollToken = (local: boolean | undefined) =>
    local ? null : (tokensRef.current.A ?? tokensRef.current.B ?? null);

  const absorb = useCallback((body: Record<string, unknown>) => {
    if (typeof body.serverNow === "number") offsetRef.current = body.serverNow - Date.now();
    const v = Number(body.version);
    if (body.state && v >= versionRef.current) {
      versionRef.current = v;
      setState(body.state as PublicState);
    }
    if ("myTarget" in body) setMyTarget((body.myTarget as number | null) ?? null);
    if ("mySecret" in body) setMySecret((body.mySecret as number | null) ?? null);
    if (body.away) setAway(body.away as Away);
  }, []);

  const localRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    localRef.current = state?.local;
  }, [state?.local]);

  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    async function poll() {
      if (inFlight) return; // a slow request is still out — don't stack more
      inFlight = true;
      try {
        const t = pollToken(localRef.current);
        const res = await fetchWithTimeout(`/api/hilo/${code}?v=${versionRef.current}`, {
          cache: "no-store",
          headers: {
            ...(t ? { "x-seat-token": t } : {}),
            ...pushHeaders(t ? pushTarget("hilo", code, t === tokensRef.current.A ? "A" : "B") : null),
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
        const res = await fetchWithTimeout(`/api/hilo/${code}`, {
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

  const now = useCallback(() => Date.now() + offsetRef.current, []);

  return { state, myTarget, mySecret, away, status, tokens, act, now };
}
