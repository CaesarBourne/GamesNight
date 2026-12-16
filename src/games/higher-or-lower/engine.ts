/**
 * Higher or Lower — server-authoritative rules.
 *
 * The match is split in two:
 *  - `PublicState` is what every phone may see (polled by both players).
 *  - `PrivateState` (seat tokens + the current secret) never leaves the server;
 *    the secret only becomes public in a turn result once the turn is over.
 *
 * Every change goes through `applyAction`, a pure function the API runs on the
 * latest stored state (with a version check), so simultaneous taps are safe.
 *
 * Two modes:
 *  - "duel" (default): both pick a secret, then alternate ONE guess each at the
 *    other's number with a shot clock per guess. First to crack it wins — but
 *    if the player who went first cracks it, the other gets one final guess to
 *    tie (equal turns). The first guesser alternates between rounds.
 *  - "attack" (Time Attack): one picks, the other guesses as often as they like
 *    (optionally against a turn timer); swap; fewer attempts wins, time breaks ties.
 */

export type Seat = "A" | "B";
export type Hint = "higher" | "lower" | "correct";
export type Phase = "lobby" | "setting" | "guessing" | "turn-over" | "round-over" | "match-over";

export type Mode = "duel" | "attack";

export type Config = {
  /** Missing on matches created before Duel existed → treated as "attack". */
  mode?: Mode;
  min: number;
  max: number;
  /** Time Attack: seconds per guessing turn, or null for no limit. */
  timeLimit: number | null;
  /** Duel: seconds for each single guess. */
  shotClock?: number;
  bestOf: 1 | 3;
};

export type Guess = { value: number; hint: Hint };
/** Duel guesses can also be a missed turn (shot clock ran out). */
export type DuelGuess = { value: number | null; hint: Hint | "timeout" };

export type DuelLine = { guesses: number; solved: boolean; secret: number };
export type DuelRound = {
  A: DuelLine;
  B: DuelLine;
  how: "cracked" | "tied" | "missed-final" | "gave-up";
};

export type DuelState = {
  first: Seat;
  turn: Seat;
  deadline: number | null;
  ready: { A: boolean; B: boolean };
  /** guesses[A] = A's guesses at B's number. Hints are public; secrets aren't. */
  guesses: { A: DuelGuess[]; B: DuelGuess[] };
  /** Set when the first guesser cracked it: the other seat's equalizing last guess. */
  finalChance: Seat | null;
};

export type TurnResult = {
  setter: Seat;
  guesser: Seat;
  solved: boolean;
  attempts: number;
  ms: number;
  target: number;
  reason: "correct" | "timeout" | "gave-up";
};

export type RoundResult = { winner: Seat | "draw"; turns: TurnResult[]; duel?: DuelRound };

export type PublicState = {
  config: Config;
  /** Pass-and-play on one phone (both seats on one device). */
  local: boolean;
  names: { A: string; B: string | null };
  phase: Phase;
  round: number;
  turn: 0 | 1;
  setter: Seat;
  guesser: Seat;
  startedAt: number | null;
  deadline: number | null;
  guesses: Guess[];
  lastTurn: TurnResult | null;
  roundTurns: TurnResult[];
  rounds: RoundResult[];
  score: { A: number; B: number };
  winner: Seat | "draw" | null;
  /** Set when the match ended because a player resigned or left. */
  forfeit: Seat | null;
  /** Duel mode only. */
  duel: DuelState | null;
};

export type PrivateState = {
  tokens: { A: string; B: string | null };
  /** Time Attack: the current setter's number. */
  target: number | null;
  /** Duel: each seat's own secret (the number the OTHER seat is hunting). */
  secrets?: { A: number | null; B: number | null };
};

export type Action =
  | { type: "join"; name: string }
  | { type: "secret"; value: number }
  | { type: "guess"; value: number }
  | { type: "give-up" }
  | { type: "next" }
  | { type: "rematch" }
  | { type: "resign" };

export type Outcome =
  | { ok: true; pub: PublicState; priv: PrivateState; token?: string }
  | { ok: false; error: string };

