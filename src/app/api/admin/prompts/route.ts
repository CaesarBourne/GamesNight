import { getGame } from "@/games/registry";
import { isKind, isLevel } from "@/games/truth-or-dare/types";
import { isAdmin, unauthorized } from "@/lib/auth";
import { addPrompts } from "@/lib/repo";
import { cleanShort } from "@/lib/validate";

/**
 * Body: { game, kind, level, category?, emoji?, texts: string[] }
 * — lets the admin paste many cards at once.
 */
export async function POST(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  const body = await req.json().catch(() => null);
  const { game, kind, level, texts } = body ?? {};

  if (typeof game !== "string" || !getGame(game)) {
    return Response.json({ error: "Unknown game" }, { status: 400 });
  }
  if (!isKind(kind) || !isLevel(level)) {
    return Response.json({ error: "Invalid kind or level" }, { status: 400 });
  }
  const clean = (Array.isArray(texts) ? texts : [])
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && t.length <= 500);
  if (clean.length === 0) {
    return Response.json({ error: "Nothing to add" }, { status: 400 });
  }

  const prompts = await addPrompts(
    game,
    {
      kind,
      level,
      category: cleanShort(body.category, 40),
      emoji: cleanShort(body.emoji, 16),
    },
    clean,
  );
  return Response.json({ prompts }, { status: 201 });
}
