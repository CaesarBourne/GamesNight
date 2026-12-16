import { connection } from "next/server";
import { pushIdFrom } from "@/lib/push-server";
import type { Action } from "@/games/higher-or-lower/engine";
import { act, poll, tokenFrom } from "@/lib/hilo-server";
import { cleanCode } from "@/lib/room";

type Ctx = RouteContext<"/api/hilo/[code]">;
const ACTIONS = new Set(["join", "secret", "guess", "give-up", "next", "rematch", "resign"]);

/** Polled by both phones. Send your seat token in `x-seat-token`; `?v=` skips unchanged state. */
export async function GET(req: Request, ctx: Ctx) {
  await connection();
  const code = cleanCode((await ctx.params).code);
  const known = Number(new URL(req.url).searchParams.get("v")) || undefined;
  const body = code ? await poll(code, tokenFrom(req), known, pushIdFrom(req)) : null;
  if (!body) return Response.json({ error: "Match not found" }, { status: 404 });
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** Body: an action, e.g. { type: "guess", value: 42 }. */
export async function POST(req: Request, ctx: Ctx) {
  const code = cleanCode((await ctx.params).code);
  if (!code) return Response.json({ error: "Match not found" }, { status: 404 });
  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw.type !== "string" || !ACTIONS.has(raw.type)) {
    return Response.json({ error: "Unknown action" }, { status: 400 });
  }
  const action = {
    type: raw.type,
    ...(raw.value !== undefined ? { value: Number(raw.value) } : {}),
    ...(raw.name !== undefined ? { name: String(raw.name) } : {}),
  } as Action;
  const { status, body } = await act(code, tokenFrom(req), action);
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
