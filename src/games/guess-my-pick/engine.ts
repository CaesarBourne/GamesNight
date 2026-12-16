/**
 * Guess My Pick — pure game rules (no I/O). The server runs these; phones only
 * see `PublicState`. Each player's pick lives in `PrivateState.picks` and is
 * only revealed (in `rounds`) once the round is over.
 *
 * A round: both players secretly pick a celebrity / fictional character /
 * famous person. Then they take turns. On your turn you either ask a yes/no
 * question about the other's pick (they answer) or make a guess. Every turn
 * uses one of your `questions` — and your last one must be a guess.
 * Equal turns: if the player who started guesses right, the other gets one
 * final guess to tie.
 */

export type Seat = "A" | "B";
export type Kind = "celebrity" | "character" | "figure";
/** `custom` = the answerer typed their own short reply (in `note`). */
export type Answer = "yes" | "no" | "sometimes" | "unknown" | "custom";
export type Phase = "lobby" | "picking" | "playing" | "round-over" | "match-over";

export type Config = {
  /** Turns (questions + guesses) each player gets per round. */
  questions: number;
  bestOf: 1 | 3;
  /** Show what kind of pick it is (celebrity / character / figure) as a free clue. */
  showKind: boolean;
};

export type Entry =
  | { by: Seat; type: "question"; text: string; answer: Answer; note?: string }
  | { by: Seat; type: "guess"; text: string; correct: boolean };

export type Pending = { by: Seat; type: "question" | "guess"; text: string } | null;

export type RoundResult = {
  winner: Seat | "draw";
  picks: { A: string; B: string };
  kinds: { A: Kind; B: Kind };
  used: { A: number; B: number };
  solved: { A: boolean; B: boolean };
};

export type PublicState = {
  v: 1;
  local: boolean;
  names: { A: string; B: string | null };
  config: Config;
  phase: Phase;
  round: number;
  score: { A: number; B: number };
  /** Who took the first turn this round. */
  first: Seat;
  turn: Seat;
  ready: { A: boolean; B: boolean };
  /** Kinds are public only when `config.showKind`. */
  kinds: { A: Kind | null; B: Kind | null };
  pending: Pending;
  log: Entry[];
  used: { A: number; B: number };
  /** `solved.A` = A has guessed B's pick. */
  solved: { A: boolean; B: boolean };
  /** Set when the first player cracked it: the other gets one last guess. */
  finalChance: Seat | null;
  rounds: RoundResult[];
  winner: Seat | "draw" | null;
  forfeit: Seat | null;
};

export type PrivateState = {
  tokens: { A: string; B: string | null };
  picks: { A: string | null; B: string | null };
  /** Private until the round ends, unless `showKind`. */
  kinds: { A: Kind | null; B: Kind | null };
};

export type Action =
  | { type: "join"; name: string }
  | { type: "pick"; text: string; kind: Kind }
  | { type: "ask"; text: string }
  | { type: "answer"; answer: Answer; note?: string }
  | { type: "guess"; text: string }
  | { type: "judge"; correct: boolean }
  | { type: "next" }
  | { type: "rematch" }
  | { type: "resign" };

export type Outcome =
  | { ok: true; pub: PublicState; priv: PrivateState; token?: string }
  | { ok: false; error: string };

export const QUESTION_LIMITS = [10, 15, 20, 30];
/** Max length of a typed-in answer. */
export const NOTE_MAX = 30;
export const KINDS: { id: Kind; label: string; emoji: string }[] = [
  { id: "celebrity", label: "Celebrity", emoji: "🌟" },
  { id: "character", label: "Fictional character", emoji: "🧙" },
  { id: "figure", label: "Famous figure", emoji: "🏛️" },
];
export const ANSWERS: { id: Answer; label: string; emoji: string }[] = [
  { id: "yes", label: "Yes", emoji: "✅" },
  { id: "no", label: "No", emoji: "❌" },
  { id: "sometimes", label: "Sort of", emoji: "🤏" },
  { id: "unknown", label: "Don't know", emoji: "🤷" },
];

export const other = (s: Seat): Seat => (s === "A" ? "B" : "A");
const firstOf = (round: number): Seat => (round % 2 === 1 ? "A" : "B");

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 24);
  return name || null;
}

