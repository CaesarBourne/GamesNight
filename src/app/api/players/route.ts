import { connection } from "next/server";
import { listPlayers, savePlayers } from "@/lib/repo";

export async function GET() {
  await connection();
  return Response.json({ players: await listPlayers() });
}

export async function PUT(req: Request) {
  const body = await req.json().catch(() => null);
  const raw: unknown = body?.players;
  if (!Array.isArray(raw)) {
    return Response.json({ error: "players must be an array" }, { status: 400 });
  }
  const names = raw
    .filter((n): n is string => typeof n === "string")
    .map((n) => n.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 20);
  await savePlayers(names);
  return Response.json({ players: names });
}
