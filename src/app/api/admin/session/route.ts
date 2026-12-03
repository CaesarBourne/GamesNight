import { cookies } from "next/headers";
import { ADMIN_COOKIE, adminToken, checkPassword, isAdmin } from "@/lib/auth";

export async function GET() {
  return Response.json({ admin: await isAdmin() });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (typeof body?.password !== "string" || !checkPassword(body.password)) {
    return Response.json({ error: "Wrong password" }, { status: 401 });
  }
  (await cookies()).set(ADMIN_COOKIE, adminToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return Response.json({ admin: true });
}

export async function DELETE() {
  (await cookies()).delete(ADMIN_COOKIE);
  return Response.json({ admin: false });
}