export const PRESETS: { label: string; min: number; max: number }[] = [
  { label: "Easy", min: 1, max: 20 },
  { label: "Normal", min: 1, max: 100 },
  { label: "Hard", min: 1, max: 1000 },
];
export const TIME_LIMITS: (number | null)[] = [null, 30, 60, 120, 300];
export const SHOT_CLOCKS = [10, 15, 20, 30];
export const isDuel = (c: Config) => c.mode === "duel";
export const NUMBER_LIMIT = 1_000_000;

export const other = (s: Seat): Seat => (s === "A" ? "B" : "A");
/** Players alternate who picks first each round. */
const firstSetter = (round: number): Seat => (round % 2 === 1 ? "A" : "B");

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 24);
  return name || null;
}

export function parseConfig(raw: unknown): Config | null {
  const r = (raw ?? {}) as Partial<Config>;
  const min = Number(r.min);
  const max = Number(r.max);
  const timeLimit = r.timeLimit == null ? null : Number(r.timeLimit);
  const bestOf = Number(r.bestOf);
  const mode: Mode = r.mode === "attack" ? "attack" : "duel";
  const shotClock = r.shotClock == null ? 15 : Number(r.shotClock);
  if (!SHOT_CLOCKS.includes(shotClock)) return null;
  if (!Number.isInteger(min) || !Number.isInteger(max)) return null;
  if (Math.abs(min) > NUMBER_LIMIT || Math.abs(max) > NUMBER_LIMIT || max - min < 1) return null;
  if (!TIME_LIMITS.includes(timeLimit)) return null;
  if (bestOf !== 1 && bestOf !== 3) return null;
  return { mode, min, max, timeLimit, shotClock, bestOf };
}

export function newMatch(
  config: Config,
  names: { A: string; B: string | null },
  local: boolean,
  tokens: PrivateState["tokens"],
): { pub: PublicState; priv: PrivateState } {
  const pub: PublicState = {
    config,
    local,
    names,
    phase: names.B ? "setting" : "lobby",
    round: 1,
    turn: 0,
    setter: firstSetter(1),
    guesser: other(firstSetter(1)),
    startedAt: null,
    deadline: null,
    guesses: [],
    lastTurn: null,
    roundTurns: [],
    rounds: [],
    score: { A: 0, B: 0 },
    winner: null,
    forfeit: null,
    duel: isDuel(config) ? freshDuel(1) : null,
  };
  return { pub, priv: { tokens, target: null, secrets: { A: null, B: null } } };
}

/** Which seat a token belongs to (constant-time-ish compare isn't needed: tokens are random). */
export function seatOf(priv: PrivateState, token: string | null): Seat | null {
  if (!token) return null;
  if (token === priv.tokens.A) return "A";
  if (priv.tokens.B && token === priv.tokens.B) return "B";
  return null;
}

/* ── turn / round bookkeeping ──────────────────────────── */

function roundWinner(turns: TurnResult[]): Seat | "draw" {
  const [x, y] = turns;
  if (!x || !y) return "draw";
  if (x.solved !== y.solved) return x.solved ? x.guesser : y.guesser;
  if (!x.solved) return "draw";
  if (x.attempts !== y.attempts) return x.attempts < y.attempts ? x.guesser : y.guesser;
  if (x.ms !== y.ms) return x.ms < y.ms ? x.guesser : y.guesser; // time breaks ties
  return "draw";
}

function matchWinner(pub: PublicState): Seat | "draw" | null {
  const { A, B } = pub.score;
  if (pub.config.bestOf === 1) return pub.rounds.length >= 1 ? (A > B ? "A" : B > A ? "B" : "draw") : null;
  if (A >= 2) return "A";
  if (B >= 2) return "B";
  if (pub.rounds.length >= 3) return A > B ? "A" : B > A ? "B" : "draw";
  return null;
}

