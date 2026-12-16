"use client";

import Link from "next/link";
import { HiLoLogo } from "@/components/HiLoLogo";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { InviteSheet } from "@/components/InviteSheet";
import { SoundToggle } from "@/components/SoundToggle";
import { sfx } from "@/lib/sfx";
import { useTurnAlert } from "@/lib/turn-alert";
import {
  other,
  type DuelGuess,
  type Guess,
  type PublicState,
  type Seat,
  type TurnResult,
} from "@/games/higher-or-lower/engine";
import { useMatch, type MatchStatus } from "./useMatch";

/** Show the "seems disconnected" note after this long without a poll. */
const AWAY_MS = 10_000;
const path = (code: string) => `/games/higher-or-lower/m/${code}`;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Narrowest range still possible after the hints so far. */
function bounds(min: number, max: number, guesses: Guess[]) {
  let lo = min;
  let hi = max;
  for (const g of guesses) {
    if (g.hint === "higher") lo = Math.max(lo, g.value + 1);
    if (g.hint === "lower") hi = Math.min(hi, g.value - 1);
  }
  return { lo, hi };
}

export function HiLoMatch({ code, invite = false }: { code: string; invite?: boolean }) {
  const { state, myTarget, mySecret, away, status, tokens, act, now } = useMatch(code);
  const [inviteOpen, setInviteOpen] = useState(invite);
  const seatsHere: Seat[] = !state ? [] : state.local ? ["A", "B"] : tokens.A ? ["A"] : tokens.B ? ["B"] : [];
  useHiLoSounds(state, seatsHere);
  useTurnAlert(hiloTurnKey(state, state && !state.local ? (seatsHere[0] ?? null) : null));

  if (status === "missing") {
    return (
      <Frame>
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <p className="text-5xl">🚪</p>
          <p className="text-lg font-semibold">
            Match <span className="font-mono tracking-[0.2em]">{code}</span> was closed or doesn&apos;t exist.
          </p>
          <Link href="/games/higher-or-lower" className="rounded-2xl bg-white px-5 py-3 font-bold text-black">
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
  const mySeats: Seat[] = local ? ["A", "B"] : tokens.A ? ["A"] : tokens.B ? ["B"] : [];
  const me: Seat | null = local ? null : (mySeats[0] ?? null);
  const controls = (seat: Seat) => mySeats.includes(seat);

  const bar = (
    <TopBar
      code={code}
      status={status}
      online={!local}
      onInvite={() => setInviteOpen(true)}
      state={state}
    />
  );

  return (
    <Frame>
      {bar}
      {inviteOpen && !local && (
        <InviteSheet
          path={path(code)}
          code={code}
          title="Higher or Lower — can you beat me?"
          onClose={() => setInviteOpen(false)}
        />
      )}

      {!local && me && state.phase !== "match-over" && state.phase !== "lobby" && (
        <AwayBanner state={state} me={me} away={away} />
      )}

      <Stage
        state={state}
        me={me}
        local={local}
        controls={controls}
        myTarget={myTarget}
        mySecret={mySecret}
        act={act}
        now={now}
        hasSeat={mySeats.length > 0}
        onInvite={() => setInviteOpen(true)}
      />
    </Frame>
  );
}

/* ── sounds ────────────────────────────────────────────── */

/** What I (online) have to do right now — null while waiting on my opponent. */
function hiloTurnKey(state: PublicState | null, me: Seat | null): string | null {
  if (!state || !me) return null;
  const d = state.duel;
  if (d) {
    if (state.phase === "setting") return d.ready[me] ? null : `${state.round}-set`;
    if (state.phase !== "guessing") return null;
    return d.turn === me ? `${state.round}-${d.guesses.A.length + d.guesses.B.length}` : null;
  }
  if (state.phase === "setting") return state.setter === me ? `${state.round}-${state.turn}-set` : null;
  if (state.phase === "guessing") return state.guesser === me ? `${state.round}-${state.turn}-guess` : null;
  return null;
}

/**
 * Plays a sound for each new move seen (yours or your opponent's, live):
 * correct guess → success fanfare for the guesser (buzzer for the player whose
 * number was cracked); wrong guess → beep; missed clock → buzzer for whoever missed.
 * Nothing plays for moves that already existed when the page loaded.
 */
function useHiLoSounds(state: PublicState | null, seats: Seat[]) {
  const prev = useRef<{ round: number; A: number; B: number; attack: number; turnKey: string } | null>(null);
  const timeoutPlayed = useRef(new Set<string>());
  const seatsKey = seats.join("");
  useEffect(() => {
    if (!state) return;
    const mine = (s: Seat) => seatsKey.includes(s);
    const watching = seatsKey === "";
    const cur = {
      round: state.round,
      A: state.duel?.guesses.A.length ?? 0,
      B: state.duel?.guesses.B.length ?? 0,
      attack: state.guesses.length,
      turnKey: `${state.round}-${state.turn}`,
    };
    const p = prev.current;
    prev.current = cur;
    if (!p || p.round !== cur.round) return; // first load, or a fresh round

    if (state.duel) {
      for (const x of ["A", "B"] as const) {
        if (cur[x] <= p[x]) continue;
        const g = state.duel.guesses[x][cur[x] - 1];
        if (g.hint === "correct") (mine(x) || watching ? sfx.success : sfx.fail)();
        else if (g.hint === "timeout") (mine(x) ? sfx.fail : sfx.beep)();
        else sfx.beep();
      }
      return;
    }
    if (p.turnKey === cur.turnKey && cur.attack > p.attack) {
      const g = state.guesses[cur.attack - 1];
      if (g.hint === "correct") (mine(state.guesser) || watching ? sfx.success : sfx.fail)();
      else sfx.beep();
    } else if (
      p.turnKey === cur.turnKey &&
      cur.attack === p.attack &&
      state.lastTurn?.reason === "timeout" &&
      (state.phase === "turn-over" || state.phase === "round-over" || state.phase === "match-over")
    ) {
      // Time Attack clock ran out (fires once: the next poll sees the same counts).
      if (!timeoutPlayed.current.has(cur.turnKey)) {
        timeoutPlayed.current.add(cur.turnKey);
        (mine(state.lastTurn.guesser) ? sfx.fail : sfx.success)();
      }
    }
  }, [state, seatsKey]);
}

/* ── layout bits ───────────────────────────────────────── */

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-5 px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between">
        <Link href="/games/higher-or-lower" className="text-white/60 hover:text-white">
          ← Back
        </Link>
        <h1 className="flex items-center gap-1.5 text-lg font-bold">
          <HiLoLogo className="size-6" /> Higher or Lower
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
  const { names, score, config, round } = state;
  return (
    <div className="flex flex-col gap-3">
      {online && (
        <div className="-mt-2 flex items-center justify-center gap-2 text-sm">
          <span className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5">
            <span className={`size-2 rounded-full ${dot}`} />
            <span className="font-mono font-bold tracking-[0.2em]">{code}</span>
          </span>
          <button onClick={onInvite} className="rounded-full bg-cyan-500/20 px-3 py-1.5 font-semibold text-cyan-200 hover:bg-cyan-500/30">
            Invite 📲
          </button>
        </div>
      )}
      {names.B && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-white/5 px-4 py-2">
          <span className="truncate font-bold">{names.A}</span>
          <span className="text-center">
            <span className="block font-mono text-2xl font-black tabular-nums">
              {score.A} – {score.B}
            </span>
            <span className="block text-[10px] uppercase tracking-[0.2em] text-white/40">
              {config.mode === "duel" ? "⚔️ " : "⏱️ "}
              {config.bestOf === 3 ? `Round ${Math.min(round, 3)} of 3` : "One round"} · {config.min}–{config.max.toLocaleString()}
            </span>
          </span>
          <span className="truncate text-right font-bold">{names.B}</span>
        </div>
      )}
    </div>
  );
}

