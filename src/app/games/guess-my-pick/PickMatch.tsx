"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { InviteSheet } from "@/components/InviteSheet";
import { PickLogo } from "@/components/PickLogo";
import { SoundToggle } from "@/components/SoundToggle";
import {
  ANSWERS,
  KINDS,
  NOTE_MAX,
  other,
  turnsLeft,
  type Entry,
  type Kind,
  type PublicState,
  type Seat,
} from "@/games/guess-my-pick/engine";
import { IDEAS, QUICK_QUESTIONS } from "@/games/guess-my-pick/ideas";
import { sfx } from "@/lib/sfx";
import { useTurnAlert } from "@/lib/turn-alert";
import { usePickMatch, type MatchStatus } from "./usePickMatch";

const AWAY_MS = 10_000;
const path = (code: string) => `/games/guess-my-pick/m/${code}`;
const kindInfo = (k: Kind | null) => KINDS.find((x) => x.id === k) ?? null;
const answerInfo = (a: string) => ANSWERS.find((x) => x.id === a);

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

type Ctx = ReturnType<typeof usePickMatch>;
type StageProps = {
  state: PublicState;
  me: Seat | null;
  local: boolean;
  controls: (s: Seat) => boolean;
  myPick: Ctx["myPick"];
  act: Ctx["act"];
  peek: Ctx["peek"];
  hasSeat: boolean;
  onInvite: () => void;
};

export function PickMatch({ code, invite = false }: { code: string; invite?: boolean }) {
  const ctx = usePickMatch(code);
  const { state, myPick, away, status, tokens, act, peek } = ctx;
  const [inviteOpen, setInviteOpen] = useState(invite);
  const seatsHere: Seat[] = !state ? [] : state.local ? ["A", "B"] : tokens.A ? ["A"] : tokens.B ? ["B"] : [];
  usePickSounds(state, seatsHere);
  useTurnAlert(pickTurnKey(state, state && !state.local ? (seatsHere[0] ?? null) : null));

  if (status === "missing") {
    return (
      <Frame>
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-5xl">🚪</p>
          <p className="text-lg font-semibold">
            Match <span className="font-mono tracking-[0.2em]">{code}</span> was closed or doesn&apos;t exist.
          </p>
          <Link href="/games/guess-my-pick" className="rounded-2xl bg-white px-5 py-3 font-bold text-black">
            New match
          </Link>
        </div>
      </Frame>
    );
  }
  if (!state) {
    return (
      <Frame>
        <p className="m-auto animate-pulse text-white/60">Joining match…</p>
      </Frame>
    );
  }

  const local = state.local;
  const me: Seat | null = local ? null : (seatsHere[0] ?? null);
  const controls = (seat: Seat) => seatsHere.includes(seat);
  const p: StageProps = {
    state,
    me,
    local,
    controls,
    myPick,
    act,
    peek,
    hasSeat: seatsHere.length > 0,
    onInvite: () => setInviteOpen(true),
  };

  return (
    <Frame>
      <TopBar code={code} status={status} online={!local} onInvite={() => setInviteOpen(true)} state={state} />
      {inviteOpen && !local && (
        <InviteSheet path={path(code)} code={code} title="Guess My Pick — can you read my mind?" onClose={() => setInviteOpen(false)} />
      )}
      {!local && me && state.names.B && state.phase !== "match-over" && <AwayBanner state={state} me={me} away={away} />}
      <Stage {...p} />
    </Frame>
  );
}

/* ── sounds ────────────────────────────────────────────── */

/** What I (online) have to do right now — null while waiting on my opponent. */
function pickTurnKey(state: PublicState | null, me: Seat | null): string | null {
  if (!state || !me) return null;
  if (state.phase === "picking") return state.ready[me] ? null : `${state.round}-pick`;
  if (state.phase !== "playing") return null;
  const actor: Seat = state.pending ? other(state.pending.by) : state.turn;
  return actor === me ? `${state.round}-${state.log.length}-${state.pending ? "reply" : "turn"}` : null;
}