function finishTurn(
  pub: PublicState,
  priv: PrivateState,
  reason: TurnResult["reason"],
  now: number,
): { pub: PublicState; priv: PrivateState } {
  const elapsed = pub.startedAt === null ? 0 : now - pub.startedAt;
  const limitMs = pub.config.timeLimit ? pub.config.timeLimit * 1000 : Infinity;
  const result: TurnResult = {
    setter: pub.setter,
    guesser: pub.guesser,
    solved: reason === "correct",
    attempts: pub.guesses.length,
    ms: Math.min(elapsed, limitMs),
    target: priv.target ?? 0,
    reason,
  };
  const roundTurns = [...pub.roundTurns, result];
  let next: PublicState = { ...pub, lastTurn: result, roundTurns, deadline: null };

  if (pub.turn === 0) {
    next = { ...next, phase: "turn-over" };
  } else {
    const winner = roundWinner(roundTurns);
    const score = { ...pub.score };
    if (winner !== "draw") score[winner]++;
    next = { ...next, rounds: [...pub.rounds, { winner, turns: roundTurns }], score };
    const mw = matchWinner(next);
    next = mw ? { ...next, phase: "match-over", winner: mw } : { ...next, phase: "round-over" };
  }
  return { pub: next, priv: { ...priv, target: null } };
}

function startTurn(pub: PublicState, round: number, turn: 0 | 1): PublicState {
  const setter = turn === 0 ? firstSetter(round) : other(firstSetter(round));
  return {
    ...pub,
    phase: "setting",
    round,
    turn,
    setter,
    guesser: other(setter),
    startedAt: null,
    deadline: null,
    guesses: [],
    ...(turn === 0 ? { roundTurns: [], lastTurn: null } : {}),
  };
}

/** Apply time-based changes (a guessing turn whose clock ran out). */
export function tick(pub: PublicState, priv: PrivateState, now: number) {
  if (pub.phase !== "guessing") return null;
  if (pub.duel) {
    // An expired shot clock costs the player on turn that one guess. The next
    // player gets a full clock from now — so if both phones were away for a
    // while, they come back to one missed guess, not a pile of them.
    const d = pub.duel;
    if (d.deadline === null || now < d.deadline) return null;
    return duelStep(pub, priv, d.turn, null, now + shotMs(pub));
  }
  if (pub.deadline !== null && now >= pub.deadline) {
    return finishTurn(pub, priv, "timeout", now);
  }
  return null;
}

/* ── duel ──────────────────────────────────────────────── */

function freshDuel(round: number): DuelState {
  const first = firstSetter(round);
  return {
    first,
    turn: first,
    deadline: null,
    ready: { A: false, B: false },
    guesses: { A: [], B: [] },
    finalChance: null,
  };
}

function startDuelRound(pub: PublicState, round: number): PublicState {
  return { ...pub, phase: "setting", round, duel: freshDuel(round), lastTurn: null, roundTurns: [] };
}

const shotMs = (pub: PublicState) => (pub.config.shotClock ?? 15) * 1000;

function finishDuel(
  pub: PublicState,
  priv: PrivateState,
  winner: Seat | "draw",
  how: DuelRound["how"],
): { pub: PublicState; priv: PrivateState } {
  const d = pub.duel!;
  const secrets = priv.secrets ?? { A: null, B: null };
  const line = (seat: Seat): DuelLine => ({
    guesses: d.guesses[seat].length,
    solved: d.guesses[seat].some((g) => g.hint === "correct"),
    secret: secrets[seat] ?? 0,
  });
  const result: RoundResult = { winner, turns: [], duel: { A: line("A"), B: line("B"), how } };
  const score = { ...pub.score };
  if (winner !== "draw") score[winner]++;
  let next: PublicState = {
    ...pub,
    duel: { ...d, deadline: null },
    rounds: [...pub.rounds, result],
    score,
  };
  const mw = matchWinner(next);
  next = mw ? { ...next, phase: "match-over", winner: mw } : { ...next, phase: "round-over" };
  return { pub: next, priv: { ...priv, secrets: { A: null, B: null } } };
}

/**
 * One duel guess by `seat` (value null = the shot clock ran out). Equal-turns
 * rule: cracking it while ahead on guesses gives the other seat a last shot.
 */