function AwayBanner({
  state,
  me,
  away,
}: {
  state: PublicState;
  me: Seat;
  away: { A: number | null; B: number | null };
}) {
  const opp = other(me);
  const gone = away[opp];
  if (gone === null || gone < AWAY_MS) return null;
  return (
    <div className="rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
      ⚠️ {state.names[opp]} seems disconnected ({fmt(gone)}). The game will continue when they&apos;re back.
    </div>
  );
}

/* ── the stage, by phase ───────────────────────────────── */

type StageProps = {
  state: PublicState;
  me: Seat | null;
  local: boolean;
  controls: (s: Seat) => boolean;
  myTarget: number | null;
  mySecret: number | null;
  act: ReturnType<typeof useMatch>["act"];
  now: () => number;
  hasSeat: boolean;
  onInvite: () => void;
};

function Stage(p: StageProps) {
  const { state } = p;
  if (state.duel) {
    if (state.phase === "setting") return <DuelSetting {...p} />;
    if (state.phase === "guessing") return <DuelGuessing {...p} />;
    if (state.phase === "round-over") return <DuelRoundOver {...p} />;
  }
  switch (state.phase) {
    case "lobby":
      return <Lobby {...p} />;
    case "setting":
      return <Setting {...p} />;
    case "guessing":
      return <Guessing {...p} />;
    case "turn-over":
    case "round-over":
      return <TurnOver {...p} />;
    case "match-over":
      return <MatchOver {...p} />;
  }
}

function Lobby({ state, hasSeat, act, onInvite }: StageProps) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  if (hasSeat) {
    return (
      <div className="m-auto flex flex-col items-center gap-5 text-center">
        <div className="hilo-pulse text-7xl">📲</div>
        <p className="text-xl font-bold">Waiting for your opponent…</p>
        <p className="text-white/50">Share the QR code or the code above.</p>
        <button onClick={onInvite} className="rounded-2xl bg-cyan-500 px-6 py-3 font-bold">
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
      <HiLoLogo className="mx-auto size-16" />
      <p className="text-xl font-bold">{state.names.A} challenged you!</p>
      <p className="text-white/50">
        {state.config.mode === "duel" ? "⚔️ Duel" : "⏱️ Time Attack"} · {state.config.min}–
        {state.config.max.toLocaleString()} ·{" "}
        {state.config.bestOf === 3 ? "best of three" : "one round"}
        {state.config.mode === "duel"
          ? ` · ${state.config.shotClock ?? 15}s per guess`
          : state.config.timeLimit
            ? ` · ${fmt(state.config.timeLimit * 1000)} per turn`
            : ""}
      </p>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        maxLength={24}
        autoFocus
        className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-center outline-none focus:border-cyan-400"
      />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button className="rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-lg font-black">Join match ⚔️</button>
    </form>
  );
}