/** Ding for a new question/guess to deal with, beep for answers, fanfare/buzzer for guesses. */
function usePickSounds(state: PublicState | null, seats: Seat[]) {
  const prev = useRef<{ round: number; rounds: number; log: number; pending: string } | null>(null);
  const seatsKey = seats.join("");
  useEffect(() => {
    if (!state) return;
    const mine = (s: Seat) => seatsKey.includes(s);
    const cur = {
      round: state.round,
      rounds: state.rounds.length,
      log: state.log.length,
      pending: state.pending ? `${state.pending.by}${state.pending.type}${state.pending.text}` : "",
    };
    const p = prev.current;
    prev.current = cur;
    if (!p) return; // first load: no replays
    if (cur.rounds > p.rounds) {
      const r = state.rounds.at(-1);
      if (!r) return;
      const won = r.winner !== "draw" && (mine(r.winner) || seatsKey === "" || state.local);
      if (r.winner === "draw") sfx.beep();
      else if (won) sfx.success();
      else sfx.fail();
      return;
    }
    const entry: Entry | undefined = cur.round === p.round && cur.log > p.log ? state.log.at(-1) : undefined;
    if (!entry) return;
    if (entry.type === "question") sfx.beep();
    else if (entry.correct) {
      if (mine(entry.by) || state.local) sfx.success();
      else sfx.fail();
    } else sfx.fail();
  }, [state, seatsKey]);
}

/* ── layout ────────────────────────────────────────────── */

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-5 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <Link href="/games/guess-my-pick" className="text-white/60 hover:text-white">
          ← Back
        </Link>
        <h1 className="flex items-center gap-1.5 text-lg font-bold">
          <PickLogo className="size-6" /> Guess My Pick
        </h1>
        <SoundToggle />
      </header>
      {children}
    </main>
  );
}

function TopBar({
  code,
  status,
  online,
  onInvite,
  state,
}: {
  code: string;
  status: MatchStatus;
  online: boolean;
  onInvite: () => void;
  state: PublicState;
}) {
  const dot = status === "live" ? "bg-emerald-400" : "bg-amber-400 animate-pulse";
  const { names, score, config, round, phase } = state;
  const playing = phase === "playing";
  return (
    <div className="flex flex-col gap-3">
      {online && (
        <div className="-mt-2 flex items-center justify-center gap-2 text-sm">
          <span className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5">
            <span className={`size-2 rounded-full ${dot}`} />
            <span className="font-mono font-bold tracking-[0.2em]">{code}</span>
          </span>
          <button onClick={onInvite} className="rounded-full bg-pink-500/20 px-3 py-1.5 font-semibold text-pink-200 hover:bg-pink-500/30">
            Invite 📲
          </button>
        </div>
      )}
      {names.B && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-white/5 px-4 py-2">
          {(["A", "B"] as const).map((s, i) => (
            <span key={s} className={`min-w-0 ${i === 1 ? "order-3 text-right" : ""}`}>
              <span className={`block truncate font-bold ${playing && state.turn === s ? "text-pink-300" : ""}`}>
                {playing && state.turn === s && i === 0 && "▸ "}
                {names[s]}
                {playing && state.turn === s && i === 1 && " ◂"}
              </span>
              {playing && <span className="block text-[11px] text-white/40">{turnsLeft(state, s)} turns left</span>}
            </span>
          ))}
          <span className="order-2 text-center">
            <span className="block font-mono text-2xl font-black tabular-nums">
              {score.A} – {score.B}
            </span>
            <span className="block text-[10px] uppercase tracking-[0.2em] text-white/40">
              {config.bestOf === 3 ? `Round ${Math.min(round, 3)} of 3` : "One round"}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}

function AwayBanner({ state, me, away }: { state: PublicState; me: Seat; away: { A: number | null; B: number | null } }) {
  const opp = other(me);
  const gone = away[opp];
  if (gone === null || gone < AWAY_MS) return null;
  return (
    <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
      ⚠️ {state.names[opp]} seems disconnected ({fmt(gone)}). The game continues when they&apos;re back.
    </div>
  );
}

function Stage(p: StageProps) {
  switch (p.state.phase) {
    case "lobby":
      return <Lobby {...p} />;
    case "picking":
      return <Picking {...p} />;
    case "playing":
      return <Playing {...p} />;
    case "round-over":
    case "match-over":
      return <RoundOver {...p} />;
  }
}

/* ── lobby ─────────────────────────────────────────────── */

function Lobby({ state, hasSeat, act, onInvite }: StageProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  if (hasSeat) {
    return (
      <div className="m-auto flex flex-col items-center gap-5 text-center">
        <div className="hilo-pulse text-7xl">📲</div>
        <p className="text-xl font-bold">Waiting for your partner…</p>
        <p className="text-white/50">Share the QR code or the code above.</p>
        <button onClick={onInvite} className="rounded-2xl bg-pink-500 px-6 py-3 font-bold">
          Show QR code
        </button>
      </div>
    );
  }
  return (
    <form
      className="m-auto flex w-full flex-col gap-4 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        setError((await act({ type: "join", name })) ?? "");
      }}
    >
      <PickLogo className="mx-auto size-16" />
      <p className="text-xl font-bold">{state.names.A} wants to read your mind 🔮</p>
      <p className="text-white/50">
        {state.config.questions} turns each · {state.config.bestOf === 3 ? "best of three" : "one round"}
        {state.config.showKind ? " · type shown" : " · no clues"}
      </p>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        maxLength={24}
        autoFocus
        className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-center outline-none focus:border-pink-400"
      />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button className="rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 py-4 text-lg font-black">Join game 🔮</button>
    </form>
  );
}

