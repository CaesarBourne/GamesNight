"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Kind, Level, Prompt } from "@/games/truth-or-dare/types";
import { fetchWithLocalCache, readLocal, writeLocal } from "@/lib/local-cache";
import { PlayerWheel, makeBurst, type Burst } from "./PlayerWheel";
import {
  BottlePicker,
  CarouselPicker,
  DicePicker,
  PICKERS,
  PICKER_MS,
  type Pick,
  type PickerStyle,
} from "./Pickers";
import { PromptCard } from "./PromptCard";
import { ShotOverlay } from "./ShotOverlay";
import { useSpin } from "./useSpin";

const GAME = "truth-or-dare";
type Mode = Level | "mixed";
type Stage = "wheel" | "choose" | "card";
type Current = { kind: Kind; prompt: Prompt | null; text: string; asker: string };

const MODES: { id: Mode; label: string; emoji: string; desc: string }[] = [
  { id: "normal", label: "Normal", emoji: "😇", desc: "Flirty & fun" },
  { id: "hot", label: "Hot", emoji: "🔥", desc: "Spicy, for couples" },
  { id: "mixed", label: "Mixed", emoji: "🎲", desc: "A bit of both" },
];

const KINDS: Kind[] = ["truth", "dare"];
const randomInt = (n: number) => Math.floor(Math.random() * n);

