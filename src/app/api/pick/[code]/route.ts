import { connection } from "next/server";
import { pushIdFrom } from "@/lib/push-server";
import type { Action } from "@/games/guess-my-pick/engine";
import { tokenFrom } from "@/lib/hilo-server";
import { act, peek, poll } from "@/lib/pick-server";
import { cleanCode } from "@/lib/room";

type Ctx = RouteContext<"/api/pick/[code]">;
const ACTIONS = new Set(["join", "pick", "ask", "answer", "guess", "judge", "next", "rematch", "resign", "peek"]);

/** Polled by both phones. Send your seat token in `x-seat-token`; `?v=` skips unchanged state. */
export async function GET(req: Request, ctx: Ctx) {
  await connection();
  const code = cleanCode((await ctx.params).code);
  const known = Number(new URL(req.url).searchParams.get("v")) || undefined;
  const body = code ? await poll(code, tokenFrom(req), known, pushIdFrom(req)) : null;
  if (!body) return Response.json({ error: "Match not found" }, { status: 404 });
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** Body: an action, e.g. { type: "ask", text: "Are they real?" }. */
export async function POST(req: Request, ctx: Ctx) {
  const code = cleanCode((await ctx.params).code);
  if (!code) return Response.json({ error: "Match not found" }, { status: 404 });
  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw.type !== "string" || !ACTIONS.has(raw.type)) {
    return Response.json({ error: "Unknown action" }, { status: 400 });
  }
  const headers = { "Cache-Control": "no-store" };
  if (raw.type === "peek") {
    const { status, body } = await peek(code, tokenFrom(req));
    return Response.json(body, { status, headers });
  }
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const action = {
    type: raw.type,
    name: str(raw.name),
    text: str(raw.text),
    kind: str(raw.kind),
    answer: str(raw.answer),
    note: str(raw.note),
    correct: raw.correct === true,
  } as Action;
  const { status, body } = await act(code, tokenFrom(req), action);
  return Response.json(body, { status, headers });
}
