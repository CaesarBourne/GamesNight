import type { Kind, Level, Prompt, PromptInput } from "@/games/truth-or-dare/types";

/**
 * Data access. Uses Postgres when DATABASE_URL is set (production / Vercel +
 * Supabase), otherwise a local SQLite file (zero-config dev).
 */
const isPostgres = () => Boolean(process.env.DATABASE_URL);
const sqlite = async () => (await import("./db")).getDb();
const pg = async () => (await import("./pg")).getSql();

type PromptRow = {
  id: number;
  game: string;
  kind: Kind;
  level: Level;
  category: string;
  emoji: string;
  text: string;
  created_at: string | Date;
};

const toPrompt = (r: PromptRow): Prompt => ({
  id: Number(r.id),
  game: r.game,
  kind: r.kind,
  level: r.level,
  category: r.category,
  emoji: r.emoji,
  text: r.text,
  createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
});

export async function listPrompts(game: string): Promise<Prompt[]> {
  if (isPostgres()) {
    const sql = await pg();
    const rows = await sql<PromptRow[]>`SELECT * FROM prompts WHERE game = ${game} ORDER BY id DESC`;
    return rows.map(toPrompt);
  }
  const rows = (await sqlite())
    .prepare("SELECT * FROM prompts WHERE game = ? ORDER BY id DESC")
    .all(game) as PromptRow[];
  return rows.map(toPrompt);
}

