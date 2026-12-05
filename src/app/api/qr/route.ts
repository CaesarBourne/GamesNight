import QRCode from "qrcode";

// Only join links for game rooms/matches on this site.
const JOIN_PATH = /^\/games\/[a-z0-9-]+\/(room|m)\/[A-Z0-9]{4,8}$/;

/** GET /api/qr?path=/games/<game>/room/<CODE> → SVG QR code of the full join URL. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const path = url.searchParams.get("path") ?? "";
  if (!JOIN_PATH.test(path)) return new Response("Bad path", { status: 400 });
  const svg = await QRCode.toString(`${url.origin}${path}`, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#120a1f", light: "#ffffff" },
  });
  return new Response(svg, {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" },
  });
}
