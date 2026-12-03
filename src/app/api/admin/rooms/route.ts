import { connection } from "next/server";
import { isAdmin, unauthorized } from "@/lib/auth";
import { deleteIdleRooms, listRooms } from "@/lib/repo";

export async function GET() {
  await connection();
  if (!(await isAdmin())) return unauthorized();
  return Response.json({ rooms: await listRooms() });
}

/** DELETE /api/admin/rooms?idleDays=7 — clear out rooms nobody has used for a while. */
export async function DELETE(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  const days = Number(new URL(req.url).searchParams.get("idleDays"));
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return Response.json({ error: "idleDays must be 1–365" }, { status: 400 });
  }
  return Response.json({ deleted: await deleteIdleRooms(days) });
}
