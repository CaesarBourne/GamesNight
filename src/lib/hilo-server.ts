// Server-side only: imported by the /api/hilo route handlers.
import { randomBytes } from "node:crypto";
import {
  applyAction,
  seatOf,
  tick,
  turnKey,
  turnMessage,
  type Action,
  type PrivateState,
  type PublicState,
  type Seat,
} from "@/games/higher-or-lower/engine";
import { pushTurnChanges } from "@/lib/push-server";
import { getMatch, saveMatch, touchMatchSeat, touchPushSub, type Match } from "@/lib/repo";

const pushTurns = (code: string, before: PublicState, after: PublicState, mover: Seat | null) =>
  pushTurnChanges({ game: "hilo", code, before, after, mover, key: turnKey, message: turnMessage, path: `/games/higher-or-lower/m/${code}` });

const TOUCH_EVERY_MS = 3_000;

export const newToken = () => randomBytes(18).toString("base64url");
export const tokenFrom = (req: Request) => req.headers.get("x-seat-token");

const load = (m: Match) => ({
  pub: JSON.parse(m.state) as PublicState,
  priv: JSON.parse(m.secret) as PrivateState,
});

/** What a phone is allowed to see. The secret is only ever sent to its setter. */
export function view(m: Match, pub: PublicState, priv: PrivateState, seat: Seat | null, now: number, known?: number) {
  const isSetter = seat !== null && seat === pub.setter && !pub.local;
  return {
    version: m.version,
    ...(known === m.version ? {} : { state: pub }),
    you: seat,
    myTarget: isSetter && pub.phase === "guessing" ? priv.target : null,
    // Duel: each phone may see only its OWN secret (the one the opponent hunts).
    mySecret: pub.duel && seat && !pub.local ? (priv.secrets?.[seat] ?? null) : null,
    away: {
      A: m.seen_a ? now - Number(m.seen_a) : null,
      B: m.seen_b ? now - Number(m.seen_b) : null,
    },
    serverNow: now,
  };
}

/** Load a match, settle any expired clock (saved), and note who's connected. */
export async function poll(code: string, token: string | null, known?: number, pushId?: string | null) {
  let m = await getMatch(code);
  if (!m || m.game !== "higher-or-lower") return null;
  let { pub, priv } = load(m);
  const now = Date.now();
  const seat = seatOf(priv, token);

  const ticked = tick(pub, priv, now);
  if (ticked) {
    // The guessing clock ran out: save the finished turn (or pick up whoever beat us to it).
    const state = JSON.stringify(ticked.pub);
    const secret = JSON.stringify(ticked.priv);
    const v = await saveMatch(code, state, secret, m.version);
    if (v !== null) pushTurns(code, pub, ticked.pub, null); // the clock handed the turn over
    m = v !== null ? { ...m, version: v, state, secret } : ((await getMatch(code)) ?? m);
    ({ pub, priv } = load(m));
  }
  if (seat && !pub.local && pushId) await touchPushSub(pushId, `hilo:${code}:${seat}`, now); // on screen: no push needed
  if (seat && !pub.local) {
    const seen = seat === "A" ? m.seen_a : m.seen_b;
    if (now - Number(seen) > TOUCH_EVERY_MS) {
      await touchMatchSeat(code, seat, now);
      m = seat === "A" ? { ...m, seen_a: now } : { ...m, seen_b: now };
    }
  }
  return view(m, pub, priv, seat, now, known);
}

/**
 * Run an action against the latest saved state. If another request saved in
 * between (version changed), re-run it on the newer state — so simultaneous
 * guesses/taps resolve one after the other instead of overwriting each other.
 */
export async function act(code: string, token: string | null, action: Action) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const m = await getMatch(code);
    if (!m || m.game !== "higher-or-lower") return { status: 404, body: { error: "Match not found" } };
    const { pub, priv } = load(m);
    const seat = seatOf(priv, token);
    const now = Date.now();
    const out = applyAction(pub, priv, seat, action, now, newToken);
    if (!out.ok) return { status: 400, body: { error: out.error, ...view(m, pub, priv, seat, now) } };

    const v = await saveMatch(code, JSON.stringify(out.pub), JSON.stringify(out.priv), m.version);
    if (v === null) continue; // lost a race — retry on the fresh state
    const joinedSeat = out.token ? seatOf(out.priv, out.token) : seat;
    pushTurns(code, pub, out.pub, joinedSeat);
    const saved = { ...m, version: v };
    return {
      status: 200,
      body: { ...view(saved, out.pub, out.priv, joinedSeat, now), ...(out.token ? { token: out.token } : {}) },
    };
  }
  return { status: 503, body: { error: "Busy — try again." } };
}