/** Pass-and-play privacy screen: hand the phone over before showing anything secret. */
function PassGate({ to, hide, onReady }: { to: string; hide?: string; onReady: () => void }) {
  return (
    <div className="m-auto flex flex-col items-center gap-5 text-center">
      <div className="hilo-pulse text-7xl">🤝</div>
      <p className="text-2xl font-black">Pass the phone to {to}</p>
      {hide && <p className="text-white/60">{hide}, no peeking! 🙈</p>}
      <button onClick={onReady} className="rounded-2xl bg-white px-8 py-4 text-lg font-black text-black">
        I&apos;m {to} — ready
      </button>
    </div>
  );
}

function Setting({ state, controls, local, act }: StageProps) {
  const setter = state.setter;
  const gateKey = `${state.round}-${state.turn}-set`;
  const [openGate, setOpenGate] = useState("");
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!controls(setter)) {
    return (
      <div className="m-auto flex flex-col items-center gap-4 text-center">
        <Shuffler min={state.config.min} max={state.config.max} />
        <p className="text-xl font-bold">{state.names[setter]} is picking a secret number…</p>
        <p className="text-white/50">Get ready to guess 🎯</p>
      </div>
    );
  }
  if (local && openGate !== gateKey) {
    return <PassGate to={state.names[setter] ?? ""} hide={state.names[state.guesser] ?? ""} onReady={() => setOpenGate(gateKey)} />;
  }

  return (
    <form
      className="m-auto flex w-full flex-col items-center gap-4 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await act({ type: "secret", value: Number(value) }, setter);
        setBusy(false);
        if (err) setError(err);
        else setValue("");
      }}
    >
      <p className="text-sm uppercase tracking-[0.3em] text-white/50">{state.names[setter]}, you pick</p>
      <p className="text-2xl font-black">
        Choose a secret number
        <br />
        <span className="text-cyan-300">
          {state.config.min} – {state.config.max.toLocaleString()}
        </span>
      </p>
      <SecretInput value={value} setValue={setValue} show={show} setShow={setShow} />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button disabled={busy || value === ""} className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-lg font-black disabled:opacity-40">
        🔒 Lock it in
      </button>
      <p className="text-xs text-white/40">Once locked it can&apos;t be changed — and it never reaches {state.names[state.guesser]}&apos;s phone.</p>
    </form>
  );
}

function Guessing({ state, controls, local, myTarget, act, now }: StageProps) {
  const { guesser, setter, guesses, config } = state;
  const gateKey = `${state.round}-${state.turn}-guess`;
  const [openGate, setOpenGate] = useState("");
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { lo, hi } = bounds(config.min, config.max, guesses);
  const last = guesses[guesses.length - 1];
  const isGuesser = controls(guesser);

  if (local && openGate !== gateKey) {
    return <PassGate to={state.names[guesser] ?? ""} onReady={() => setOpenGate(gateKey)} />;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (value === "" || busy) return;
    setBusy(true);
    const err = await act({ type: "guess", value: Number(value) }, guesser);
    setBusy(false);
    if (err) {
      setError(err);
      setShake((n) => n + 1);
    } else {
      setError("");
      setValue("");
    }
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="grid grid-cols-3 items-center gap-2 text-center">
        <div className="rounded-2xl bg-white/5 py-2">
          <div key={guesses.length} className="tick-pop font-mono text-3xl font-black tabular-nums">
            {guesses.length}
          </div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">attempts</div>
        </div>
        <div className="text-sm text-white/60">
          <b className="text-white">{state.names[guesser]}</b>
          <br />
          is guessing
        </div>
        <Clock startedAt={state.startedAt} deadline={state.deadline} now={now} />
      </div>

      {!isGuesser && myTarget !== null && (
        <p className="rounded-2xl border border-violet-400/30 bg-violet-500/10 py-2 text-center text-sm">
          Your number: <b className="font-mono text-xl">{myTarget}</b> 🔒
        </p>
      )}

      <HintBanner last={last} count={guesses.length} name={state.names[guesser] ?? ""} isGuesser={isGuesser} />

      <RangeBar min={config.min} max={config.max} lo={lo} hi={hi} />

      {isGuesser ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div key={shake} className={shake ? "hilo-shake" : ""}>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value.replace(/[^\d-]/g, ""));
                setError("");
              }}
              placeholder={`${lo}–${hi}`}
              className="w-full rounded-3xl border-2 border-white/15 bg-white/5 py-5 text-center font-mono text-6xl font-black tabular-nums outline-none placeholder:text-3xl placeholder:text-white/20 focus:border-cyan-400"
            />
          </div>
          {error && <p className="text-center text-sm text-rose-300">{error}</p>}
          <button disabled={busy || value === ""} className="rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-xl font-black disabled:opacity-40">
            Guess 🎯
          </button>
          <button
            type="button"
            onClick={() => confirm("Give up this turn? It counts as not found.") && act({ type: "give-up" }, guesser)}
            className="text-xs text-white/40 hover:text-white/70"
          >
            Give up this turn
          </button>
        </form>
      ) : (
        <p className="text-center text-sm text-white/50">
          {controls(setter) ? "Sit tight — watch them squirm 😈" : "Watching live 👀"}
        </p>
      )}

      <GuessList guesses={guesses} />
    </div>
  );
}