/** Pass-and-play privacy screen. */
function PassGate({ to, hide, onReady }: { to: string; hide?: string; onReady: () => void }) {
  return (
    <div className="m-auto flex flex-col items-center gap-5 text-center">
      <div className="hilo-pulse text-7xl">🤝</div>
      <p className="text-2xl font-black">Pass the phone to {to}</p>
      {hide && <p className="text-white/60">{hide}, look away! 🙈</p>}
      <button onClick={onReady} className="rounded-2xl bg-white px-8 py-4 text-lg font-black text-black">
        I&apos;m {to} — ready
      </button>
    </div>
  );
}

/* ── picking ───────────────────────────────────────────── */

function Picking({ state, controls, local, myPick, act }: StageProps) {
  const seats: Seat[] = ["A", "B"];
  const picker = seats.find((x) => controls(x) && !state.ready[x]) ?? null;
  const gateKey = `${state.round}-${picker}`;
  const [openGate, setOpenGate] = useState("");
  const [kind, setKind] = useState<Kind>("celebrity");
  const [text, setText] = useState("");
  const [show, setShow] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const status = (
    <div className="grid w-full grid-cols-2 gap-2">
      {seats.map((x) => (
        <div
          key={x}
          className={`rounded-2xl px-3 py-2 text-center text-sm ${state.ready[x] ? "bg-emerald-400/15 text-emerald-200" : "bg-white/5 text-white/60"}`}
        >
          <b className="block truncate">{state.names[x]}</b>
          {state.ready[x] ? "🔒 locked in" : "🤔 choosing…"}
        </div>
      ))}
    </div>
  );

  if (!picker) {
    return (
      <div className="m-auto flex w-full flex-col items-center gap-5 text-center">
        <div className="hilo-pulse"><PickLogo className="size-20" /></div>
        {myPick && <MyPickChip pick={myPick.text} kind={myPick.kind} />}
        <p className="text-xl font-bold">Waiting for both picks…</p>
        {status}
      </div>
    );
  }
  if (local && openGate !== gateKey) {
    return <PassGate to={state.names[picker] ?? ""} hide={state.names[other(picker)] ?? ""} onReady={() => setOpenGate(gateKey)} />;
  }

  return (
    <form
      className="m-auto flex w-full flex-col items-center gap-4 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await act({ type: "pick", text, kind }, picker);
        setBusy(false);
        if (err) setError(err);
        else {
          setText("");
          setError("");
        }
      }}
    >
      <p className="text-sm uppercase tracking-[0.3em] text-white/50">{state.names[picker]}, pick in secret</p>
      <p className="text-2xl font-black">Who are you thinking of?</p>
      <div className="grid w-full grid-cols-3 gap-2">
        {KINDS.map((k) => (
          <button
            type="button"
            key={k.id}
            onClick={() => setKind(k.id)}
            className={`rounded-2xl border px-2 py-2.5 text-xs font-semibold transition ${
              kind === k.id ? "border-pink-300 bg-pink-400/15 text-pink-100" : "border-white/10 bg-white/5 text-white/70"
            }`}
          >
            <span className="block text-2xl">{k.emoji}</span>
            {k.label}
          </button>
        ))}
      </div>
      <div className="relative w-full">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          type={show ? "text" : "password"}
          placeholder={kind === "character" ? "e.g. Spider-Man" : kind === "figure" ? "e.g. Nelson Mandela" : "e.g. Beyoncé"}
          maxLength={60}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          className="w-full rounded-2xl border border-white/15 bg-white/5 py-4 pl-4 pr-14 text-center text-xl font-bold outline-none focus:border-pink-400"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide" : "Show"}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl px-2 py-1 text-xl"
        >
          {show ? "🙈" : "👁️"}
        </button>
      </div>
      <button
        type="button"
        onClick={() => {
          const list = IDEAS[kind];
          setText(list[Math.floor(Math.random() * list.length)]);
        }}
        className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 hover:bg-white/10"
      >
        🎲 Inspire me
      </button>
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button
        disabled={busy || !text.trim()}
        className="w-full rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 py-4 text-lg font-black disabled:opacity-40"
      >
        🔒 Lock it in
      </button>
      <p className="text-xs text-white/40">
        Locked picks can&apos;t be changed — and never reach {state.names[other(picker)]}&apos;s screen.
        {state.config.showKind && " They'll only see the type."}
      </p>
      {!local && status}
    </form>
  );
}

