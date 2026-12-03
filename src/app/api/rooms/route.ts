import { getGame } from "@/games/registry";
import { createRoom } from "@/lib/repo";
import { parseRoomState } from "@/lib/room";

/** Create an online room. Body: { game, state? } → { code, version, state } */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const game = body?.game;
  if (typeof game !== "string" || !getGame(game)) {
    return Response.json({ error: "Unknown game" }, { status: 400 });
  }
  const state = parseRoomState(body?.state ?? {});
  if (state === null) return Response.json({ error: "Invalid state" }, { status: 400 });
  const room = await createRoom(game, state);
  return Response.json(
    { code: room.code, version: room.version, state: JSON.parse(room.state) },
    { status: 201 },
  );
}