export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.trim().replace(/\s+/g, " ").slice(0, max);
  return t || null;
}

export function parseConfig(raw: unknown): Config | null {
  const r = (raw ?? {}) as Partial<Config>;
  const questions = Number(r.questions ?? 20);
  if (!QUESTION_LIMITS.includes(questions)) return null;
  const bestOf = Number(r.bestOf ?? 1);
  if (bestOf !== 1 && bestOf !== 3) return null;
  return { questions, bestOf, showKind: r.showKind !== false };
}

/* ── matching guesses ──────────────────────────────────── */

/** "  Beyoncé Knowles!" → "beyonce knowles"; drops a leading "the". */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** Clearly the same name (ignoring case, accents, punctuation and a small typo)? */
export function sameName(guess: string, pick: string): boolean {
  const g = normalize(guess);
  const p = normalize(pick);
  if (!g || !p) return false;
  if (g === p || g.replace(/ /g, "") === p.replace(/ /g, "")) return true;
  const allowed = p.length >= 12 ? 2 : p.length >= 6 ? 1 : 0;
  return allowed > 0 && editDistance(g, p) <= allowed;
}

/* ── setup ─────────────────────────────────────────────── */

const freshRound = (pub: PublicState, round: number): PublicState => ({
  ...pub,
  phase: "picking",
  round,
  first: firstOf(round),
  turn: firstOf(round),
  ready: { A: false, B: false },
  kinds: { A: null, B: null },
  pending: null,
  log: [],
  used: { A: 0, B: 0 },
  solved: { A: false, B: false },
  finalChance: null,
});

const emptyPrivate = (tokens: PrivateState["tokens"]): PrivateState => ({
  tokens,
  picks: { A: null, B: null },
  kinds: { A: null, B: null },
});

export function newMatch(
  config: Config,
  names: { A: string; B: string | null },
  local: boolean,
  tokens: { A: string; B: string | null },
): { pub: PublicState; priv: PrivateState } {
  const base: PublicState = {
    v: 1,
    local,
    names,
    config,
    phase: "lobby",
    round: 1,
    score: { A: 0, B: 0 },
    first: "A",
    turn: "A",
    ready: { A: false, B: false },
    kinds: { A: null, B: null },
    pending: null,
    log: [],
    used: { A: 0, B: 0 },
    solved: { A: false, B: false },
    finalChance: null,
    rounds: [],
    winner: null,
    forfeit: null,
  };
  const pub = local ? freshRound(base, 1) : base;
  return { pub, priv: emptyPrivate(tokens) };
}

export function seatOf(priv: PrivateState, token: string | null): Seat | null {
  if (!token) return null;
  if (token === priv.tokens.A) return "A";
  if (priv.tokens.B && token === priv.tokens.B) return "B";
  return null;
}

/* ── turns ─────────────────────────────────────────────── */

/** Turns a player may still take this round. */
export const turnsLeft = (pub: PublicState, s: Seat) => pub.config.questions - pub.used[s];

function matchWinner(score: { A: number; B: number }, rounds: number, bestOf: 1 | 3): Seat | "draw" | null {
  if (bestOf === 1) return score.A > score.B ? "A" : score.B > score.A ? "B" : "draw";
  if (score.A >= 2) return "A";
  if (score.B >= 2) return "B";
  if (rounds >= 3) return score.A > score.B ? "A" : score.B > score.A ? "B" : "draw";
  return null;
}

function finishRound(pub: PublicState, priv: PrivateState, winner: Seat | "draw"): Outcome {
  const result: RoundResult = {
    winner,
    picks: { A: priv.picks.A ?? "?", B: priv.picks.B ?? "?" },
    kinds: { A: priv.kinds.A ?? "celebrity", B: priv.kinds.B ?? "celebrity" },
    used: pub.used,
    solved: pub.solved,
  };
  const score = winner === "draw" ? pub.score : { ...pub.score, [winner]: pub.score[winner] + 1 };
  const rounds = [...pub.rounds, result];
  const done = matchWinner(score, rounds.length, pub.config.bestOf);
  return {
    ok: true,
    pub: {
      ...pub,
      score,
      rounds,
      pending: null,
      finalChance: null,
      phase: done ? "match-over" : "round-over",
      winner: done,
    },
    // The picks now live in the public round result; clear the private copy.
    priv: { ...priv, picks: { A: null, B: null }, kinds: { A: null, B: null } },
  };
}

