import { isAdmin, unauthorized } from "@/lib/auth";
import { deleteRoom } from "@/lib/repo";
import { cleanCode } from "@/lib/room";

export async function DELETE(_req: Request, ctx: RouteContext<"/api/admin/rooms/[code]">) {
  if (!(await isAdmin())) return unauthorized();
  const code = cleanCode((await ctx.params).code);
  if (!code || !(await deleteRoom(code))) return Response.json({ error: "Not found" }, { status: 404 });
  return new Response(null, { status: 204 });
}