function TurnOver({ state, controls, act, local }: StageProps) {
  const t = state.lastTurn;
  const roundOver = state.phase === "round-over";
  const nextSetter: Seat = roundOver ? ((state.round + 1) % 2 === 1 ? "A" : "B") : state.guesser;
  const canAdvance = local || controls("A") || controls("B");
  const lastRound = state.rounds[state.rounds.length - 1];
  return (
    <div className="m-auto flex w-full flex-col items-center gap-5 text-center">
      {t && <TurnCard t={t} names={state.names} big />}
      {roundOver && lastRound && <RoundSummary round={lastRound} names={state.names} n={state.rounds.length} />}
      {canAdvance ? (
        <button onClick={() => act({ type: "next" })} className="w-full rounded-2xl bg-white py-4 text-lg font-black text-black">
          {roundOver ? `Round ${state.round + 1} →` : "Swap roles →"}
          <span className="block text-xs font-semibold text-black/50">{state.names[nextSetter]} picks a number</span>
        </button>
      ) : (
        <p className="text-white/50">Waiting for the players…</p>
      )}
    </div>
  );
}

function MatchOver({ state, controls, act, local }: StageProps) {
  const w = state.winner;
  const title =
    w === "draw" ? "It's a draw! 🤝" : `${state.names[w ?? "A"]} wins${state.config.bestOf === 3 ? " the match" : ""}! 🏆`;
  const canPlay = local || controls("A") || controls("B");
  return (
    <div className="relative m-auto flex w-full flex-col items-center gap-5 text-center">
      {w !== "draw" && <Confetti />}
      <p className="hilo-slam text-7xl">{w === "draw" ? "🤝" : "🏆"}</p>
      <p className="text-3xl font-black">{title}</p>
      {state.forfeit && (
        <p className="text-white/60">{state.names[state.forfeit]} left the match.</p>
      )}
      <div className="flex w-full flex-col gap-3">
        {state.rounds.map((r, i) => (
          <RoundSummary key={i} round={r} names={state.names} n={i + 1} />
        ))}
      </div>
      {canPlay && (
        <button onClick={() => act({ type: "rematch" })} className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-lg font-black">
          Rematch 🔁
        </button>
      )}
      <Link href="/games/higher-or-lower" className="text-sm text-white/50 hover:text-white">
        New match with different settings
      </Link>
    </div>
  );
}


/* ── Duel ──────────────────────────────────────────────── */

const realGuesses = (gs: DuelGuess[]): Guess[] =>
  gs.filter((g): g is Guess => g.value !== null && g.hint !== "timeout");

function DuelSetting({ state, controls, local, mySecret, act }: StageProps) {
  const d = state.duel!;
  const [openGate, setOpenGate] = useState("");
  const [value, setValue] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const seats: Seat[] = ["A", "B"];
  // Who picks on this phone now: online = me; pass-and-play = A, then B.
  const picker = seats.find((x) => controls(x) && !d.ready[x]) ?? null;
  const gateKey = `${state.round}-${picker}-duel-set`;

  const status = (
    <div className="grid w-full grid-cols-2 gap-2">
      {seats.map((x) => (
        <div
          key={x}
          className={`rounded-2xl px-3 py-2 text-center text-sm ${d.ready[x] ? "bg-emerald-400/15 text-emerald-200" : "bg-white/5 text-white/60"}`}
        >
          <b className="block truncate">{state.names[x]}</b>
          {d.ready[x] ? "🔒 locked in" : "⏳ picking…"}
        </div>
      ))}
    </div>
  );

  if (!picker) {
    return (
      <div className="m-auto flex w-full flex-col items-center gap-5 text-center">
        <Shuffler min={state.config.min} max={state.config.max} />
        {mySecret !== null && (
          <p className="text-white/70">
            Your secret: <b className="font-mono text-2xl text-white">{mySecret}</b> 🔒
          </p>
        )}
        <p className="text-xl font-bold">Waiting for both secrets…</p>
        {status}
      </div>
    );
  }
  if (local && openGate !== gateKey) {
    return (
      <PassGate
        to={state.names[picker] ?? ""}
        hide={state.names[other(picker)] ?? ""}
        onReady={() => setOpenGate(gateKey)}
      />
    );
  }

  return (
    <form
      className="m-auto flex w-full flex-col items-center gap-4 text-center"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const err = await act({ type: "secret", value: Number(value) }, picker);
        setBusy(false);
        if (err) setError(err);
        else {
          setValue("");
          setShow(false);
        }
      }}
    >
      <p className="text-sm uppercase tracking-[0.3em] text-white/50">⚔️ Duel · {state.names[picker]}</p>
      <p className="text-2xl font-black">
        Hide your number
        <br />
        <span className="text-cyan-300">
          {state.config.min} – {state.config.max.toLocaleString()}
        </span>
      </p>
      <p className="-mt-2 text-xs text-white/40">Tip: the middle is the first place they&apos;ll look.</p>
      <SecretInput value={value} setValue={setValue} show={show} setShow={setShow} />
      {error && <p className="text-sm text-rose-300">{error}</p>}
      <button
        disabled={busy || value === ""}
        className="w-full rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-lg font-black disabled:opacity-40"
      >
        🔒 Lock it in
      </button>
      {!local && status}
    </form>
  );
}

