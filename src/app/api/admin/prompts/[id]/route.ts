import { isKind, isLevel } from "@/games/truth-or-dare/types";
import { isAdmin, unauthorized } from "@/lib/auth";
import { deletePrompt, updatePrompt } from "@/lib/repo";
import { cleanShort } from "@/lib/validate";

type Ctx = RouteContext<"/api/admin/prompts/[id]">;

async function parseId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function PATCH(req: Request, ctx: Ctx) {
  if (!(await isAdmin())) return unauthorized();
  const id = await parseId(ctx);
  if (!id) return Response.json({ error: "Bad id" }, { status: 400 });

  const body = await req.json().catch(() => ({}));
  const patch: Parameters<typeof updatePrompt>[1] = {};
  if (body.kind !== undefined) {
    if (!isKind(body.kind)) return Response.json({ error: "Invalid kind" }, { status: 400 });
    patch.kind = body.kind;
  }
  if (body.level !== undefined) {
    if (!isLevel(body.level)) return Response.json({ error: "Invalid level" }, { status: 400 });
    patch.level = body.level;
  }
  if (body.category !== undefined) patch.category = cleanShort(body.category, 40);
  if (body.emoji !== undefined) patch.emoji = cleanShort(body.emoji, 16);
  if (body.text !== undefined) {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 500) {
      return Response.json({ error: "Invalid text" }, { status: 400 });
    }
    patch.text = text;
  }

  const updated = await updatePrompt(id, patch);
  if (!updated) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ prompt: updated });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  if (!(await isAdmin())) return unauthorized();
  const id = await parseId(ctx);
  if (!id) return Response.json({ error: "Bad id" }, { status: 400 });
  if (!(await deletePrompt(id))) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
