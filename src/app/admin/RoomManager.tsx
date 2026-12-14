"use client";

import { useCallback, useEffect, useState } from "react";

type RoomSummary = {
  code: string;
  game: string;
  href: string;
  players: string[];
  phase: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

function ago(isoTime: string, now: number) {
  const s = Math.max(0, (now - new Date(isoTime).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

const ACTIVE_MS = 2 * 60 * 1000;

/** Admin view of online rooms: who's in them, when they were last used, delete. */
export function RoomManager() {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [loadedAt, setLoadedAt] = useState(0); // "now" for the ages shown
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [idleDays, setIdleDays] = useState(7);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/rooms", { cache: "no-store" });
      if (!res.ok) throw new Error(`Couldn't load rooms (${res.status})`);
      setRooms((await res.json()).rooms);
      setLoadedAt(Date.now());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/rooms", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Couldn't load rooms (${r.status})`))))
      .then((b) => {
        if (cancelled) return;
        setRooms(b.rooms);
        setLoadedAt(Date.now());
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  async function remove(code: string) {
    if (!confirm(`Delete room ${code}? Anyone still in it will be told the room is gone.`)) return;
    const res = await fetch(`/api/admin/rooms/${code}`, { method: "DELETE" });
    if (res.ok || res.status === 404) {
      setRooms((rs) => rs?.filter((r) => r.code !== code) ?? null);
      setNotice(`Deleted room ${code}.`);
    } else setError(`Couldn't delete ${code} (${res.status})`);
  }

  async function clearIdle() {
    if (!confirm(`Delete every room nobody has used in the last ${idleDays} days?`)) return;
    const res = await fetch(`/api/admin/rooms?idleDays=${idleDays}`, { method: "DELETE" });
    if (!res.ok) return setError(`Cleanup failed (${res.status})`);
    const { deleted } = await res.json();
    setNotice(`Deleted ${deleted} idle room${deleted === 1 ? "" : "s"}.`);
    load();
  }

  const isLive = (r: RoomSummary) => loadedAt - new Date(r.updatedAt).getTime() < ACTIVE_MS;
  const active = rooms?.filter(isLive).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      <section className="grid grid-cols-2 gap-2 text-center">
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-2xl font-bold">{rooms?.length ?? "–"}</div>
          <div className="text-xs text-white/50">rooms</div>
        </div>
        <div className="rounded-xl bg-white/5 p-3">
          <div className="text-2xl font-bold text-emerald-300">{rooms ? active : "–"}</div>
          <div className="text-xs text-white/50">active in the last 2 min</div>
        </div>
      </section>

      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm">
        <span className="text-white/70">Delete rooms idle for</span>
        <select
          value={idleDays}
          onChange={(e) => setIdleDays(Number(e.target.value))}
          className="rounded-lg border border-white/15 bg-[#1a1224] px-2 py-1"
        >
          {[1, 3, 7, 14, 30].map((d) => (
            <option key={d} value={d}>
              {d} day{d === 1 ? "" : "s"}
            </option>
          ))}
        </select>
        <button onClick={clearIdle} className="rounded-lg bg-rose-600 px-3 py-1 font-semibold hover:bg-rose-500">
          Clean up
        </button>
        <button onClick={load} className="ml-auto rounded-lg border border-white/15 px-3 py-1 hover:bg-white/10">
          ↻ Refresh
        </button>
      </section>

      {error && <p className="text-sm text-rose-400">{error}</p>}
      {notice && <p className="text-sm text-emerald-300">{notice}</p>}

      {rooms === null ? (
        <p className="animate-pulse text-white/60">Loading rooms…</p>
      ) : rooms.length === 0 ? (
        <p className="py-8 text-center text-white/50">No rooms yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rooms.map((r) => {
            const live = isLive(r);
            return (
              <li
                key={r.code}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-white/10 bg-white/5 p-3"
              >
                <a
                  href={r.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono font-bold tracking-[0.2em] text-sky-300 hover:underline"
                  title="Open this room"
                >
                  {r.code}
                </a>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    live ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/50"
                  }`}
                >
                  {live ? "active" : r.phase === "play" ? "in game" : r.phase}
                </span>
                <span className="text-xs text-white/50">
                  {r.game === "higher-or-lower" ? "⚡ " : r.game === "guess-my-pick" ? "🔮 " : "🎲 "}last used {ago(r.updatedAt, loadedAt)} · created {ago(r.createdAt, loadedAt)}
                </span>
                <button
                  onClick={() => remove(r.code)}
                  className="ml-auto rounded-lg px-2 py-1 text-sm text-rose-300 hover:bg-rose-500/20"
                >
                  Delete
                </button>
                <p className="w-full text-sm text-white/80">
                  {r.players.length ? r.players.join(", ") : <i className="text-white/40">no players yet</i>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
