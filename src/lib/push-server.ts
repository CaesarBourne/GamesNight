// Server-side only: Web Push for lock-screen "your turn" alerts.
import { after } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { deletePushSub, listPushSubs, touchPushSub } from "@/lib/repo";

/** A phone that polled with the app on screen this recently gets the in-app chime instead. */
const ACTIVE_MS = 4_000;

export type PushMessage = { title: string; body: string; url: string; tag: string };

export const pushPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;

let configured = false;
function ready(): boolean {
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return false;
  if (!configured) {
    const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const subject = process.env.VAPID_SUBJECT || (host ? `https://${host}` : "mailto:games-night@localhost.invalid");
    setVapidDetails(subject, pub, priv);
    configured = true;
  }
  return true;
}

export const pushIdFrom = (req: Request) => {
  const id = req.headers.get("x-push-id");
  return id && /^[\w-]{10,40}$/.test(id) ? id : null;
};

/** The phone polling with this push id has the game open on screen. */
export async function notePresence(req: Request, target: string) {
  const id = pushIdFrom(req);
  if (id) await touchPushSub(id, target, Date.now());
}

async function send(target: string, msg: PushMessage, exceptId: string | null) {
  const now = Date.now();
  const subs = (await listPushSubs(target)).filter((s) => s.id !== exceptId && now - s.seen_at > ACTIVE_MS);
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(msg), {
          TTL: 300, // a turn alert is useless after a few minutes
          urgency: "high",
          topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32), // replaces an undelivered older alert
        });
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await deletePushSub(s.id); // phone unsubscribed
        else console.warn("push failed", status ?? e);
      }
    }),
  );
}

/** Send after the response is out, so a slow push service never delays a move. */
export function pushLater(target: string, msg: PushMessage, exceptId: string | null = null) {
  if (!ready()) return;
  after(() => send(target, msg, exceptId).catch((e) => console.warn("push failed", e)));
}

type Seat = "A" | "B";

/**
 * After a move in a two-player match: alert each seat whose "something to do"
 * key went from nothing to something — i.e. the opponent just handed them the turn.
 */
export function pushTurnChanges<S extends { local: boolean }>(opts: {
  game: "hilo" | "pick";
  code: string;
  before: S;
  after: S;
  mover: Seat | null;
  key: (s: S, seat: Seat) => string | null;
  message: (s: S, seat: Seat) => { title: string; body: string };
  path: string;
}) {
  const { game, code, before, after: next, mover, key, message, path } = opts;
  if (next.local) return;
  for (const seat of ["A", "B"] as const) {
    if (seat === mover) continue;
    if (key(before, seat) !== null || key(next, seat) === null) continue;
    pushLater(`${game}:${code}:${seat}`, { ...message(next, seat), url: path, tag: `${game}-${code}` });
  }
}