/** Your own pick, hidden until you press and hold. */
function MyPickChip({ pick, kind }: { pick: string; kind: Kind | null }) {
  const [show, setShow] = useState(false);
  return (
    <button
      type="button"
      onPointerDown={() => setShow(true)}
      onPointerUp={() => setShow(false)}
      onPointerLeave={() => setShow(false)}
      onContextMenu={(e) => e.preventDefault()}
      className="select-none rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/70"
    >
      {kindInfo(kind)?.emoji ?? "🔒"} Your pick:{" "}
      <b className={`text-white ${show ? "" : "tracking-widest"}`}>{show ? pick : "• • • • •"}</b>
      {!show && <span className="ml-1 text-white/40">(hold)</span>}
    </button>
  );
}

/** Pass-and-play: fetch and briefly show one player's own pick. */
function PeekButton({ seat, name, peek }: { seat: Seat; name: string; peek: Ctx["peek"] }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), 3000);
    return () => clearTimeout(t);
  }, [shown]);
  return (
    <button
      type="button"
      onClick={async () => setShown((await peek(seat)) ?? "?")}
      className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/70"
    >
      {shown ? (
        <>
          🔓 <b className="text-white">{shown}</b>
        </>
      ) : (
        <>👁️ {name}: peek at your pick (only you!)</>
      )}
    </button>
  );
}

/* ── playing ───────────────────────────────────────────── */

