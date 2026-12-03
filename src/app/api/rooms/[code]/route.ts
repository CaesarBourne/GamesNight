import { connection } from "next/server";
import { getRoom, updateRoom } from "@/lib/repo";
import { cleanCode, parseRoomState } from "@/lib/room";

type Ctx = RouteContext<"/api/rooms/[code]">;

/**
 * Polled by every phone in the room. `?v=<version>` returns just the version
 * when nothing changed, to keep polls tiny. `serverNow` lets clients line up
 * the hourglass with each other.
 */
export async function GET(req: Request, ctx: Ctx) {
  await connection();
  const code = cleanCode((await ctx.params).code);
  const room = code && (await getRoom(code));
  if (!room) return Response.json({ error: "Room not found" }, { status: 404 });

  const known = Number(new URL(req.url).searchParams.get("v"));
  const body =
    known === room.version
      ? { version: room.version, serverNow: Date.now() }
      : { version: room.version, game: room.game, state: JSON.parse(room.state), serverNow: Date.now() };
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** Body: { state, baseVersion }. 409 (with the latest state) if someone else got there first. */
export async function PUT(req: Request, ctx: Ctx) {
  const code = cleanCode((await ctx.params).code);
  if (!code) return Response.json({ error: "Room not found" }, { status: 404 });
  const body = await req.json().catch(() => null);
  const state = parseRoomState(body?.state);
  const baseVersion = Number(body?.baseVersion);
  if (state === null || !Number.isInteger(baseVersion)) {
    return Response.json({ error: "Invalid update" }, { status: 400 });
  }

  const version = await updateRoom(code, state, baseVersion);
  if (version !== null) return Response.json({ version, serverNow: Date.now() });

  const room = await getRoom(code);
  if (!room) return Response.json({ error: "Room not found" }, { status: 404 });
  return Response.json(
    { version: room.version, state: JSON.parse(room.state), serverNow: Date.now() },
    { status: 409 },
  );
}
