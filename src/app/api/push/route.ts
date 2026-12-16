import { randomBytes } from "node:crypto";
import { connection } from "next/server";
import { seatOf as hiloSeat, type PrivateState as HiloPriv } from "@/games/higher-or-lower/engine";
import { seatOf as pickSeat, type PrivateState as PickPriv } from "@/games/guess-my-pick/engine";
import { tokenFrom } from "@/lib/hilo-server";
import { pushPublicKey } from "@/lib/push-server";
import { deletePushSub, getMatch, getRoom, savePushSub } from "@/lib/repo";
import { cleanCode } from "@/lib/room";

const headers = { "Cache-Control": "no-store" };
const GAMES = { hilo: "higher-or-lower", pick: "guess-my-pick" } as const;

/** The public VAPID key phones subscribe with (null = push isn't set up on this server). */
export async function GET() {
  await connection();
  return Response.json({ publicKey: pushPublicKey() }, { headers });
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);

/**
 * Body: { game: "hilo" | "pick" | "room", code, subscription: PushSubscriptionJSON }.
 * For a match the phone's seat token (`x-seat-token`) decides which seat it is
 * alerted for. Returns { id }, sent back as `x-push-id` on polls.
 */
export async function POST(req: Request) {
  if (!pushPublicKey()) return Response.json({ error: "Notifications aren't set up on this server." }, { status: 501, headers });
  const body = await req.json().catch(() => null);
  const code = typeof body?.code === "string" ? cleanCode(body.code) : null;
  const endpoint = str(body?.subscription?.endpoint, 1000);
  const p256dh = str(body?.subscription?.keys?.p256dh, 200);
  const auth = str(body?.subscription?.keys?.auth, 100);
  if (!code || !endpoint || !p256dh || !auth || !endpoint.startsWith("https://")) {
    return Response.json({ error: "Invalid subscription" }, { status: 400, headers });
  }

  let target: string;
  if (body.game === "room") {
    if (!(await getRoom(code))) return Response.json({ error: "Room not found" }, { status: 404, headers });
    target = `room:${code}`;
  } else if (body.game === "hilo" || body.game === "pick") {
    const m = await getMatch(code);
    if (!m || m.game !== GAMES[body.game as "hilo" | "pick"]) {
      return Response.json({ error: "Match not found" }, { status: 404, headers });
    }
    const priv = JSON.parse(m.secret);
    const seat = body.game === "hilo" ? hiloSeat(priv as HiloPriv, tokenFrom(req)) : pickSeat(priv as PickPriv, tokenFrom(req));
    if (!seat) return Response.json({ error: "Not a player in this match" }, { status: 403, headers });
    target = `${body.game}:${code}:${seat}`;
  } else {
    return Response.json({ error: "Unknown game" }, { status: 400, headers });
  }

  const id = await savePushSub(randomBytes(12).toString("base64url"), target, { endpoint, p256dh, auth });
  return Response.json({ id, target }, { headers });
}

/** Body: { id } — stop alerts for that seat/room on this phone. */
export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" && /^[\w-]{10,40}$/.test(body.id) ? body.id : null;
  if (id) await deletePushSub(id);
  return Response.json({ ok: true }, { headers });
}