function Playing(p: StageProps) {
  const { state, controls, local, myPick, me, peek } = p;
  const pending = state.pending;
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [state.log.length, pending?.text]);

  // Who acts right now: the answerer/judge when something is pending, else whoever's turn it is.
  const actor: Seat = pending ? other(pending.by) : state.turn;
  const myMove = controls(actor);
  // Online, whose pick am I hunting? (Pass-and-play shows the clue for whoever's turn it is.)
  const hunter: Seat = local ? state.turn : (me ?? state.turn);
  const targetKind = state.kinds[other(hunter)];

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
        {state.config.showKind && targetKind && (
          <span className="rounded-full bg-violet-500/15 px-3 py-1.5 text-violet-100">
            {local ? `${state.names[hunter]} hunts` : "You're hunting"}: {kindInfo(targetKind)?.emoji} {kindInfo(targetKind)?.label}
          </span>
        )}
        {!local && myPick && <MyPickChip pick={myPick.text} kind={myPick.kind} />}
      </div>

      <div ref={logRef} className="flex max-h-[42dvh] min-h-24 flex-col gap-2 overflow-y-auto rounded-3xl bg-white/[0.03] p-3">
        {state.log.length === 0 && !pending && (
          <p className="m-auto text-center text-sm text-white/40">
            {state.names[state.first]} goes first. Ask yes/no questions to narrow it down. 🕵️
          </p>
        )}
        {state.log.map((e, i) => (
          <LogLine key={i} e={e} state={state} me={me} />
        ))}
        {pending && (
          <div className={`flex ${me === pending.by ? "justify-end" : "justify-start"}`}>
            <div className="max-w-[85%] animate-pulse rounded-2xl bg-white/10 px-3 py-2 text-sm">
              <span className="block text-[10px] uppercase tracking-widest text-white/40">
                {state.names[pending.by]} {pending.type === "guess" ? "guesses" : "asks"}
              </span>
              {pending.type === "guess" ? "🎯 " : ""}
              {pending.text}
              <span className="ml-2 text-white/40">…</span>
            </div>
          </div>
        )}
      </div>

      {state.finalChance && (
        <p className="rounded-2xl bg-amber-400/10 px-4 py-2 text-center text-sm text-amber-100">
          🔥 {state.names[other(state.finalChance)]} cracked it! {state.names[state.finalChance]} gets one last guess to tie.
        </p>
      )}

      <div className="mt-auto">
        {myMove ? (
          pending?.type === "question" ? (
            <AnswerPanel {...p} />
          ) : pending?.type === "guess" ? (
            <JudgePanel {...p} />
          ) : (
            <Composer key={`${state.round}-${state.log.length}`} {...p} />
          )
        ) : (
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <div className="hilo-pulse text-4xl">{pending ? "⏳" : "🤔"}</div>
            <p className="font-semibold">
              {pending
                ? pending.type === "question"
                  ? `Waiting for ${state.names[actor]} to answer…`
                  : `${state.names[actor]} is checking your guess…`
                : `${state.names[actor]} is thinking of a question…`}
            </p>
          </div>
        )}
        {local && pending && myMove && (
          <div className="mt-3 flex justify-center">
            <PeekButton seat={actor} name={state.names[actor] ?? ""} peek={peek} />
          </div>
        )}
        <GiveUp {...p} />
      </div>
    </div>
  );
}

