"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GameState } from "@/games/truth-or-dare/state";
import { InviteSheet } from "@/components/InviteSheet";
import { fetchWithTimeout, go, useBusy } from "@/lib/net";
import type { RoomStatus } from "./useGameStore";

const GAME = "truth-or-dare";
const roomPath = (code: string) => `/games/${GAME}/room/${code}`;

/** Setup-screen panel: start an online room (with the current setup) or join one by code. */
export function RoomPanel({ setup }: { setup: Pick<GameState, "players" | "mode" | "picker"> }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useBusy();
  const [error, setError] = useState("");

  async function create() {
    setBusy(true);
    setError("");
    try {
      const res = await fetchWithTimeout("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game: GAME, state: setup }),
      });
      if (!res.ok) throw new Error();
      const { code } = await res.json();
      go(router, `${roomPath(code)}?invite=1`);
    } catch {
      setError("Couldn't create a room — are you online?");
      setBusy(false);
    }
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (c.length >= 4) go(router, roomPath(c));
  }

  return (
    <section className="flex flex-col gap-3 rounded-3xl border border-sky-300/20 bg-sky-400/5 p-4">
      <div>
        <h2 className="text-lg font-semibold">🌐 Play together online</h2>
        <p className="text-sm text-white/50">
          Create a room and share the QR code — everyone sees the same game on their own phone.
        </p>
      </div>
      <button
        onClick={create}
        disabled={busy}
        className="rounded-2xl bg-sky-500 py-3 font-bold text-white hover:bg-sky-400 disabled:opacity-50"
      >
        {busy ? "Creating…" : "Create a room"}
      </button>
      <form onSubmit={join} className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Room code"
          maxLength={8}
          autoCapitalize="characters"
          className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 font-mono tracking-[0.3em] outline-none focus:border-sky-400"
        />
        <button className="rounded-2xl border border-sky-300/40 px-5 font-semibold hover:bg-sky-400/10">
          Join
        </button>
      </form>
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </section>
  );
}

/** Room chip under the header: code, live status and the invite sheet. */
export function RoomBar({
  code,
  status,
  initiallyOpen = false,
}: {
  code: string;
  status: RoomStatus;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const dot =
    status === "live" ? "bg-emerald-400" : status === "missing" ? "bg-rose-500" : "bg-amber-400 animate-pulse";
  const label =
    status === "live" ? "Live" : status === "missing" ? "Not found" : status === "connecting" ? "Connecting" : "Reconnecting";

  return (
    <>
      <div className="-mt-4 flex items-center justify-center gap-2 text-sm short:-mt-1">
        <span className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5">
          <span className={`size-2 rounded-full ${dot}`} />
          <span className="text-white/60">{label}</span>
          <span className="font-mono font-bold tracking-[0.2em]">{code}</span>
        </span>
        <button
          onClick={() => setOpen(true)}
          className="rounded-full bg-sky-500/20 px-3 py-1.5 font-semibold text-sky-200 hover:bg-sky-500/30"
        >
          Invite 📲
        </button>
      </div>
      {open && (
        <InviteSheet
          path={roomPath(code)}
          code={code}
          title="Join my Truth or Dare room"
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
