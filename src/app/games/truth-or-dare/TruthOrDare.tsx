"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  backToSetup,
  closeShot,
  drawCard,
  letFateDecide,
  openShot,
  setMode,
  setPicker,
  setPlayers,
  spinNext,
  startGame,
  TURN_MS,
  turnOf,
  type GameState,
  type Mode,
} from "@/games/truth-or-dare/state";
import type { Kind, Prompt } from "@/games/truth-or-dare/types";
import { PushToggle } from "@/components/PushToggle";
import { SoundToggle } from "@/components/SoundToggle";
import { fetchWithLocalCache } from "@/lib/local-cache";
import { sfx } from "@/lib/sfx";
import { alertTurn } from "@/lib/turn-alert";
import { Hourglass } from "./Hourglass";
import { PlayerWheel, makeBurst, type Burst } from "./PlayerWheel";
import {
  BottlePicker,
  CarouselPicker,
  DicePicker,
  PICKERS,
  PICKER_MS,
  type Pick,
} from "./Pickers";
import { PromptCard } from "./PromptCard";
import { RoomBar, RoomPanel } from "./Rooms";
import { ShotOverlay } from "./ShotOverlay";
import { useGameStore, type Transition } from "./useGameStore";
import { useSpin } from "./useSpin";

const GAME = "truth-or-dare";

const MODES: { id: Mode; label: string; emoji: string; desc: string }[] = [
  { id: "normal", label: "Normal", emoji: "😇", desc: "Flirty & fun" },
  { id: "hot", label: "Hot", emoji: "🔥", desc: "Spicy, for couples" },
  { id: "mixed", label: "Mixed", emoji: "🎲", desc: "A bit of both" },
];

const KINDS: Kind[] = ["truth", "dare"];

/**
 * Truth or Dare. `room` = online room code (state shared via the database);
 * without it the game runs on this device only.
 */