/** A turn by `by` just resolved (question answered, or guess judged). */
function afterTurn(pub0: PublicState, priv: PrivateState, by: Seat, entry: Entry): Outcome {
  const used = { ...pub0.used, [by]: pub0.used[by] + 1 };
  const correct = entry.type === "guess" && entry.correct;
  const solved = correct ? { ...pub0.solved, [by]: true } : pub0.solved;
  const pub: PublicState = { ...pub0, used, solved, log: [...pub0.log, entry], pending: null };
  const opp = other(by);

  if (pub0.finalChance === by) {
    // The last-chance guess is in: tie if they got it, else the first player wins.
    return finishRound(pub, priv, correct ? "draw" : opp);
  }
  if (correct) {
    // Equal turns: if the starter cracked it, the other gets one last guess (if they have a turn left).
    if (by === pub.first && turnsLeft(pub, opp) > 0) {
      return { ok: true, pub: { ...pub, finalChance: opp, turn: opp }, priv };
    }
    return finishRound(pub, priv, by);
  }
  const leftBy = turnsLeft(pub, by);
  const leftOpp = turnsLeft(pub, opp);
  if (leftBy <= 0 && leftOpp <= 0) return finishRound(pub, priv, "draw"); // nobody got it
  return { ok: true, pub: { ...pub, turn: leftOpp > 0 ? opp : by }, priv };
}

/* ── actions ───────────────────────────────────────────── */

