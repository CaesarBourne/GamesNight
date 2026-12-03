import type { Kind, Level, Prompt } from "./types";

/**
 * The whole game as one serialisable object. On a single device it lives in
 * memory; in an online room it's stored in the database and every phone polls
 * it. All changes go through the pure functions below, so a change that loses
 * a race with another phone can simply be re-applied to the newer state.
 *
 * Animations are not stored: each phone plays them locally when it sees a new
 * `spin` / `kindSpin` id.
 */
export type Mode = Level | "mixed";
export type PickerStyle = "wheel" | "dice" | "bottle" | "carousel";

export type Card = {
  id: number;
  kind: Kind;
  promptId: number | null; // null = no cards for this vibe
  asker: string;
  /** Set when "Let fate decide" chose the kind — reveal after that flicker. */
  viaSpin: number | null;
  /** Epoch ms when the hourglass runs out. */
  deadline: number;
};

export type GameState = {
  seq: number;
  players: string[];
  mode: Mode;
  picker: PickerStyle;
  phase: "setup" | "play";
  spin: { id: number; target: number } | null;
  history: number[];
  kindSpin: { id: number; target: number } | null;
  card: Card | null;
  used: number[];
  shot: { cardId: number } | null;
};

export const TURN_MS = 60_000;
export const KIND_SPIN_MS = 2300;
export const DEAL_MS = 1100;

const MODES: Mode[] = ["normal", "hot", "mixed"];
const PICKER_STYLES: PickerStyle[] = ["wheel", "dice", "bottle", "carousel"];
const KINDS: Kind[] = ["truth", "dare"];
const randomInt = (n: number) => Math.floor(Math.random() * n);

export function initialState(partial: Partial<GameState> = {}): GameState {
  return normalize(partial);
}

/** Fill in defaults / drop junk from stored or received state. */
export function normalize(raw: unknown): GameState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<GameState>;
  const players = Array.isArray(r.players)
    ? r.players
        .filter((p): p is string => typeof p === "string")
        .map((p) => p.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 20)
    : [];
  return {
    seq: typeof r.seq === "number" ? r.seq : 0,
    players,
    mode: MODES.includes(r.mode as Mode) ? (r.mode as Mode) : "normal",
    picker: PICKER_STYLES.includes(r.picker as PickerStyle) ? (r.picker as PickerStyle) : "wheel",
    phase: r.phase === "play" && players.length >= 2 ? "play" : "setup",
    spin: r.spin ?? null,
    history: Array.isArray(r.history) ? r.history.slice(-6) : [],
    kindSpin: r.kindSpin ?? null,
    card: r.card ?? null,
    used: Array.isArray(r.used) ? r.used : [],
    shot: r.shot ?? null,
  };
}

export const turnOf = (s: GameState) => s.spin?.target ?? null;

/* ── setup ─────────────────────────────────────────────── */

export const setPlayers = (s: GameState, players: string[]): GameState => ({ ...s, players });
export const setMode = (s: GameState, mode: Mode): GameState => ({ ...s, mode });
export const setPicker = (s: GameState, picker: PickerStyle): GameState => ({ ...s, picker });

export function startGame(s: GameState): GameState {
  return spinNext({ ...s, phase: "play", history: [] });
}

export function backToSetup(s: GameState): GameState {
  return { ...s, phase: "setup", spin: null, kindSpin: null, card: null, shot: null };
}

/* ── play ──────────────────────────────────────────────── */

/** Pick the next player at random (never the same one three times in a row). */
export function spinNext(s: GameState): GameState {
  const n = s.players.length;
  let target = randomInt(n);
  const [a, b] = s.history.slice(-2);
  if (n > 1 && a === b && a === target) target = (target + 1 + randomInt(n - 1)) % n;
  const seq = s.seq + 1;
  return {
    ...s,
    seq,
    spin: { id: seq, target },
    history: [...s.history.slice(-5), target],
    kindSpin: null,
    card: null,
    shot: null,
  };
}

/** Draw a random card of `kind`, avoiding repeats until the pile runs out. */
export function drawCard(
  s: GameState,
  prompts: Prompt[],
  kind: Kind,
  now: number,
  viaSpin: number | null = null,
): GameState {
  const turn = turnOf(s);
  if (turn === null) return s;
  const pool = prompts.filter((p) => p.kind === kind && (s.mode === "mixed" || p.level === s.mode));
  const others = s.players.filter((_, i) => i !== turn);
  const asker = others.length ? others[randomInt(others.length)] : "Someone";
  const seq = s.seq + 1;
  const deadline = now + (viaSpin === null ? 0 : KIND_SPIN_MS) + DEAL_MS + TURN_MS;

  if (pool.length === 0) {
    return { ...s, seq, card: { id: seq, kind, promptId: null, asker, viaSpin, deadline }, shot: null };
  }
  const lastId = s.card?.promptId;
  let used = s.used;
  let available = pool.filter((p) => !used.includes(p.id) && p.id !== lastId);
  if (available.length === 0) {
    // Every card in this pile has been seen — reshuffle it.
    const poolIds = new Set(pool.map((p) => p.id));
    used = used.filter((id) => !poolIds.has(id));
    available = pool.length > 1 ? pool.filter((p) => p.id !== lastId) : pool;
  }
  const prompt = available[randomInt(available.length)];
  return {
    ...s,
    seq,
    used: [...used, prompt.id].slice(-400),
    card: { id: seq, kind, promptId: prompt.id, asker, viaSpin, deadline },
    shot: null,
  };
}

/** "Let fate decide": flicker between Truth and Dare, and draw whichever it lands on. */
export function letFateDecide(s: GameState, prompts: Prompt[], now: number): GameState {
  const target = randomInt(2);
  const seq = s.seq + 1;
  const spun = { ...s, seq, kindSpin: { id: seq, target } };
  return drawCard(spun, prompts, KINDS[target], now, seq);
}

/** Passing (or running out of time) costs a shot. */
export function openShot(s: GameState): GameState {
  if (!s.card || s.shot?.cardId === s.card.id) return s;
  return { ...s, shot: { cardId: s.card.id } };
}

export function closeShot(s: GameState): GameState {
  return s.shot ? { ...s, shot: null } : s;
}
