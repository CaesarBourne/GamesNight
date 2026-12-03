import QRCode from "qrcode";
import { getRoom } from "@/lib/repo";
import { cleanCode } from "@/lib/room";

/** QR code (SVG) that opens the room's join link on another phone. */
export async function GET(req: Request, ctx: RouteContext<"/api/rooms/[code]/qr">) {
  const code = cleanCode((await ctx.params).code);
  const room = code && (await getRoom(code));
  if (!room) return new Response("Room not found", { status: 404 });

  const url = `${new URL(req.url).origin}/games/${room.game}/room/${room.code}`;
  const svg = await QRCode.toString(url, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#120a1f", light: "#ffffff" },
  });
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
  });
}
