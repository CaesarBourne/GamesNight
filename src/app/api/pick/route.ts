import { cleanName, newMatch, parseConfig } from "@/games/guess-my-pick/engine";
import { newToken } from "@/lib/hilo-server";
import { createMatch } from "@/lib/repo";

/**
 * Create a Guess My Pick match.
 * Body: { config, names: { A, B? }, local? } → { code, tokens }
 * `local` = pass-and-play on one phone (both seats on this device).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const config = parseConfig(body?.config);
  if (!config) return Response.json({ error: "Invalid settings" }, { status: 400 });
  const local = body?.local === true;
  const A = cleanName(body?.names?.A);
  const B = local ? cleanName(body?.names?.B) : null;
  if (!A || (local && !B)) return Response.json({ error: "Enter the player names" }, { status: 400 });
  if (local && A.toLowerCase() === B?.toLowerCase()) {
    return Response.json({ error: "Use two different names" }, { status: 400 });
  }

  const tokens = { A: newToken(), B: local ? newToken() : null };
  const { pub, priv } = newMatch(config, { A, B }, local, tokens);
  const m = await createMatch("guess-my-pick", JSON.stringify(pub), JSON.stringify(priv));
  return Response.json({ code: m.code, tokens }, { status: 201 });
}