export function TruthOrDare({ room = null, invite = false }: { room?: string | null; invite?: boolean }) {
  const [prompts, setPrompts] = useState<Prompt[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [nameInput, setNameInput] = useState("");

  // Local-only animation state (each phone plays animations itself).
  const wheel = useSpin();
  const kindSpin = useSpin();
  const [landed, setLanded] = useState<number | null>(null); // spin id the picker has landed on
  const [kindDone, setKindDone] = useState<number | null>(null); // kindSpin id that finished
  const [pick, setPick] = useState<Pick>({ target: 0, id: 0 });
  const [burst, setBurst] = useState<Burst | null>(null);
  const [expired, setExpired] = useState<number | null>(null); // card id whose time ran out
  const pickTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const heardCard = useRef<number | null>(null); // last card whose reveal sound played
  const nowRef = useRef<() => number>(Date.now); // shared clock, set once the store exists

  function clearPickTimers() {
    pickTimers.current.forEach(clearTimeout);
    pickTimers.current = [];
  }

  /** Start the right animations (and sounds) whenever the shared state moves on. */
  const onTransition: Transition = (prev, next, remote) => {
    const initial = prev === null;
    if (initial) heardCard.current = next.card?.id ?? null; // joining: don't replay sounds

    if (!initial && next.phase === "play" && prev.phase === "play") {
      // Pass (before time ran out) → failure buzzer. A timeout plays the alarm from the hourglass.
      if (next.card && next.shot?.cardId === next.card.id && prev.shot?.cardId !== next.card.id) {
        if (nowRef.current() < next.card.deadline - 1000) sfx.fail();
      }
      // Turn finished: "Done" → success, shot taken → clink.
      if (next.spin?.id !== prev.spin?.id && prev.card) {
        if (prev.shot) sfx.clink();
        else sfx.success();
      }
    }

    if (next.spin && next.spin.id !== prev?.spin?.id) {
      const { id, target } = next.spin;
      const n = next.players.length;
      setBurst(null);
      kindSpin.reset();
      clearPickTimers();
      if (initial || n < 1) {
        // Joining mid-game: show where things are, no replay.
        setLanded(id);
        setPick({ target, id: 1 });
      } else {
        setLanded(null);
        const land = () => {
          setLanded(id);
          setBurst(makeBurst());
          // Another phone moved the game on: ring loudly so whoever was waiting looks up.
          if (remote) alertTurn("🔔 Next turn!");
          else sfx.ding();
        };
        if (next.picker === "wheel") {
          wheel.spin(n, target, land);
        } else {
          // 3D pickers are CSS transitions: render the resting pose, then move.
          wheel.reset();
          pickTimers.current.push(setTimeout(() => setPick((p) => ({ target, id: p.id + 1 })), 60));
          pickTimers.current.push(setTimeout(land, 60 + PICKER_MS[next.picker] + 250));
        }
      }
    }

    if (next.kindSpin && next.kindSpin.id !== prev?.kindSpin?.id) {
      const { id, target } = next.kindSpin;
      if (initial) setKindDone(id);
      else kindSpin.spin(2, target, () => setKindDone(id), 12);
    }

    if (next.phase === "setup" && prev?.phase === "play") {
      wheel.reset();
      kindSpin.reset();
      clearPickTimers();
    }
  };

  const { state, status, update, now } = useGameStore(room, onTransition);
  useEffect(() => {
    nowRef.current = now;
  }, [now]);

  // Swoosh when a new truth/dare card flips in (after any "let fate decide" spin).
  const revealId =
    state?.phase === "play" && state.card && (state.card.viaSpin === null || (kindDone ?? -1) >= state.card.viaSpin)
      ? state.card.id
      : null;
  useEffect(() => {
    if (revealId === null || revealId === heardCard.current) return;
    heardCard.current = revealId;
    sfx.reveal();
  }, [revealId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const p = await fetchWithLocalCache<{ prompts: Prompt[] }>(`/api/prompts/${GAME}`, `prompts:${GAME}`);
      if (cancelled) return;
      setPrompts(p.data?.prompts ?? []);
      setOffline(p.offline);
    })();
    const timers = pickTimers;
    return () => {
      cancelled = true;
      timers.current.forEach(clearTimeout);
    };
  }, []);

  const counts = useMemo(() => {
    const c = { normal: 0, hot: 0, mixed: 0 };
    for (const p of prompts ?? []) {
      c[p.level]++;
      c.mixed++;
    }
    return c;
  }, [prompts]);

  const roomBar = room ? <RoomBar code={room} status={status} initiallyOpen={invite} /> : null;

  if (room && status === "missing") {
    return (
      <Shell>
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-5xl">🚪</p>
          <p className="text-lg font-semibold">
            Room <span className="font-mono tracking-[0.2em]">{room}</span> was closed or doesn&apos;t exist.
          </p>
          <Link href={`/games/${GAME}`} className="rounded-2xl bg-white px-5 py-3 font-bold text-black">
            Back to the game
          </Link>
        </div>
      </Shell>
    );
  }

  if (prompts === null || state === null) {
    return (
      <Shell>
        {roomBar}
        <p className="m-auto animate-pulse text-white/60">
          {room ? "Joining the room…" : "Shuffling cards…"}
        </p>
      </Shell>
    );
  }

  const s: GameState = state;
  const players = s.players;

  /* ── setup ─────────────────────────────────────────── */

  if (s.phase === "setup") {
    function addPlayer() {
      const name = nameInput.trim().slice(0, 40);
      if (!name) return;
      update((st) => (st.players.includes(name) ? st : setPlayers(st, [...st.players, name])));
      setNameInput("");
    }

    return (
      <Shell offline={offline}>
        {roomBar}
        {room && <PushToggle game="room" code={room} />}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Who&apos;s playing?</h2>
          {room && (
            <p className="-mt-2 text-sm text-white/50">
              Names are saved to this room — anyone who joins sees them.
            </p>
          )}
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
            <button className="rounded-2xl bg-rose-600 px-5 font-semibold hover:bg-rose-500">Add</button>
          </form>
          {players.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {players.map((p) => (
                <li key={p} className="flex items-center gap-2 rounded-full bg-white/10 py-1.5 pl-4 pr-1.5">
                  {p}
                  <button
                    aria-label={`Remove ${p}`}
                    onClick={() => update((st) => setPlayers(st, st.players.filter((x) => x !== p)))}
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
                onClick={() => update((st) => setMode(st, m.id))}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-4 transition ${
                  s.mode === m.id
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
                onClick={() => update((st) => setPicker(st, p.id))}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-3 text-xs font-semibold transition ${
                  s.picker === p.id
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

        {!room && <RoomPanel setup={{ players, mode: s.mode, picker: s.picker }} />}

        <button
          onClick={() => update((st) => (st.players.length < 2 ? st : startGame(st)))}
          disabled={players.length < 2}
          className="mt-auto rounded-2xl bg-gradient-to-r from-violet-600 to-rose-600 py-4 text-lg font-bold shadow-lg shadow-rose-900/40 transition enabled:hover:brightness-110 disabled:opacity-40"
        >
          {players.length < 2 ? "Add at least 2 players" : room ? "Start game for everyone 🎲" : "Start game 🎲"}
        </button>
        {room && (
          <Link href={`/games/${GAME}`} className="-mt-4 text-center text-sm text-white/40 hover:text-white/70">
            Leave room
          </Link>
        )}
      </Shell>
    );
  }

  /* ── play ──────────────────────────────────────────── */

  const turn = turnOf(s);
  const player = turn !== null ? (players[turn] ?? "") : "";
  const card = s.card;
  const showCard = card !== null && (card.viaSpin === null || (kindDone ?? -1) >= card.viaSpin);
  const stage = showCard ? "card" : s.spin && landed === s.spin.id ? "choose" : "wheel";
  const prompt = card?.promptId != null ? (prompts.find((p) => p.id === card.promptId) ?? null) : null;
  const shotOpen = showCard && card !== null && s.shot?.cardId === card.id;
  const timeUp = card !== null && expired === card.id;

  const choosing = kindSpin.spinning || (card !== null && !showCard);

  return (
    <Shell
      offline={offline}
      action={
        <button
          onClick={() => update(backToSetup)}
          className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/70 hover:bg-white/10"
        >
          Setup
        </button>
      }
    >
      {roomBar ?? (
        <p className="-mt-4 text-center text-xs uppercase tracking-[0.3em] text-white/40 short:hidden">
          {MODES.find((m) => m.id === s.mode)?.emoji} {s.mode} mode
        </p>
      )}
      {room && <PushToggle game="room" code={room} />}

      {stage !== "card" ? (
        <div className="flex flex-1 flex-col justify-center gap-8 short:flex-row short:items-center short:gap-6 short:[&>*]:flex-1 short:[&>*:first-child]:max-w-[68dvh]">
          {s.picker === "wheel" ? (
            <PlayerWheel
              players={players}
              active={wheel.active}
              winner={stage === "choose" ? turn : null}
              spinning={wheel.spinning}
              burst={burst}
            />
          ) : (
            (() => {
              const P = s.picker === "dice" ? DicePicker : s.picker === "bottle" ? BottlePicker : CarouselPicker;
              return <P players={players} pick={pick} winner={stage === "choose" ? turn : null} burst={burst} />;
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
                      disabled={choosing}
                      onClick={() => update((st) => (st.card ? st : drawCard(st, prompts, k, now())))}
                      className={`rounded-3xl py-7 text-2xl font-black uppercase tracking-widest shadow-xl transition active:scale-95 ${
                        k === "truth"
                          ? "bg-gradient-to-br from-rose-500 to-red-700 shadow-red-900/40"
                          : "bg-gradient-to-br from-emerald-500 to-green-700 shadow-green-900/40"
                      } ${
                        kindSpin.spinning ? (lit ? "scale-105 ring-4 ring-white" : "scale-95 opacity-40") : "hover:scale-[1.02]"
                      }`}
                    >
                      {k === "truth" ? "🤫 Truth" : "😈 Dare"}
                    </button>
                  );
                })}
              </div>
              <button
                onClick={() => update((st) => (st.card ? st : letFateDecide(st, prompts, now())))}
                disabled={choosing}
                className="rounded-2xl border border-white/15 py-3 text-white/80 hover:bg-white/10 disabled:opacity-50"
              >
                {choosing ? "Spinning…" : "🎲 Let fate decide"}
              </button>
            </div>
          ) : (
            <p className="text-center text-sm uppercase tracking-[0.3em] text-white/50">Who&apos;s next…</p>
          )}
        </div>
      ) : (
        card && (
          <div className="flex flex-1 flex-col justify-center gap-5 short:flex-row short:items-center short:gap-6">
            <PromptCard
              kind={card.kind}
              prompt={prompt}
              text={prompt?.text ?? ""}
              player={player}
              asker={card.asker}
              drawId={card.id}
            />
            <div className="mx-auto grid w-full max-w-[25rem] grid-cols-[auto_1fr_1.6fr] gap-3 short:max-w-[15rem] short:grid-cols-[auto_1fr]">
              <Hourglass
                key={card.id}
                deadline={card.deadline}
                total={TURN_MS}
                now={now}
                paused={shotOpen}
                onExpire={() => {
                  // Only alarm when it runs out live (not when re-joining a stale card or mid-shot).
                  if (!shotOpen && now() - card.deadline < 2000) sfx.alarm();
                  setExpired(card.id);
                  update((st) => (st.card?.id === card.id ? openShot(st) : st));
                }}
              />
              <button
                onClick={() => update(openShot)}
                className="rounded-2xl border border-amber-300/40 bg-amber-400/10 py-4 font-semibold text-amber-200 hover:bg-amber-400/20"
              >
                🥃 Pass
              </button>
              <button
                onClick={() => update(spinNext)}
                className="rounded-2xl bg-white py-4 font-bold text-black hover:bg-white/90 short:col-span-2"
              >
                Done · Spin next 🎲
              </button>
            </div>
            {shotOpen && (
              <ShotOverlay
                key={card.id}
                player={player}
                timeUp={timeUp}
                onCancel={timeUp ? undefined : () => update(closeShot)}
                onTaken={() => update((st) => (st.card?.id === card.id ? spinNext(st) : st))}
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
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-1 flex-col gap-8 overflow-x-hidden px-5 short:max-w-3xl short:gap-3 short:pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="text-white/60 hover:text-white">
          ← Games
        </Link>
        <h1 className="text-lg font-bold">🎲 Truth or Dare</h1>
        <div className="flex items-center gap-2">
          <SoundToggle />
          {action}
        </div>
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
