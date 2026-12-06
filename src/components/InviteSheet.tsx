"use client";

import { useEffect, useState } from "react";
import { GAMES } from "@/games/registry";

/**
 * Draws a shareable PNG "invite card": title, the QR code and the join code.
 * Made in the browser (no server round trip) so sharing is instant.
 */
async function makeInviteImage(url: string, code: string, title: string): Promise<File> {
  const QR = (await import("qrcode")).default;
  const qr = document.createElement("canvas");
  await QR.toCanvas(qr, url, {
    width: 640,
    margin: 2,
    errorCorrectionLevel: "M",
    color: { dark: "#120a1f", light: "#ffffff" },
  });
  const W = 720;
  const H = 900;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#120a1f";
  g.textAlign = "center";
  g.font = "800 42px system-ui, -apple-system, sans-serif";
  g.fillText(title, W / 2, 72, W - 60);
  g.drawImage(qr, 40, 100, 640, 640);
  g.fillStyle = "#6b6280";
  g.font = "600 28px system-ui, -apple-system, sans-serif";
  g.fillText("Scan to join · or enter code", W / 2, 795);
  g.fillStyle = "#120a1f";
  g.font = "800 54px ui-monospace, Menlo, monospace";
  g.fillText(code.split("").join(" "), W / 2, 862);
  const blob = await new Promise<Blob>((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("png failed"))), "image/png"),
  );
  return new File([blob], `games-night-${code}.png`, { type: "image/png" });
}

function download(file: File) {
  const href = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = href;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}

/** Modal with a QR code + share link for joining a room/match at `path`. */
export function InviteSheet({
  path,
  code,
  title,
  onClose,
}: {
  path: string;
  code: string;
  title: string;
  onClose: () => void;
}) {
  const [image, setImage] = useState<File | null>(null);
  const [note, setNote] = useState("");

  const url = () => `${window.location.origin}${path}`;
  const message = () => `${title} 🎲 Code ${code}\n${url()}`;
  const game = GAMES.find((g) => path.startsWith(`/games/${g.slug}/`))?.name ?? "Games Night";

  // Pre-render the QR image as soon as the sheet opens: phones (Safari especially)
  // only allow the share sheet straight after a tap, with no slow work in between.
  useEffect(() => {
    let cancelled = false;
    makeInviteImage(`${window.location.origin}${path}`, code, game)
      .then((f) => !cancelled && setImage(f))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [path, code, game]);

  async function copyLink(done = "Link copied ✓") {
    try {
      await navigator.clipboard.writeText(url());
      setNote(done);
    } catch {
      setNote(url());
    }
  }

  /** Share the QR image together with the link (falls back to the link alone). */
  async function shareBoth() {
    setNote("");
    const withImage = image && navigator.canShare?.({ files: [image] });
    try {
      if (withImage) {
        await navigator.share({ files: [image], title, text: message() });
      } else if (navigator.share) {
        await navigator.share({ title, text: message(), url: url() });
      } else {
        if (image) download(image);
        await copyLink(image ? "QR image saved & link copied ✓" : "Link copied ✓");
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // user closed the share sheet
      // Some apps reject files — try the link on its own.
      await navigator.share?.({ title, text: message(), url: url() }).catch(() => copyLink());
    }
  }

  async function shareLink() {
    setNote("");
    if (navigator.share) {
      await navigator.share({ title, text: message(), url: url() }).catch(() => {});
      return;
    }
    await copyLink();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Invite players"
      onClick={onClose}
      className="shot-backdrop fixed inset-0 z-50 grid place-items-center bg-black/70 p-6 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-card-in flex w-full max-w-xs flex-col items-center gap-4 rounded-3xl border border-white/10 bg-[#1a1224] p-6 text-center"
      >
        <h2 className="text-xl font-black">Scan to join 📲</h2>
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny server-made SVG */}
        <img
          src={`/api/qr?path=${encodeURIComponent(path)}`}
          alt={`QR code to join ${code}`}
          className="aspect-square w-full rounded-2xl bg-white p-2"
        />
        <p className="text-sm text-white/60">
          or enter code <b className="font-mono tracking-[0.2em] text-white">{code}</b>
        </p>
        <button
          onClick={shareBoth}
          className="w-full rounded-2xl bg-sky-500 py-3 font-bold hover:bg-sky-400"
        >
          📤 Share QR code + link
        </button>
        <div className="grid w-full grid-cols-2 gap-2">
          <button
            onClick={shareLink}
            className="rounded-2xl border border-white/15 py-2.5 text-sm font-semibold hover:bg-white/10"
          >
            🔗 Link only
          </button>
          <button
            onClick={() => {
              if (!image) return;
              download(image);
              setNote("QR image saved ✓");
            }}
            disabled={!image}
            className="rounded-2xl border border-white/15 py-2.5 text-sm font-semibold hover:bg-white/10 disabled:opacity-40"
          >
            ⬇️ Save QR
          </button>
        </div>
        {note && <p className="break-all text-xs text-emerald-300">{note}</p>}
        <button onClick={onClose} className="text-sm text-white/50 hover:text-white">
          Done
        </button>
      </div>
    </div>
  );
}
