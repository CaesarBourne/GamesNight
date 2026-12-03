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

/* ── Room admin ───────────────────────────────────────── */

export type RoomSummary = {
  code: string;
  game: string;
  players: string[];
  phase: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};

type RoomRow = Room & { created_at: string | Date; updated_at: string | Date };

// SQLite stores "YYYY-MM-DD HH:MM:SS" (UTC); Postgres returns Dates.
const iso = (v: string | Date) =>
  v instanceof Date ? v.toISOString() : new Date(v.replace(" ", "T") + "Z").toISOString();

function summarize(r: RoomRow): RoomSummary {
  let players: string[] = [];
  let phase = "setup";
  try {
    const s = JSON.parse(r.state);
    if (Array.isArray(s.players)) players = s.players.filter((p: unknown) => typeof p === "string");
    if (s.phase === "play") phase = "play";
  } catch {
    /* unreadable state — still listable/deletable */
  }
  return {
    code: r.code,
    game: r.game,
    players,
    phase,
    version: Number(r.version),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export async function listRooms(): Promise<RoomSummary[]> {
  if (isPostgres()) {
    const sql = await pg();
    const rows = await sql<RoomRow[]>`SELECT * FROM rooms ORDER BY updated_at DESC LIMIT 500`;
    return rows.map(summarize);
  }
  const rows = (await sqlite())
    .prepare("SELECT * FROM rooms ORDER BY updated_at DESC LIMIT 500")
    .all() as RoomRow[];
  return rows.map(summarize);
}

export async function deleteRoom(code: string): Promise<boolean> {
  if (isPostgres()) {
    const sql = await pg();
    return (await sql`DELETE FROM rooms WHERE code = ${code}`).count > 0;
  }
  return Number((await sqlite()).prepare("DELETE FROM rooms WHERE code = ?").run(code).changes) > 0;
}

/** Delete rooms nobody has played in for `days` days. Returns how many went. */
export async function deleteIdleRooms(days: number): Promise<number> {
  if (isPostgres()) {
    const sql = await pg();
    return (await sql`DELETE FROM rooms WHERE updated_at < now() - make_interval(days => ${days})`).count;
  }
  return Number(
    (await sqlite())
      .prepare("DELETE FROM rooms WHERE updated_at < datetime('now', ?)")
      .run(`-${days} days`).changes,
  );
}