function DuelGuessing({ state, controls, local, mySecret, act, now, me }: StageProps) {
  const d = state.duel!;
  const { min, max } = state.config;
  const turn = d.turn;
  const myTurn = controls(turn);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [shake, setShake] = useState(0);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const range = bounds(min, max, realGuesses(d.guesses[turn]));
  // Turns alternate, so the latest move belongs to whoever isn't on turn.
  const lastBy = other(turn);
  const latest = d.guesses[lastBy][d.guesses[lastBy].length - 1];
  const totalMoves = d.guesses.A.length + d.guesses.B.length;
  const isMe = (x: Seat) => !local && me === x;
  const label = (x: Seat) => (isMe(x) ? "You" : (state.names[x] ?? ""));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (value === "" || busy) return;
    setBusy(true);
    const err = await act({ type: "guess", value: Number(value) }, turn);
    setBusy(false);
    if (err) {
      setError(err);
      setShake((n) => n + 1);
    } else {
      setError("");
      setValue("");
    }
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* two racing lanes */}
      <div className="grid grid-cols-2 gap-2">
        {(["A", "B"] as const).map((x) => {
          const gs = d.guesses[x];
          const b = bounds(min, max, realGuesses(gs));
          const solved = gs.some((g) => g.hint === "correct");
          const left = Math.max(0, b.hi - b.lo + 1);
          return (
            <div
              key={x}
              className={`flex flex-col gap-1.5 rounded-2xl border p-3 transition ${
                solved
                  ? "border-emerald-300/60 bg-emerald-400/10"
                  : turn === x
                    ? "border-cyan-300/70 bg-cyan-400/10 shadow-[0_0_24px_rgba(34,211,238,0.25)]"
                    : "border-white/10 bg-white/5"
              }`}
            >
              <div className="flex items-baseline justify-between gap-1">
                <b className="truncate">{label(x)}</b>
                <span className="font-mono text-xs text-white/50">{gs.length} 🎯</span>
              </div>
              <RangeBar min={min} max={max} lo={b.lo} hi={b.hi} compact />
              <p className="text-xs text-white/60">{solved ? "✅ Cracked it!" : `${left.toLocaleString()} left`}</p>
              <div className="flex flex-wrap gap-1">
                {gs.slice(-4).map((g, i) => (
                  <span
                    key={i}
                    className={`rounded-full px-1.5 font-mono text-[11px] font-bold ${
                      g.hint === "higher"
                        ? "bg-cyan-400/15 text-cyan-200"
                        : g.hint === "lower"
                          ? "bg-orange-400/15 text-orange-200"
                          : g.hint === "correct"
                            ? "bg-emerald-400/20 text-emerald-200"
                            : "bg-white/10 text-white/50"
                    }`}
                  >
                    {g.value ?? "⏰"}
                    {g.hint === "higher" ? "⬆" : g.hint === "lower" ? "⬇" : g.hint === "correct" ? "✓" : ""}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {mySecret !== null && (
        <p className="-mt-1 text-center text-xs text-white/50">
          Your secret: <b className="font-mono text-sm text-white">{mySecret}</b> 🔒
        </p>
      )}

      {d.finalChance && (
        <p className="hilo-slam rounded-2xl border border-amber-300/50 bg-amber-400/15 px-4 py-3 text-center font-bold text-amber-100">
          🎯 {state.names[other(d.finalChance)]} cracked it!
          <span className="block text-lg">
            {isMe(d.finalChance) ? "You get" : `${state.names[d.finalChance]} gets`} one last shot to tie!
          </span>
        </p>
      )}

      {/* the latest move, slammed in */}
      {latest ? (
        <DuelMove key={totalMoves} g={latest} who={label(lastBy)} />
      ) : (
        <div className="grid h-20 place-items-center rounded-3xl border border-dashed border-white/15 text-white/50">
          {isMe(turn) ? "You go first ⚔️" : `${state.names[turn]} goes first ⚔️`}
        </div>
      )}

      <div className="flex items-center justify-center gap-3">
        <ShotClock
          key={`${totalMoves}-${d.deadline}`}
          deadline={d.deadline}
          total={(state.config.shotClock ?? 15) * 1000}
          now={now}
        />
        <p className="text-lg font-black">
          {myTurn ? (local ? `${state.names[turn]}, your shot` : "Your shot!") : `${state.names[turn]} is aiming…`}
        </p>
      </div>

      {myTurn ? (
        <form onSubmit={submit} className="flex flex-col gap-3">
          <div key={shake} className={shake ? "hilo-shake" : ""}>
            <input
              ref={inputRef}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              value={value}
              onChange={(e) => {
                setValue(e.target.value.replace(/[^\d-]/g, ""));
                setError("");
              }}
              placeholder={`${range.lo}–${range.hi}`}
              className="w-full rounded-3xl border-2 border-cyan-300/40 bg-white/5 py-4 text-center font-mono text-6xl font-black tabular-nums outline-none placeholder:text-3xl placeholder:text-white/20 focus:border-cyan-300"
            />
          </div>
          {error && <p className="text-center text-sm text-rose-300">{error}</p>}
          <button
            disabled={busy || value === ""}
            className="rounded-2xl bg-gradient-to-r from-cyan-500 to-violet-600 py-4 text-xl font-black disabled:opacity-40"
          >
            Fire 🎯
          </button>
        </form>
      ) : (
        <p className="text-center text-sm text-white/50">Their clock is ticking… 😈</p>
      )}
      {(controls("A") || controls("B")) && (
        <button
          onClick={() =>
            confirm("Give up this round? Your opponent wins it.") &&
            act({ type: "give-up" }, local ? turn : undefined)
          }
          className="text-xs text-white/30 hover:text-white/60"
        >
          Give up round
        </button>
      )}
    </div>
  );
}

function DuelMove({ g, who }: { g: DuelGuess; who: string }) {
  if (g.hint === "timeout") {
    return (
      <div className="hilo-slam grid h-20 place-items-center rounded-3xl border-2 border-white/20 bg-white/5 text-center">
        <span className="text-2xl font-black text-white/70">⏰ {who} ran out of time!</span>
      </div>
    );
  }
  if (g.hint === "correct") {
    return (
      <div className="hilo-slam relative grid h-20 place-items-center rounded-3xl border-2 border-emerald-300/60 bg-emerald-400/15 text-center">
        <Confetti />
        <span className="text-2xl font-black text-emerald-200">
          🎯 {who}: {g.value} — CRACKED!
        </span>
      </div>
    );
  }
  const up = g.hint === "higher";
  return (
    <div
      className={`hilo-slam flex h-20 items-center justify-center gap-3 rounded-3xl border-2 ${
        up ? "border-cyan-300/60 bg-cyan-400/10 text-cyan-200" : "border-orange-300/60 bg-orange-400/10 text-orange-200"
      }`}
    >
      <span className={`text-5xl font-black ${up ? "hilo-up" : "hilo-down"}`}>{up ? "⬆" : "⬇"}</span>
      <span className="text-left">
        <span className="block text-3xl font-black tracking-wide">{up ? "HIGHER" : "LOWER"}</span>
        <span className="block text-sm opacity-70">
          {who} guessed {g.value?.toLocaleString()}
        </span>
      </span>
    </div>
  );
}

/** Ring that empties as the shot clock runs down. */
function ShotClock({ deadline, total, now }: { deadline: number | null; total: number; now: () => number }) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = setInterval(() => setT(now()), 100);
    return () => clearInterval(id);
  }, [now]);
  const left = deadline === null ? total : Math.max(0, deadline - t);
  const frac = Math.min(1, left / total);
  const secs = Math.ceil(left / 1000);
  const urgent = secs <= 5;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={`relative grid size-16 shrink-0 place-items-center ${urgent ? "hourglass-urgent" : ""}`}
      role="timer"
      aria-label={`${secs} seconds left`}
    >
      <svg viewBox="0 0 64 64" className="absolute inset-0 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={urgent ? "#fb7185" : "#22d3ee"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: "stroke-dashoffset 0.1s linear" }}
        />
      </svg>
      <span className={`font-mono text-xl font-black tabular-nums ${urgent ? "text-rose-300" : ""}`}>{secs}</span>
    </div>
  );
}

function DuelRoundOver({ state, controls, act, local }: StageProps) {
  const r = state.rounds[state.rounds.length - 1];
  const canAdvance = local || controls("A") || controls("B");
  const nextFirst: Seat = (state.round + 1) % 2 === 1 ? "A" : "B";
  if (!r?.duel) return null;
  const w = r.winner;
  const loser = w === "draw" ? null : other(w);
  const headline =
    r.duel.how === "tied"
      ? `Both cracked it in ${r.duel.A.guesses}!`
      : r.duel.how === "missed-final"
        ? `${state.names[loser!]} missed the last shot!`
        : r.duel.how === "gave-up"
          ? `${state.names[loser!]} gave up`
          : `${state.names[w as Seat]} cracked it first!`;
  return (
    <div className="relative m-auto flex w-full flex-col items-center gap-5 text-center">
      {w !== "draw" && <Confetti />}
      <p className="hilo-slam text-6xl">{w === "draw" ? "🤝" : "🎯"}</p>
      <p className="text-2xl font-black">{headline}</p>
      <p className="text-lg text-amber-300">
        {w === "draw" ? "Round drawn" : `${state.names[w]} takes round ${state.rounds.length}`}
      </p>
      <RoundSummary round={r} names={state.names} n={state.rounds.length} />
      {canAdvance ? (
        <button onClick={() => act({ type: "next" })} className="w-full rounded-2xl bg-white py-4 text-lg font-black text-black">
          Round {state.round + 1} →
          <span className="block text-xs font-semibold text-black/50">{state.names[nextFirst]} shoots first</span>
        </button>
      ) : (
        <p className="text-white/50">Waiting for the players…</p>
      )}
    </div>
  );
}

/* ── pieces ────────────────────────────────────────────── */

/**
 * Hidden number entry. A plain text input with the digits painted over by dots —
 * NOT type="password", which makes browsers offer to save it as a login password.
 */
function SecretInput({
  value,
  setValue,
  show,
  setShow,
}: {
  value: string;
  setValue: (v: string) => void;
  show: boolean;
  setShow: (f: (x: boolean) => boolean) => void;
}) {
  return (
    <div className="relative w-full">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        data-form-type="other"
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/[^\d-]/g, ""))}
        placeholder="?"
        aria-label="Secret number"
        className={`w-full rounded-3xl border-2 border-white/15 bg-white/5 py-5 text-center font-mono text-6xl font-black tabular-nums outline-none caret-cyan-300 focus:border-cyan-400 ${
          show ? "" : "text-transparent selection:bg-transparent"
        }`}
      />
      {!show && value && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 grid place-items-center font-mono text-6xl font-black tracking-tight"
        >
          {"•".repeat(value.length)}
        </span>
      )}
      <button
        type="button"
        onClick={() => setShow((x) => !x)}
        className="absolute right-4 top-1/2 -translate-y-1/2 text-2xl opacity-60 hover:opacity-100"
        aria-label={show ? "Hide number" : "Show number"}
      >
        {show ? "🙈" : "👁️"}
      </button>
    </div>
  );
}