export function applyAction(
  pub: PublicState,
  priv: PrivateState,
  seat: Seat | null,
  action: Action,
  newToken: () => string,
): Outcome {
  const fail = (error: string): Outcome => ({ ok: false, error });

  if (action.type === "join") {
    if (pub.names.B) return fail("This match already has two players.");
    const name = cleanName(action.name);
    if (!name) return fail("Enter your name.");
    if (name.toLowerCase() === pub.names.A.toLowerCase()) return fail(`${pub.names.A} is taken — use another name.`);
    const token = newToken();
    return {
      ok: true,
      token,
      pub: freshRound({ ...pub, names: { ...pub.names, B: name } }, 1),
      priv: { ...priv, tokens: { ...priv.tokens, B: token } },
    };
  }

  if (!seat) return fail("You're watching this match — only the two players can play.");
  const opp = other(seat);

  switch (action.type) {
    case "pick": {
      if (pub.phase !== "picking") return fail("Picks are locked for this round.");
      if (pub.ready[seat]) return fail("Your pick is already locked in — it can't be changed.");
      const text = cleanText(action.text, 60);
      if (!text || normalize(text).length < 2) return fail("Type who you're thinking of.");
      if (!KINDS.some((k) => k.id === action.kind)) return fail("Choose what kind of pick it is.");
      const ready = { ...pub.ready, [seat]: true };
      const both = ready.A && ready.B;
      const kinds = { ...priv.kinds, [seat]: action.kind };
      return {
        ok: true,
        pub: {
          ...pub,
          ready,
          phase: both ? "playing" : "picking",
          kinds: pub.config.showKind ? { ...pub.kinds, [seat]: action.kind } : pub.kinds,
        },
        priv: { ...priv, picks: { ...priv.picks, [seat]: text }, kinds },
      };
    }

    case "ask": {
      if (pub.phase !== "playing") return fail("The round isn't on.");
      if (pub.pending) return fail("Wait for the answer first.");
      if (pub.turn !== seat) return fail(`It's ${pub.names[pub.turn]}'s turn.`);
      if (pub.finalChance === seat) return fail("Last chance — you can only guess now.");
      if (turnsLeft(pub, seat) <= 1) return fail("That's your last turn — make a guess!");
      const text = cleanText(action.text, 140);
      if (!text) return fail("Type a yes/no question.");
      return { ok: true, pub: { ...pub, pending: { by: seat, type: "question", text } }, priv };
    }

    case "answer": {
      const p = pub.pending;
      if (pub.phase !== "playing" || !p || p.type !== "question") return fail("There's no question to answer.");
      if (p.by === seat) return fail(`${pub.names[opp]} has to answer that.`);
      if (action.answer === "custom") {
        const note = cleanText(action.note, NOTE_MAX);
        if (!note) return fail("Type your answer.");
        return afterTurn(pub, priv, p.by, { by: p.by, type: "question", text: p.text, answer: "custom", note });
      }
      if (!ANSWERS.some((a) => a.id === action.answer)) return fail("Pick an answer.");
      return afterTurn(pub, priv, p.by, { by: p.by, type: "question", text: p.text, answer: action.answer });
    }

    case "guess": {
      if (pub.phase !== "playing") return fail("The round isn't on.");
      if (pub.pending) return fail("Wait for the answer first.");
      if (pub.turn !== seat) return fail(`It's ${pub.names[pub.turn]}'s turn.`);
      if (turnsLeft(pub, seat) <= 0) return fail("You're out of turns.");
      const text = cleanText(action.text, 60);
      if (!text) return fail("Type your guess.");
      const target = priv.picks[opp] ?? "";
      if (sameName(text, target)) {
        return afterTurn(pub, priv, seat, { by: seat, type: "guess", text, correct: true });
      }
      // Not an obvious match (nickname? spelling?) — the picker decides.
      return { ok: true, pub: { ...pub, pending: { by: seat, type: "guess", text } }, priv };
    }

    case "judge": {
      const p = pub.pending;
      if (pub.phase !== "playing" || !p || p.type !== "guess") return fail("There's no guess to check.");
      if (p.by === seat) return fail(`${pub.names[opp]} has to confirm that.`);
      return afterTurn(pub, priv, p.by, { by: p.by, type: "guess", text: p.text, correct: action.correct === true });
    }

    case "next": {
      if (pub.phase !== "round-over") return fail("The round isn't over.");
      return { ok: true, pub: freshRound(pub, pub.round + 1), priv: emptyPrivate(priv.tokens) };
    }

    case "rematch": {
      if (pub.phase !== "match-over") return fail("The match isn't over yet.");
      const reset = { ...pub, rounds: [], score: { A: 0, B: 0 }, winner: null, forfeit: null };
      return { ok: true, pub: freshRound(reset, 1), priv: emptyPrivate(priv.tokens) };
    }

    case "resign": {
      if (pub.phase === "match-over") return fail("The match is already over.");
      if (!pub.names.B) return fail("Nobody has joined yet.");
      return {
        ok: true,
        pub: { ...pub, phase: "match-over", winner: opp, forfeit: seat, pending: null, finalChance: null },
        priv: emptyPrivate(priv.tokens),
      };
    }
  }
  return fail("Unknown action.");
}

/* ── whose move is it (for "your turn" alerts) ─────────── */

/** What `seat` has to do right now (changes with each new thing), or null while waiting on the opponent. */
export function turnKey(pub: PublicState, seat: Seat): string | null {
  if (pub.phase === "picking") return pub.ready[seat] ? null : `${pub.round}-pick`;
  if (pub.phase !== "playing") return null;
  const actor: Seat = pub.pending ? other(pub.pending.by) : pub.turn;
  return actor === seat ? `${pub.round}-${pub.log.length}-${pub.pending ? "reply" : "turn"}` : null;
}

/** Lock-screen notification text for `seat`'s turn. */
export function turnMessage(pub: PublicState, seat: Seat): { title: string; body: string } {
  const opp = pub.names[other(seat)] ?? "Your opponent";
  const title = "🔮 Your turn — Guess My Pick";
  if (pub.phase === "picking") {
    return { title, body: pub.round === 1 ? `${opp} joined — choose your secret pick!` : "New round — choose your secret pick!" };
  }
  const p = pub.pending;
  if (p?.type === "question") return { title, body: `${opp} asked: “${p.text}” — tap to answer.` };
  if (p?.type === "guess") return { title, body: `${opp} guessed “${p.text}” — are they right?` };
  return { title, body: "Your turn to ask or guess." };
}