function duelStep(
  pub: PublicState,
  priv: PrivateState,
  seat: Seat,
  value: number | null,
  nextDeadline: number,
): { pub: PublicState; priv: PrivateState } {
  const d = pub.duel!;
  const opp = other(seat);
  const target = priv.secrets?.[opp] ?? null;
  const hint: DuelGuess["hint"] =
    value === null ? "timeout" : value === target ? "correct" : target! > value ? "higher" : "lower";
  const guesses = { ...d.guesses, [seat]: [...d.guesses[seat], { value, hint }] };
  const withGuess: PublicState = { ...pub, duel: { ...d, guesses } };

  if (d.finalChance === seat) {
    // The equalizing last shot.
    return hint === "correct"
      ? finishDuel(withGuess, priv, "draw", "tied")
      : finishDuel(withGuess, priv, opp, "missed-final");
  }
  if (hint === "correct") {
    if (guesses[seat].length > guesses[opp].length) {
      // Cracked it first, but the opponent hasn't had as many turns — one last shot.
      return {
        pub: { ...withGuess, duel: { ...withGuess.duel!, turn: opp, finalChance: opp, deadline: nextDeadline } },
        priv,
      };
    }
    return finishDuel(withGuess, priv, seat, "cracked");
  }
  return { pub: { ...withGuess, duel: { ...withGuess.duel!, turn: opp, deadline: nextDeadline } }, priv };
}

/* ── actions ───────────────────────────────────────────── */

export function applyAction(
  pub0: PublicState,
  priv0: PrivateState,
  seat: Seat | null,
  action: Action,
  now: number,
  newToken: () => string,
): Outcome {
  // Settle an expired clock first so late guesses are judged against reality.
  const ticked = tick(pub0, priv0, now);
  const pub = ticked?.pub ?? pub0;
  const priv = ticked?.priv ?? priv0;
  const fail = (error: string): Outcome => ({ ok: false, error });

  if (action.type === "join") {
    if (pub.names.B) return fail("This match already has two players.");
    const name = cleanName(action.name);
    if (!name) return fail("Enter your name.");
    const token = newToken();
    return {
      ok: true,
      token,
      pub: { ...pub, names: { ...pub.names, B: name }, phase: "setting" },
      priv: { ...priv, tokens: { ...priv.tokens, B: token } },
    };
  }

  if (!seat) return fail("You're watching this match — only the two players can play.");
  const { min, max } = pub.config;
  const inRange = (v: number) => Number.isInteger(v) && v >= min && v <= max;

  switch (action.type) {
    case "secret": {
      if (pub.duel) {
        if (pub.phase !== "setting" || pub.duel.ready[seat]) return fail("Your number is already locked in.");
        if (!inRange(action.value)) return fail(`Pick a whole number from ${min} to ${max}.`);
        const ready = { ...pub.duel.ready, [seat]: true };
        const secrets = { A: null, B: null, ...priv.secrets, [seat]: action.value };
        const both = ready.A && ready.B;
        return {
          ok: true,
          pub: {
            ...pub,
            phase: both ? "guessing" : "setting",
            startedAt: both ? now : pub.startedAt,
            duel: { ...pub.duel, ready, deadline: both ? now + shotMs(pub) : null },
          },
          priv: { ...priv, secrets },
        };
      }
      if (pub.phase !== "setting") return fail("The number is already locked in.");
      if (seat !== pub.setter) return fail(`It's ${pub.names[pub.setter]}'s turn to pick.`);
      if (!inRange(action.value)) return fail(`Pick a whole number from ${min} to ${max}.`);
      const limit = pub.config.timeLimit;
      return {
        ok: true,
        pub: { ...pub, phase: "guessing", startedAt: now, deadline: limit ? now + limit * 1000 : null, guesses: [] },
        priv: { ...priv, target: action.value },
      };
    }

    case "guess": {
      if (pub.duel) {
        if (pub.phase !== "guessing") return fail(ticked ? "Time's up!" : "Not guessing right now.");
        if (seat !== pub.duel.turn) {
          return fail(ticked ? "Too slow — your shot clock ran out!" : `It's ${pub.names[pub.duel.turn]}'s turn.`);
        }
        if (!inRange(action.value)) return fail(`Guess a whole number from ${min} to ${max}.`);
        if (pub.duel.guesses[seat].some((g) => g.value === action.value)) {
          return fail(`You already guessed ${action.value}.`);
        }
        return { ok: true, ...duelStep(pub, priv, seat, action.value, now + shotMs(pub)) };
      }
      if (ticked && ticked.pub.phase !== "guessing") return fail("Time's up!");
      if (pub.phase !== "guessing" || priv.target === null) return fail("No number to guess right now.");
      if (seat !== pub.guesser) return fail(`It's ${pub.names[pub.guesser]}'s turn to guess.`);
      if (!inRange(action.value)) return fail(`Guess a whole number from ${min} to ${max}.`);
      if (pub.guesses.some((g) => g.value === action.value)) return fail(`You already guessed ${action.value}.`);
      const t = priv.target;
      const hint: Hint = action.value === t ? "correct" : t > action.value ? "higher" : "lower";
      const withGuess = { ...pub, guesses: [...pub.guesses, { value: action.value, hint }] };
      if (hint === "correct") return { ok: true, ...finishTurn(withGuess, priv, "correct", now) };
      return { ok: true, pub: withGuess, priv };
    }

    case "give-up": {
      if (pub.duel) {
        if (pub.phase !== "guessing") return fail("Nothing to give up.");
        return { ok: true, ...finishDuel(pub, priv, other(seat), "gave-up") };
      }
      if (pub.phase !== "guessing") return fail("Nothing to give up.");
      if (seat !== pub.guesser) return fail("Only the guesser can give up.");
      return { ok: true, ...finishTurn(pub, priv, "gave-up", now) };
    }

    case "next": {
      if (pub.phase === "turn-over") return { ok: true, pub: startTurn(pub, pub.round, 1), priv };
      if (pub.phase === "round-over") {
        if (pub.duel) return { ok: true, pub: startDuelRound(pub, pub.round + 1), priv };
        return { ok: true, pub: startTurn(pub, pub.round + 1, 0), priv };
      }
      // Already moved on (the other player tapped first) — not an error.
      return ticked ? { ok: true, pub, priv } : fail("Already moved on.");
    }

    case "rematch": {
      if (pub.phase !== "match-over") return fail("The match isn't over yet.");
      if (pub.duel) {
        const reset = { ...pub, rounds: [], score: { A: 0, B: 0 }, winner: null, forfeit: null };
        return { ok: true, pub: startDuelRound(reset, 1), priv: { ...priv, secrets: { A: null, B: null } } };
      }
      const fresh = startTurn(
        { ...pub, rounds: [], score: { A: 0, B: 0 }, winner: null, forfeit: null },
        1,
        0,
      );
      return { ok: true, pub: fresh, priv: { ...priv, target: null } };
    }

    case "resign": {
      if (pub.phase === "match-over") return fail("The match is already over.");
      if (!pub.names.B) return fail("Nobody has joined yet.");
      const loser = seat;
      return {
        ok: true,
        pub: {
          ...pub,
          phase: "match-over",
          winner: other(loser),
          forfeit: loser,
          deadline: null,
          duel: pub.duel ? { ...pub.duel, deadline: null } : null,
        },
        priv: { ...priv, target: null, secrets: { A: null, B: null } },
      };
    }
  }
}