function HintBanner({ last, count, name, isGuesser }: { last?: Guess; count: number; name: string; isGuesser: boolean }) {
  if (!last) {
    return (
      <div className="grid h-28 place-items-center rounded-3xl border border-dashed border-white/15 text-white/50">
        {isGuesser ? "Make your first guess…" : `Waiting for ${name}'s first guess…`}
      </div>
    );
  }
  const up = last.hint === "higher";
  return (
    <div
      key={count}
      className={`hilo-slam flex h-28 items-center justify-center gap-4 rounded-3xl border-2 ${
        up ? "border-cyan-300/60 bg-cyan-400/10 text-cyan-200" : "border-orange-300/60 bg-orange-400/10 text-orange-200"
      }`}
    >
      <span className={`text-6xl font-black ${up ? "hilo-up" : "hilo-down"}`}>{up ? "⬆" : "⬇"}</span>
      <span className="text-left">
        <span className="block text-4xl font-black tracking-wide">{up ? "HIGHER" : "LOWER"}</span>
        <span className="block text-sm opacity-70">than {last.value.toLocaleString()}</span>
      </span>
    </div>
  );
}

function RangeBar({
  min,
  max,
  lo,
  hi,
  compact,
}: {
  min: number;
  max: number;
  lo: number;
  hi: number;
  compact?: boolean;
}) {
  const span = max - min || 1;
  const left = ((lo - min) / span) * 100;
  const width = Math.max(1.5, ((hi - lo) / span) * 100);
  if (compact) {
    return (
      <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
        <div
          className="absolute inset-y-0 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all duration-500"
          style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <div className="relative h-3 overflow-hidden rounded-full bg-white/10">
        <div
          className="absolute inset-y-0 rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all duration-500"
          style={{ left: `${left}%`, width: `${Math.min(width, 100 - left)}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-white/50">
        <span>{min.toLocaleString()}</span>
        <span className="font-semibold text-white/80">
          It&apos;s between {lo.toLocaleString()} and {hi.toLocaleString()}
        </span>
        <span>{max.toLocaleString()}</span>
      </div>
    </div>
  );
}

function GuessList({ guesses }: { guesses: Guess[] }) {
  if (!guesses.length) return null;
  return (
    <ul className="flex flex-wrap justify-center gap-2">
      {[...guesses].reverse().map((g, i) => (
        <li
          key={g.value}
          className={`rounded-full px-3 py-1 font-mono text-sm font-bold ${
            g.hint === "higher" ? "bg-cyan-400/15 text-cyan-200" : g.hint === "lower" ? "bg-orange-400/15 text-orange-200" : "bg-emerald-400/20 text-emerald-200"
          } ${i === 0 ? "ring-1 ring-white/40" : "opacity-80"}`}
        >
          {g.value.toLocaleString()} {g.hint === "higher" ? "⬆" : g.hint === "lower" ? "⬇" : "✓"}
        </li>
      ))}
    </ul>
  );
}

function Clock({ startedAt, deadline, now }: { startedAt: number | null; deadline: number | null; now: () => number }) {
  const [t, setT] = useState(() => now());
  useEffect(() => {
    const id = setInterval(() => setT(now()), 200);
    return () => clearInterval(id);
  }, [now]);
  const countdown = deadline !== null;
  const ms = countdown ? deadline - t : startedAt !== null ? t - startedAt : 0;
  const urgent = countdown && ms <= 10_000;
  return (
    <div className={`rounded-2xl py-2 ${urgent ? "hourglass-urgent bg-rose-500/20" : "bg-white/5"}`}>
      <div className={`font-mono text-3xl font-black tabular-nums ${urgent ? "text-rose-300" : ""}`}>{fmt(ms)}</div>
      <div className="text-[10px] uppercase tracking-[0.2em] text-white/40">{countdown ? "left" : "time"}</div>
    </div>
  );
}

function TurnCard({ t, names, big }: { t: TurnResult; names: PublicState["names"]; big?: boolean }) {
  const icon = t.solved ? "🎯" : t.reason === "timeout" ? "⏰" : "🏳️";
  return (
    <div className={`relative w-full rounded-3xl border ${t.solved ? "border-emerald-300/40 bg-emerald-400/10" : "border-rose-300/30 bg-rose-400/10"} p-5`}>
      {big && t.solved && <Confetti />}
      <p className={big ? "hilo-slam text-6xl" : "text-3xl"}>{icon}</p>
      <p className={`${big ? "text-2xl" : "text-lg"} font-black`}>
        {t.solved
          ? `${names[t.guesser]} found it!`
          : t.reason === "timeout"
            ? `Time's up for ${names[t.guesser]}!`
            : `${names[t.guesser]} gave up`}
      </p>
      <p className="mt-1 text-white/70">
        The number was <b className="font-mono text-white">{t.target.toLocaleString()}</b>
      </p>
      <p className="mt-2 font-mono text-sm text-white/60">
        {t.attempts} attempt{t.attempts === 1 ? "" : "s"} · {fmt(t.ms)}
      </p>
    </div>
  );
}

function RoundSummary({ round, names, n }: { round: PublicState["rounds"][number]; names: PublicState["names"]; n: number }) {
  const label = round.winner === "draw" ? "Draw" : `${names[round.winner]} takes it`;
  if (round.duel) {
    const d = round.duel;
    return (
      <div className="w-full rounded-2xl bg-white/5 p-3 text-left text-sm">
        <p className="mb-2 flex justify-between font-bold">
          <span>Round {n} · ⚔️</span>
          <span className={round.winner === "draw" ? "text-white/60" : "text-amber-300"}>{label}</span>
        </p>
        {(["A", "B"] as const).map((seat) => (
          <p key={seat} className={`flex justify-between ${round.winner === seat ? "text-white" : "text-white/60"}`}>
            <span>
              {round.winner === seat ? "👑 " : ""}
              {names[seat]} <span className="text-white/40">(hid {d[seat].secret})</span>
            </span>
            <span className="font-mono">
              {d[seat].solved ? `🎯 in ${d[seat].guesses}` : `${d[seat].guesses} guesses`}
            </span>
          </p>
        ))}
      </div>
    );
  }
  return (
    <div className="w-full rounded-2xl bg-white/5 p-3 text-left text-sm">
      <p className="mb-2 flex justify-between font-bold">
        <span>Round {n}</span>
        <span className={round.winner === "draw" ? "text-white/60" : "text-amber-300"}>{label}</span>
      </p>
      {round.turns.map((t) => (
        <p key={t.guesser} className={`flex justify-between ${round.winner === t.guesser ? "text-white" : "text-white/60"}`}>
          <span>
            {round.winner === t.guesser ? "👑 " : ""}
            {names[t.guesser]}
          </span>
          <span className="font-mono">
            {t.solved ? `${t.attempts} guesses · ${fmt(t.ms)}` : t.reason === "timeout" ? "⏰ ran out" : "🏳️ gave up"}
          </span>
        </p>
      ))}
    </div>
  );
}

/** Digits flicking past while the other player picks. */
function Shuffler({ min, max }: { min: number; max: number }) {
  const [n, setN] = useState(min);
  useEffect(() => {
    const id = setInterval(() => setN(min + Math.floor(Math.random() * (max - min + 1))), 90);
    return () => clearInterval(id);
  }, [min, max]);
  return <p className="font-mono text-7xl font-black tabular-nums text-white/30 blur-[1px]">{n}</p>;
}

function Confetti() {
  const parts = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => ({
        e: ["🎯", "✨", "🎉", "⭐", "💥"][i % 5],
        x: Math.cos((i / 18) * Math.PI * 2) * (90 + (i % 3) * 40),
        y: Math.sin((i / 18) * Math.PI * 2) * (70 + (i % 4) * 30),
        r: (i * 47) % 180,
      })),
    [],
  );
  return (
    <div className="pointer-events-none absolute left-1/2 top-10">
      {parts.map((p, i) => (
        <span
          key={i}
          className="particle absolute text-2xl"
          style={{ "--x": `${p.x}px`, "--y": `${p.y}px`, "--r": `${p.r}deg` } as CSSProperties}
        >
          {p.e}
        </span>
      ))}
    </div>
  );
}