export function TruthOrDare() {
  const [prompts, setPrompts] = useState<Prompt[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [players, setPlayers] = useState<string[]>([]);
  const [nameInput, setNameInput] = useState("");
  const [mode, setMode] = useState<Mode>("normal");
  const [phase, setPhase] = useState<"setup" | "play">("setup");

  const [stage, setStage] = useState<Stage>("wheel");
  const [turn, setTurn] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [burst, setBurst] = useState<Burst | null>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const [drawId, setDrawId] = useState(0);
  const [used, setUsed] = useState<number[]>([]);
  const [shot, setShot] = useState(false);
  const [picker, setPicker] = useState<PickerStyle>("wheel");
  const [pick, setPick] = useState<Pick>({ target: 0, id: 0 });
  const [picking, setPicking] = useState(false);
  const pickTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const wheel = useSpin();
  const kindSpin = useSpin();

  // Load prompts (network first, local fallback for offline play). Player names
  // are private to this browser — they live only in localStorage.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const p = await fetchWithLocalCache<{ prompts: Prompt[] }>(
        `/api/prompts/${GAME}`,
        `prompts:${GAME}`,
      );
      if (cancelled) return;
      setPrompts(p.data?.prompts ?? []);
      setOffline(p.offline);
      setPlayers(readLocal<{ players: string[] }>("players")?.players ?? []);
      const savedPicker = readLocal<PickerStyle>("picker");
      if (savedPicker && PICKERS.some((p) => p.id === savedPicker)) setPicker(savedPicker);
      const savedMode = readLocal<Mode>(`mode:${GAME}`);
      if (savedMode) setMode(savedMode);
    })();
    const timers = pickTimers;
    return () => {
      cancelled = true;
      timers.current.forEach(clearTimeout);
    };
  }, []);

  function cancelPick() {
    pickTimers.current.forEach(clearTimeout);
    pickTimers.current = [];
    setPicking(false);
  }

  const counts = useMemo(() => {
    const c = { normal: 0, hot: 0, mixed: 0 };
    for (const p of prompts ?? []) {
      c[p.level]++;
      c.mixed++;
    }
    return c;
  }, [prompts]);

  function addPlayer() {
    const name = nameInput.trim().slice(0, 40);
    if (!name || players.includes(name)) return;
    updatePlayers([...players, name]);
    setNameInput("");
  }

  /** Players are saved on this device only, never sent to the server. */
  function updatePlayers(next: string[]) {
    setPlayers(next);
    writeLocal("players", { players: next });
  }

  /** Spin the wheel and land on a random player (never the same one 3× in a row). */
  function spinPlayer() {
    setStage("wheel");
    setTurn(null);
    setCurrent(null);
    setBurst(null);
    kindSpin.reset();

    let target = randomInt(players.length);
    const [a, b] = history.slice(-2);
    if (players.length > 1 && a === b && a === target) {
      target = (target + 1 + randomInt(players.length - 1)) % players.length;
    }
    const land = () => {
      setTurn(target);
      setHistory((h) => [...h.slice(-5), target]);
      setBurst(makeBurst());
      setStage("choose");
    };
    if (picker === "wheel") {
      wheel.spin(players.length, target, land);
      return;
    }
    // 3D pickers animate via CSS transitions, so let the picker render in its
    // resting pose first, then move it to the new target.
    cancelPick();
    setPicking(true);
    const t = pickTimers.current;
    t.push(setTimeout(() => setPick((p) => ({ target, id: p.id + 1 })), 60));
    t.push(
      setTimeout(() => {
        setPicking(false);
        land();
      }, 60 + PICKER_MS[picker] + 250),
    );
  }

  function start() {
    writeLocal(`mode:${GAME}`, mode);
    writeLocal("picker", picker);
    setHistory([]);
    setPhase("play");
    spinPlayer();
  }

  function draw(kind: Kind, player: number) {
    const pool = (prompts ?? []).filter(
      (p) => p.kind === kind && (mode === "mixed" || p.level === mode),
    );
    const others = players.filter((_, i) => i !== player);
    const asker = others.length ? others[randomInt(others.length)] : "Your partner";
    setDrawId((d) => d + 1);
    setStage("card");

    if (pool.length === 0) {
      setCurrent({ kind, prompt: null, text: "", asker });
      return;
    }
    const lastId = current?.prompt?.id;
    let nextUsed = used;
    let available = pool.filter((p) => !used.includes(p.id) && p.id !== lastId);
    if (available.length === 0) {
      // Every card in this pile has been seen — reshuffle it.
      const poolIds = new Set(pool.map((p) => p.id));
      nextUsed = used.filter((id) => !poolIds.has(id));
      available = pool.length > 1 ? pool.filter((p) => p.id !== lastId) : pool;
    }
    const prompt = available[randomInt(available.length)];
    setUsed([...nextUsed, prompt.id]);
    setCurrent({ kind, prompt, text: prompt.text.replaceAll("{player}", asker), asker });
  }

  /** "Spin for it": flicker between Truth and Dare, then draw whichever it lands on. */
  function spinKind() {
    if (turn === null) return;
    const player = turn;
    const target = randomInt(2);
    kindSpin.spin(2, target, () => draw(KINDS[target], player), 12);
  }

  if (prompts === null) {
    return (
      <Shell>
        <p className="m-auto animate-pulse text-white/60">Shuffling cards…</p>
      </Shell>
    );
  }

  if (phase === "setup") {
    return (
      <Shell offline={offline}>
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Who&apos;s playing?</h2>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addPlayer();
            }}
          >
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Player name"
              maxLength={40}
              className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 outline-none focus:border-rose-400"
            />
            <button className="rounded-2xl bg-rose-600 px-5 font-semibold hover:bg-rose-500">
              Add
            </button>
          </form>
          {players.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {players.map((p) => (
                <li
                  key={p}
                  className="flex items-center gap-2 rounded-full bg-white/10 py-1.5 pl-4 pr-1.5"
                >
                  {p}
                  <button
                    aria-label={`Remove ${p}`}
                    onClick={() => updatePlayers(players.filter((x) => x !== p))}
                    className="grid size-6 place-items-center rounded-full bg-white/10 text-xs hover:bg-rose-500"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Choose the vibe</h2>
          <div className="grid grid-cols-3 gap-3">
            {MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id)}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-4 transition ${
                  mode === m.id
                    ? m.id === "hot"
                      ? "border-rose-400 bg-rose-500/20"
                      : "border-violet-400 bg-violet-500/20"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span className="text-3xl">{m.emoji}</span>
                <span className="font-semibold">{m.label}</span>
                <span className="text-center text-xs text-white/50">{m.desc}</span>
                <span className="text-xs text-white/40">{counts[m.id]} cards</span>
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Pick who&apos;s next with</h2>
          <div className="grid grid-cols-4 gap-2">
            {PICKERS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPicker(p.id)}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 text-xs font-semibold transition ${
                  picker === p.id
                    ? "border-amber-300 bg-amber-400/15"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
              >
                <span className="text-2xl">{p.emoji}</span>
                {p.label}
              </button>
            ))}
          </div>
        </section>

        <button
          onClick={start}
          disabled={players.length < 2}
          className="mt-auto rounded-2xl bg-gradient-to-r from-violet-600 to-rose-600 py-4 text-lg font-bold shadow-lg shadow-rose-900/40 transition enabled:hover:brightness-110 disabled:opacity-40"
        >
          {players.length < 2 ? "Add at least 2 players" : "Start game 🎲"}
        </button>
      </Shell>
    );
  }

  const player = turn !== null ? players[turn] : "";

  return (
    <Shell
      offline={offline}
      action={
        <button
          onClick={() => {
            wheel.reset();
            cancelPick();
            kindSpin.reset();
            setPhase("setup");
          }}
          className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/70 hover:bg-white/10"
        >
          Setup
        </button>
      }
    >
      <p className="-mt-4 text-center text-xs uppercase tracking-[0.3em] text-white/40">
        {MODES.find((m) => m.id === mode)?.emoji} {mode} mode
      </p>

      {stage !== "card" ? (
        <div className="flex flex-1 flex-col justify-center gap-8">
          {picker === "wheel" ? (
            <PlayerWheel
              players={players}
              active={wheel.active}
              winner={stage === "choose" ? turn : null}
              spinning={wheel.spinning}
              burst={burst}
            />
          ) : (
            (() => {
              const P =
                picker === "dice" ? DicePicker : picker === "bottle" ? BottlePicker : CarouselPicker;
              return (
                <P
                  players={players}
                  pick={pick}
                  winner={stage === "choose" && !picking ? turn : null}
                  burst={burst}
                />
              );
            })()
          )}

          {stage === "choose" && turn !== null ? (
            <div className="animate-card-in grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                {KINDS.map((k, i) => {
                  const lit = kindSpin.active === i;
                  return (
                    <button
                      key={k}
                      disabled={kindSpin.spinning}
                      onClick={() => draw(k, turn)}
                      className={`rounded-3xl py-7 text-2xl font-black uppercase tracking-widest shadow-xl transition active:scale-95 ${
                        k === "truth"
                          ? "bg-gradient-to-br from-rose-500 to-red-700 shadow-red-900/40"
                          : "bg-gradient-to-br from-emerald-500 to-green-700 shadow-green-900/40"
                      } ${
                        kindSpin.spinning
                          ? lit
                            ? "scale-105 ring-4 ring-white"
                            : "scale-95 opacity-40"
                          : "hover:scale-[1.02]"
                      }`}
                    >
                      {k === "truth" ? "🤫 Truth" : "😈 Dare"}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={spinKind}
                disabled={kindSpin.spinning}
                className="rounded-2xl border border-white/15 py-3 text-white/80 hover:bg-white/10 disabled:opacity-50"
              >
                {kindSpin.spinning ? "Spinning…" : "🎲 Let fate decide"}
              </button>
            </div>
          ) : (
            <p className="text-center text-sm uppercase tracking-[0.3em] text-white/50">
              Who&apos;s next…
            </p>
          )}
        </div>
      ) : (
        current && (
          <div className="flex flex-1 flex-col justify-center gap-5">
            <PromptCard
              kind={current.kind}
              prompt={current.prompt}
              text={current.text}
              player={player}
              asker={current.asker}
              drawId={drawId}
            />
            <div className="mx-auto grid w-full max-w-[25rem] grid-cols-[1fr_1.6fr] gap-3">
              <button
                onClick={() => setShot(true)}
                className="rounded-2xl border border-amber-300/40 bg-amber-400/10 py-4 font-semibold text-amber-200 hover:bg-amber-400/20"
              >
                🥃 Pass
              </button>
              <button
                onClick={spinPlayer}
                className="rounded-2xl bg-white py-4 font-bold text-black hover:bg-white/90"
              >
                Done · Spin next 🎲
              </button>
            </div>
            {shot && (
              <ShotOverlay
                player={player}
                onCancel={() => setShot(false)}
                onTaken={() => {
                  setShot(false);
                  spinPlayer();
                }}
              />
            )}
          </div>
        )
      )}
    </Shell>
  );
}

function Shell({
  children,
  offline,
  action,
}: {
  children: React.ReactNode;
  offline?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-1 flex-col gap-8 overflow-x-hidden px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="text-white/60 hover:text-white">
          ← Games
        </Link>
        <h1 className="text-lg font-bold">🎲 Truth or Dare</h1>
        {action ?? <span className="w-16" />}
      </header>
      {offline && (
        <p className="rounded-xl bg-amber-500/15 px-4 py-2 text-center text-sm text-amber-200">
          Offline — playing with saved cards.
        </p>
      )}
      {children}
    </main>
  );
}