export async function addPrompts(
  game: string,
  common: Omit<PromptInput, "text">,
  texts: string[],
): Promise<Prompt[]> {
  if (isPostgres()) {
    const sql = await pg();
    const values = texts.map((text) => ({ game, ...common, text }));
    const rows = await sql<PromptRow[]>`
      INSERT INTO prompts ${sql(values, "game", "kind", "level", "category", "emoji", "text")}
      RETURNING *`;
    return rows.map(toPrompt);
  }
  const db = await sqlite();
  const insert = db.prepare(
    `INSERT INTO prompts (game, kind, level, category, emoji, text)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`,
  );
  db.exec("BEGIN");
  try {
    const created = texts.map(
      (t) =>
        insert.get(game, common.kind, common.level, common.category, common.emoji, t) as PromptRow,
    );
    db.exec("COMMIT");
    return created.map(toPrompt);
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export async function updatePrompt(
  id: number,
  patch: Partial<PromptInput>,
): Promise<Prompt | null> {
  if (isPostgres()) {
    const sql = await pg();
    const [current] = await sql<PromptRow[]>`SELECT * FROM prompts WHERE id = ${id}`;
    if (!current) return null;
    const n = { ...current, ...patch };
    const [row] = await sql<PromptRow[]>`
      UPDATE prompts SET kind = ${n.kind}, level = ${n.level}, category = ${n.category},
        emoji = ${n.emoji}, text = ${n.text}
      WHERE id = ${id} RETURNING *`;
    return row ? toPrompt(row) : null;
  }
  const db = await sqlite();
  const current = db.prepare("SELECT * FROM prompts WHERE id = ?").get(id) as
    | PromptRow
    | undefined;
  if (!current) return null;
  const n = { ...current, ...patch };
  const row = db
    .prepare(
      `UPDATE prompts SET kind = ?, level = ?, category = ?, emoji = ?, text = ?
       WHERE id = ? RETURNING *`,
    )
    .get(n.kind, n.level, n.category, n.emoji, n.text, id) as PromptRow;
  return toPrompt(row);
}

export async function deletePrompt(id: number): Promise<boolean> {
  if (isPostgres()) {
    const sql = await pg();
    const res = await sql`DELETE FROM prompts WHERE id = ${id}`;
    return res.count > 0;
  }
  const res = (await sqlite()).prepare("DELETE FROM prompts WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

/* ── Online rooms ─────────────────────────────────────── */

export type Room = { code: string; game: string; state: string; version: number };

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const newCode = () =>
  Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");

export async function createRoom(game: string, state: string): Promise<Room> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    if (isPostgres()) {
      const sql = await pg();
      const rows = await sql<Room[]>`
        INSERT INTO rooms (code, game, state) VALUES (${code}, ${game}, ${state})
        ON CONFLICT (code) DO NOTHING RETURNING code, game, state, version`;
      if (rows[0]) return rows[0];
    } else {
      const row = (await sqlite())
        .prepare(
          `INSERT INTO rooms (code, game, state) VALUES (?, ?, ?)
           ON CONFLICT (code) DO NOTHING RETURNING code, game, state, version`,
        )
        .get(code, game, state) as Room | undefined;
      if (row) return row;
    }
  }
  throw new Error("Could not allocate a room code");
}

export async function getRoom(code: string): Promise<Room | null> {
  if (isPostgres()) {
    const sql = await pg();
    const [row] = await sql<Room[]>`SELECT code, game, state, version FROM rooms WHERE code = ${code}`;
    return row ?? null;
  }
  const row = (await sqlite())
    .prepare("SELECT code, game, state, version FROM rooms WHERE code = ?")
    .get(code) as Room | undefined;
  return row ?? null;
}

/**
 * Optimistic concurrency: the write only lands if nobody else changed the room
 * since `baseVersion`. Returns the new version, or null on a conflict.
 */
export async function updateRoom(
  code: string,
  state: string,
  baseVersion: number,
): Promise<number | null> {
  if (isPostgres()) {
    const sql = await pg();
    const rows = await sql<{ version: number }[]>`
      UPDATE rooms SET state = ${state}, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${baseVersion} RETURNING version`;
    return rows[0]?.version ?? null;
  }
  const row = (await sqlite())
    .prepare(
      `UPDATE rooms SET state = ?, version = version + 1, updated_at = datetime('now')
       WHERE code = ? AND version = ? RETURNING version`,
    )
    .get(state, code, baseVersion) as { version: number } | undefined;
  return row?.version ?? null;
}

/* ── Room admin (covers shared rooms and server-run matches) ───────── */

export type RoomSummary = {
  code: string;
  game: string;
  href: string;
  players: string[];
  phase: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

type AnyRoomRow = { code: string; game: string; state: string; version: number; created_at: string | Date; updated_at: string | Date };

// SQLite stores "YYYY-MM-DD HH:MM:SS" (UTC); Postgres returns Dates.
const iso = (v: string | Date) =>
  v instanceof Date ? v.toISOString() : new Date(v.replace(" ", "T") + "Z").toISOString();

function summarize(r: AnyRoomRow, kind: "room" | "match"): RoomSummary {
  let players: string[] = [];
  let phase = "setup";
  try {
    const s = JSON.parse(r.state);
    if (kind === "room") {
      if (Array.isArray(s.players)) players = s.players.filter((p: unknown) => typeof p === "string");
      if (s.phase === "play") phase = "play";
    } else {
      players = [s.names?.A, s.names?.B].filter((p): p is string => typeof p === "string");
      phase = s.phase === "lobby" ? "setup" : s.phase === "match-over" ? "finished" : "play";
    }
  } catch {
    /* unreadable state — still listable/deletable */
  }
  return {
    code: r.code,
    game: r.game,
    href: `/games/${r.game}/${kind === "room" ? "room" : "m"}/${r.code}`,
    players,
    phase,
    version: Number(r.version),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export async function listRooms(): Promise<RoomSummary[]> {
  let rooms: AnyRoomRow[];
  let matches: AnyRoomRow[];
  if (isPostgres()) {
    const sql = await pg();
    rooms = await sql<AnyRoomRow[]>`
      SELECT code, game, state, version, created_at, updated_at FROM rooms ORDER BY updated_at DESC LIMIT 500`;
    matches = await sql<AnyRoomRow[]>`
      SELECT code, game, state, version, created_at, updated_at FROM matches ORDER BY updated_at DESC LIMIT 500`;
  } else {
    const db = await sqlite();
    rooms = db
      .prepare("SELECT code, game, state, version, created_at, updated_at FROM rooms ORDER BY updated_at DESC LIMIT 500")
      .all() as AnyRoomRow[];
    matches = db
      .prepare("SELECT code, game, state, version, created_at, updated_at FROM matches ORDER BY updated_at DESC LIMIT 500")
      .all() as AnyRoomRow[];
  }
  return [...rooms.map((r) => summarize(r, "room")), ...matches.map((r) => summarize(r, "match"))].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  );
}

export async function deleteRoom(code: string): Promise<boolean> {
  if (isPostgres()) {
    const sql = await pg();
    const a = (await sql`DELETE FROM rooms WHERE code = ${code}`).count;
    const b = (await sql`DELETE FROM matches WHERE code = ${code}`).count;
    await sql`DELETE FROM push_subs WHERE target LIKE ${`%:${code}%`}`;
    return a + b > 0;
  }
  const db = await sqlite();
  const a = Number(db.prepare("DELETE FROM rooms WHERE code = ?").run(code).changes);
  const b = Number(db.prepare("DELETE FROM matches WHERE code = ?").run(code).changes);
  db.prepare("DELETE FROM push_subs WHERE target LIKE ?").run(`%:${code}%`);
  return a + b > 0;
}

/** Delete rooms/matches nobody has played in for `days` days. Returns how many went. */
export async function deleteIdleRooms(days: number): Promise<number> {
  if (isPostgres()) {
    const sql = await pg();
    const a = (await sql`DELETE FROM rooms WHERE updated_at < now() - make_interval(days => ${days})`).count;
    const b = (await sql`DELETE FROM matches WHERE updated_at < now() - make_interval(days => ${days})`).count;
    await sql`DELETE FROM push_subs WHERE created_at < now() - make_interval(days => ${days})`;
    return a + b;
  }
  const db = await sqlite();
  const cutoff = `-${days} days`;
  const a = Number(db.prepare("DELETE FROM rooms WHERE updated_at < datetime('now', ?)").run(cutoff).changes);
  const b = Number(db.prepare("DELETE FROM matches WHERE updated_at < datetime('now', ?)").run(cutoff).changes);
  db.prepare("DELETE FROM push_subs WHERE created_at < datetime('now', ?)").run(cutoff);
  return a + b;
}

/* ── Server-authoritative matches (e.g. Higher or Lower) ─────────────
 * Like rooms, but with a private `secret` column that the API never sends
 * to browsers, and per-seat "last seen" times for disconnect handling. */

export type Match = {
  code: string;
  game: string;
  state: string;
  secret: string;
  version: number;
  seen_a: number;
  seen_b: number;
};

export async function createMatch(game: string, state: string, secret: string): Promise<Match> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    if (isPostgres()) {
      const sql = await pg();
      const rows = await sql<Match[]>`
        INSERT INTO matches (code, game, state, secret) VALUES (${code}, ${game}, ${state}, ${secret})
        ON CONFLICT (code) DO NOTHING
        RETURNING code, game, state, secret, version, seen_a, seen_b`;
      if (rows[0]) return rows[0];
    } else {
      const row = (await sqlite())
        .prepare(
          `INSERT INTO matches (code, game, state, secret) VALUES (?, ?, ?, ?)
           ON CONFLICT (code) DO NOTHING
           RETURNING code, game, state, secret, version, seen_a, seen_b`,
        )
        .get(code, game, state, secret) as Match | undefined;
      if (row) return row;
    }
  }
  throw new Error("Could not allocate a match code");
}

export async function getMatch(code: string): Promise<Match | null> {
  let row: Match | undefined;
  if (isPostgres()) {
    const sql = await pg();
    [row] = await sql<Match[]>`
      SELECT code, game, state, secret, version, seen_a, seen_b FROM matches WHERE code = ${code}`;
  } else {
    row = (await sqlite())
      .prepare("SELECT code, game, state, secret, version, seen_a, seen_b FROM matches WHERE code = ?")
      .get(code) as Match | undefined;
  }
  return row ? { ...row, version: Number(row.version), seen_a: Number(row.seen_a), seen_b: Number(row.seen_b) } : null;
}

/** Compare-and-swap write: only lands if the match is still at `baseVersion`. */
export async function saveMatch(
  code: string,
  state: string,
  secret: string,
  baseVersion: number,
): Promise<number | null> {
  if (isPostgres()) {
    const sql = await pg();
    const rows = await sql<{ version: number }[]>`
      UPDATE matches SET state = ${state}, secret = ${secret}, version = version + 1, updated_at = now()
      WHERE code = ${code} AND version = ${baseVersion} RETURNING version`;
    return rows[0] ? Number(rows[0].version) : null;
  }
  const row = (await sqlite())
    .prepare(
      `UPDATE matches SET state = ?, secret = ?, version = version + 1, updated_at = datetime('now')
       WHERE code = ? AND version = ? RETURNING version`,
    )
    .get(state, secret, code, baseVersion) as { version: number } | undefined;
  return row ? Number(row.version) : null;
}

/** Record that a seat's phone is still connected (doesn't bump the version). */
export async function touchMatchSeat(code: string, seat: "A" | "B", at: number): Promise<void> {
  if (isPostgres()) {
    const sql = await pg();
    if (seat === "A") await sql`UPDATE matches SET seen_a = ${at} WHERE code = ${code}`;
    else await sql`UPDATE matches SET seen_b = ${at} WHERE code = ${code}`;
    return;
  }
  (await sqlite())
    .prepare(`UPDATE matches SET ${seat === "A" ? "seen_a" : "seen_b"} = ? WHERE code = ?`)
    .run(at, code);
}

/* ── Push subscriptions (lock-screen "your turn" alerts) ─────────────
 * One row per phone per seat/room. `target` is e.g. "hilo:ABC123:A",
 * "pick:ABC123:B" or "room:ABC123". `seen_at` is when that phone last polled
 * with the app on screen — while it's recent, no push is needed. */

export type PushSub = { id: string; target: string; endpoint: string; p256dh: string; auth: string; seen_at: number };

/** Save (or refresh) a subscription; returns its id. */
export async function savePushSub(
  id: string,
  target: string,
  sub: { endpoint: string; p256dh: string; auth: string },
): Promise<string> {
  if (isPostgres()) {
    const sql = await pg();
    const [row] = await sql<{ id: string }[]>`
      INSERT INTO push_subs (id, target, endpoint, p256dh, auth)
      VALUES (${id}, ${target}, ${sub.endpoint}, ${sub.p256dh}, ${sub.auth})
      ON CONFLICT (target, endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth
      RETURNING id`;
    return row.id;
  }
  const row = (await sqlite())
    .prepare(
      `INSERT INTO push_subs (id, target, endpoint, p256dh, auth) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (target, endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth
       RETURNING id`,
    )
    .get(id, target, sub.endpoint, sub.p256dh, sub.auth) as { id: string };
  return row.id;
}

export async function listPushSubs(target: string): Promise<PushSub[]> {
  const rows = isPostgres()
    ? await (await pg())<PushSub[]>`SELECT id, target, endpoint, p256dh, auth, seen_at FROM push_subs WHERE target = ${target}`
    : ((await sqlite())
        .prepare("SELECT id, target, endpoint, p256dh, auth, seen_at FROM push_subs WHERE target = ?")
        .all(target) as PushSub[]);
  return rows.map((r) => ({ ...r, seen_at: Number(r.seen_at) }));
}

/** This phone has the game on screen right now. Returns false if the id is unknown. */
export async function touchPushSub(id: string, target: string, at: number): Promise<boolean> {
  if (isPostgres()) {
    const sql = await pg();
    return (await sql`UPDATE push_subs SET seen_at = ${at} WHERE id = ${id} AND target = ${target}`).count > 0;
  }
  const res = (await sqlite()).prepare("UPDATE push_subs SET seen_at = ? WHERE id = ? AND target = ?").run(at, id, target);
  return Number(res.changes) > 0;
}

export async function deletePushSub(id: string): Promise<void> {
  if (isPostgres()) {
    const sql = await pg();
    await sql`DELETE FROM push_subs WHERE id = ${id}`;
    return;
  }
  (await sqlite()).prepare("DELETE FROM push_subs WHERE id = ?").run(id);
}
