import { connection } from "next/server";
import { getGame } from "@/games/registry";
import { listPrompts } from "@/lib/repo";

// Public: everything a game needs to play (also cached offline by the service worker).
export async function GET(_req: Request, ctx: RouteContext<"/api/prompts/[game]">) {
  await connection();
  const { game } = await ctx.params;
  if (!getGame(game)) {
    return Response.json({ error: "Unknown game" }, { status: 404 });
  }
  return Response.json({ prompts: await listPrompts(game) });
}