/* ── whose move is it (for "your turn" alerts) ─────────── */

/** What `seat` has to do right now (changes with each new thing), or null while waiting on the opponent. */
export function turnKey(pub: PublicState, seat: Seat): string | null {
  const d = pub.duel;
  if (d) {
    if (pub.phase === "setting") return d.ready[seat] ? null : `${pub.round}-set`;
    if (pub.phase !== "guessing") return null;
    return d.turn === seat ? `${pub.round}-${d.guesses.A.length + d.guesses.B.length}` : null;
  }
  if (pub.phase === "setting") return pub.setter === seat ? `${pub.round}-${pub.turn}-set` : null;
  if (pub.phase === "guessing") return pub.guesser === seat ? `${pub.round}-${pub.turn}-guess` : null;
  return null;
}

/** Lock-screen notification text for `seat`'s turn. */
export function turnMessage(pub: PublicState, seat: Seat): { title: string; body: string } {
  const opp = pub.names[other(seat)] ?? "Your opponent";
  const title = "🔼 Your turn — Higher or Lower";
  if (pub.phase === "setting") {
    if (pub.duel) return { title, body: pub.round === 1 ? `${opp} joined — set your secret number!` : "New round — set your secret number!" };
    return { title, body: `Set a secret number for ${opp} to guess.` };
  }
  if (pub.duel) {
    const last = pub.duel.guesses[other(seat)].at(-1);
    if (last?.hint === "timeout") return { title, body: `${opp} ran out of time. Your guess!` };
    if (last) return { title, body: `${opp} guessed ${last.value}. Your guess!` };
    return { title, body: "Your guess!" };
  }
  return { title, body: `${opp} has set the number — start guessing!` };
}
