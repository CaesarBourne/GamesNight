"use client";

import { useState } from "react";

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
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = `${window.location.origin}${path}`;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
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
        <button onClick={share} className="w-full rounded-2xl bg-sky-500 py-3 font-bold hover:bg-sky-400">
          {copied ? "Link copied ✓" : "Share link"}
        </button>
        <button onClick={onClose} className="text-sm text-white/50 hover:text-white">
          Done
        </button>
      </div>
    </div>
  );
}
