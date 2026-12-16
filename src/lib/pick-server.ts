// Server-side only: imported by the /api/pick route handlers.
import {
  applyAction,
  seatOf,
  turnKey,
  turnMessage,
  type Action,
  type PrivateState,
  type PublicState,
  type Seat,
} from "@/games/guess-my-pick/engine";
import { newToken } from "@/lib/hilo-server";
import { pushTurnChanges } from "@/lib/push-server";
import { getMatch, saveMatch, touchMatchSeat, touchPushSub, type Match } from "@/lib/repo";

const TOUCH_EVERY_MS = 3_000;

const load = (m: Match) => ({
  pub: JSON.parse(m.state) as PublicState,
  priv: JSON.parse(m.secret) as PrivateState,
});

/**
 * What a phone may see. A pick is only ever sent to the phone of the player
 * who made it (`myPick`), and never in pass-and-play — there both players
 * share the phone, so a pick is only shown on request (`peek`), behind the
 * pass-the-phone screen.
 */
export function view(
  m: Match,
  pub: PublicState,
  priv: PrivateState,
  seat: Seat | null,
  now: number,
  known?: number,
  peek?: Seat,
) {
  const own = seat && !pub.local ? seat : (peek ?? null);
  return {
    version: m.version,
    ...(known === m.version ? {} : { state: pub }),
    you: pub.local ? null : seat,
    myPick: own ? priv.picks[own] : null,
    myKind: own ? priv.kinds[own] : null,
    away: {
      A: m.seen_a ? now - Number(m.seen_a) : null,
      B: m.seen_b ? now - Number(m.seen_b) : null,
    },
    serverNow: now,
  };
}

/** Load a match for a polling phone and note that it's connected. */
export async function poll(code: string, token: string | null, known?: number, pushId?: string | null) {
  let m = await getMatch(code);
  if (!m || m.game !== "guess-my-pick") return null;
  const { pub, priv } = load(m);
  const now = Date.now();
  const seat = seatOf(priv, token);
  if (seat && !pub.local && pushId) await touchPushSub(pushId, `pick:${code}:${seat}`, now); // on screen: no push needed
  if (seat && !pub.local) {
    const seen = seat === "A" ? m.seen_a : m.seen_b;
    if (now - Number(seen) > TOUCH_EVERY_MS) {
      await touchMatchSeat(code, seat, now);
      m = seat === "A" ? { ...m, seen_a: now } : { ...m, seen_b: now };
    }
  }
  return view(m, pub, priv, seat, now, known);
}

/** Pass-and-play: show one seat its own pick (the phone sends that seat's token). */
export async function peek(code: string, token: string | null) {
  const m = await getMatch(code);
  if (!m || m.game !== "guess-my-pick") return { status: 404, body: { error: "Match not found" } };
  const { pub, priv } = load(m);
  const seat = seatOf(priv, token);
  if (!seat) return { status: 403, body: { error: "Not your pick." } };
  return { status: 200, body: view(m, pub, priv, seat, Date.now(), undefined, seat) };
}

/**
 * Run an action against the latest saved state; if another phone saved in
 * between (version changed), re-run it on the newer state.
 */
export async function act(code: string, token: string | null, action: Action) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const m = await getMatch(code);
    if (!m || m.game !== "guess-my-pick") return { status: 404, body: { error: "Match not found" } };
    const { pub, priv } = load(m);
    const seat = seatOf(priv, token);
    const now = Date.now();
    const out = applyAction(pub, priv, seat, action, newToken);
    if (!out.ok) return { status: 400, body: { error: out.error, ...view(m, pub, priv, seat, now) } };

    const v = await saveMatch(code, JSON.stringify(out.pub), JSON.stringify(out.priv), m.version);
    if (v === null) continue; // lost a race — retry on the fresh state
    const joinedSeat = out.token ? seatOf(out.priv, out.token) : seat;
    pushTurnChanges({
      game: "pick",
      code,
      before: pub,
      after: out.pub,
      mover: joinedSeat,
      key: turnKey,
      message: turnMessage,
      path: `/games/guess-my-pick/m/${code}`,
    });
    return {
      status: 200,
      body: {
        ...view({ ...m, version: v }, out.pub, out.priv, joinedSeat, now),
        ...(out.token ? { token: out.token } : {}),
      },
    };
  }
  return { status: 503, body: { error: "Busy — try again." } };
}