function LogLine({ e, state, me }: { e: Entry; state: PublicState; me: Seat | null }) {
  const mine = me === e.by;
  const right = me ? mine : e.by === "B";
  return (
    <div className={`animate-card-in flex ${right ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
          e.type === "guess"
            ? e.correct
              ? "bg-emerald-500/25 text-emerald-50"
              : "bg-rose-500/15 text-rose-100"
            : right
              ? "bg-pink-500/20"
              : "bg-violet-500/20"
        }`}
      >
        <span className="block text-[10px] uppercase tracking-widest text-white/40">
          {state.names[e.by]} {e.type === "guess" ? "guessed" : "asked"}
        </span>
        {e.type === "guess" ? (
          <>
            🎯 {e.text} — <b>{e.correct ? "Correct! 🎉" : "Nope ✗"}</b>
          </>
        ) : (
          <>
            {e.text}{" "}
            {e.answer === "custom" ? (
              <b className="ml-1">💬 {e.note}</b>
            ) : (
              <b className="ml-1 whitespace-nowrap">{answerInfo(e.answer)?.emoji} {answerInfo(e.answer)?.label}</b>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Composer({ state, act, local }: StageProps) {
  const seat = state.turn;
  const left = turnsLeft(state, seat);
  const mustGuess = state.finalChance === seat || left <= 1;
  const [mode, setMode] = useState<"ask" | "guess">(mustGuess ? "guess" : "ask");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const asking = mode === "ask" && !mustGuess;

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    const err = await act(asking ? { type: "ask", text } : { type: "guess", text }, seat);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-3">
      <p className="text-center text-sm text-white/60">
        {local && <b className="text-white">{state.names[seat]}, </b>}
        {mustGuess ? (
          <span className="text-amber-200">{state.finalChance === seat ? "last chance" : "last turn"} — you have to guess! 🎯</span>
        ) : (
          <>your turn · {left} left</>
        )}
      </p>
      {!mustGuess && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-1">
          {(["ask", "guess"] as const).map((m) => (
            <button
              type="button"
              key={m}
              onClick={() => setMode(m)}
              className={`rounded-xl py-2 text-sm font-bold transition ${mode === m ? "bg-white text-black" : "text-white/60"}`}
            >
              {m === "ask" ? "❓ Ask a question" : "🎯 Make a guess"}
            </button>
          ))}
        </div>
      )}
      {asking && (
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
          {QUICK_QUESTIONS.map((q) => (
            <button
              type="button"
              key={q}
              onClick={() => setText(q)}
              className="shrink-0 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white/70 hover:bg-white/10"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          placeholder={asking ? "Yes/no question…" : "Who is it?"}
          maxLength={asking ? 140 : 60}
          autoComplete="off"
          className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-white/5 px-4 py-3 outline-none focus:border-pink-400"
        />
        <button
          disabled={busy || !text.trim()}
          className="rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 px-5 font-black disabled:opacity-40"
        >
          {asking ? "Ask" : "Guess"}
        </button>
      </div>
      {local && asking && <p className="text-center text-xs text-white/40">Or just ask out loud — type a few words so it&apos;s logged.</p>}
      {error && <p className="text-center text-sm text-rose-300">{error}</p>}
    </form>
  );
}

function AnswerPanel({ state, act }: StageProps) {
  const pending = state.pending!;
  const answerer = other(pending.by);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const send = async (answer: (typeof ANSWERS)[number]["id"] | "custom") => {
    setBusy(true);
    const err = await act(answer === "custom" ? { type: "answer", answer, note } : { type: "answer", answer }, answerer);
    setBusy(false);
    if (err) setError(err);
  };
  return (
    <div className="flex flex-col gap-3 text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-white/50">
        {state.names[answerer]}, {state.names[pending.by]} asks
      </p>
      <p className="animate-card-in text-2xl font-black">“{pending.text}”</p>
      <div className="grid grid-cols-2 gap-2">
        {ANSWERS.map((a) => (
          <button
            key={a.id}
            disabled={busy}
            onClick={() => send(a.id)}
            className={`rounded-2xl py-4 text-lg font-black transition active:scale-95 disabled:opacity-50 ${
              a.id === "yes"
                ? "bg-emerald-500"
                : a.id === "no"
                  ? "bg-rose-500"
                  : "border border-white/15 bg-white/5 text-base"
            }`}
          >
            {a.emoji} {a.label}
          </button>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (note.trim() && !busy) void send("custom");
        }}
      >
        <div className="relative min-w-0 flex-1">
          <input
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setError("");
            }}
            placeholder="…or type your own answer"
            maxLength={NOTE_MAX}
            autoComplete="off"
            className="w-full rounded-2xl border border-white/15 bg-white/5 py-3 pl-4 pr-12 text-sm outline-none focus:border-pink-400"
          />
          {note && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] tabular-nums text-white/40">
              {NOTE_MAX - note.length}
            </span>
          )}
        </div>
        <button
          disabled={busy || !note.trim()}
          className="rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 px-4 text-sm font-black disabled:opacity-40"
        >
          Send
        </button>
      </form>
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}

function JudgePanel({ state, act }: StageProps) {
  const pending = state.pending!;
  const judge = other(pending.by);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (correct: boolean) => {
    setBusy(true);
    const err = await act({ type: "judge", correct }, judge);
    setBusy(false);
    if (err) setError(err);
  };
  return (
    <div className="flex flex-col gap-3 text-center">
      <p className="text-xs uppercase tracking-[0.3em] text-white/50">{state.names[judge]}, be honest 😇</p>
      <p className="text-lg">
        {state.names[pending.by]} guessed <b className="text-2xl font-black text-pink-200">“{pending.text}”</b>
      </p>
      <p className="-mt-1 text-sm text-white/50">Is that your pick? (nicknames &amp; spelling count)</p>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={busy} onClick={() => send(true)} className="rounded-2xl bg-emerald-500 py-4 text-lg font-black disabled:opacity-50">
          ✅ Yes, got me!
        </button>
        <button disabled={busy} onClick={() => send(false)} className="rounded-2xl bg-rose-500 py-4 text-lg font-black disabled:opacity-50">
          ❌ Nope
        </button>
      </div>
      {error && <p className="text-sm text-rose-300">{error}</p>}
    </div>
  );
}

function GiveUp({ state, act, local, me }: StageProps) {
  const seat = local ? state.turn : me;
  if (!seat) return null;
  return (
    <button
      type="button"
      onClick={() => {
        if (confirm(`${local ? `${state.names[seat]}: g` : "G"}ive up the whole match?`)) void act({ type: "resign" }, seat);
      }}
      className="mx-auto mt-4 block text-xs text-white/30 hover:text-white/60"
    >
      🏳️ Give up
    </button>
  );
}

/* ── round / match over ────────────────────────────────── */

function RoundOver({ state, act, controls, local }: StageProps) {
  const r = state.rounds.at(-1);
  const over = state.phase === "match-over";
  const canAct = controls("A") || controls("B");
  const [busy, setBusy] = useState(false);
  const champ = over ? state.winner : (r?.winner ?? null);

  return (
    <div className="m-auto flex w-full flex-col items-center gap-5 text-center">
      {champ && champ !== "draw" && <Confetti />}
      <p className="text-sm uppercase tracking-[0.3em] text-white/50">
        {over ? (state.forfeit ? "Match over · forfeit" : "Match over") : `Round ${state.round} over`}
      </p>
      <p className="text-3xl font-black">
        {champ === "draw" ? "It's a draw 🤝" : champ ? `${state.names[champ]} ${over ? "wins the match" : "wins the round"}! 🏆` : ""}
      </p>
      {state.forfeit && <p className="-mt-3 text-white/50">{state.names[state.forfeit]} gave up.</p>}

      {r && !state.forfeit && (
        <div className="grid w-full grid-cols-2 gap-3">
          {(["A", "B"] as const).map((s, i) => (
            <div
              key={s}
              style={{ animationDelay: `${i * 180}ms` }}
              className={`pick-reveal rounded-3xl border p-4 ${r.solved[other(s)] ? "border-emerald-300/40 bg-emerald-400/10" : "border-white/10 bg-white/5"}`}
            >
              <p className="truncate text-xs text-white/50">{state.names[s]}&apos;s pick</p>
              <p className="mt-1 text-3xl">{kindInfo(r.kinds[s])?.emoji}</p>
              <p className="mt-1 break-words text-lg font-black">{r.picks[s]}</p>
              <p className="mt-2 text-xs text-white/50">
                {r.solved[other(s)] ? `🎯 cracked by ${state.names[other(s)]}` : "🛡️ never guessed"}
              </p>
            </div>
          ))}
        </div>
      )}
      {r && (
        <p className="text-xs text-white/40">
          Turns used: {state.names.A} {r.used.A} · {state.names.B} {r.used.B}
        </p>
      )}

      {canAct && (
        <div className="flex w-full flex-col gap-2">
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await act({ type: over ? "rematch" : "next" }, local ? "A" : undefined);
              setBusy(false);
            }}
            className="rounded-2xl bg-gradient-to-r from-pink-500 to-violet-600 py-4 text-lg font-black disabled:opacity-50"
          >
            {over ? "🔁 Rematch" : "Next round ➜"}
          </button>
          {over && (
            <Link href="/games/guess-my-pick" className="rounded-2xl border border-white/15 py-3 font-semibold text-white/80">
              New game
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function Confetti() {
  const bits = Array.from({ length: 28 }, (_, i) => i);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {bits.map((i) => (
        <span
          key={i}
          className="confetti-bit absolute top-0 block h-3 w-2 rounded-sm"
          style={{
            left: `${(i * 37) % 100}%`,
            background: ["#f472b6", "#a78bfa", "#fde047", "#34d399"][i % 4],
            animationDelay: `${(i % 7) * 90}ms`,
          }}
        />
      ))}
    </div>
  );
}
