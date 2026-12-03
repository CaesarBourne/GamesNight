import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "gn_admin";

function adminPassword() {
  return process.env.ADMIN_PASSWORD || "gamesnight";
}

/** Cookie value derived from the password — changing the password logs everyone out. */
export function adminToken() {
  return createHmac("sha256", adminPassword()).update("gamesnight-admin").digest("hex");
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function checkPassword(input: string) {
  return safeEqual(input, adminPassword());
}

export async function isAdmin() {
  const value = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!value && safeEqual(value, adminToken());
}

export function unauthorized() {
  return Response.json({ error: "Unauthorized" }, { status: 401 });
}
