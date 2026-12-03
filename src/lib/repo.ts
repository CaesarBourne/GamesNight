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

export async function listPlayers(): Promise<string[]> {
  if (isPostgres()) {
    const sql = await pg();
    const rows = await sql<{ name: string }[]>`SELECT name FROM players ORDER BY position`;
    return rows.map((r) => r.name);
  }
  const rows = (await sqlite())
    .prepare("SELECT name FROM players ORDER BY position")
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

export async function savePlayers(names: string[]): Promise<void> {
  if (isPostgres()) {
    const sql = await pg();
    await sql.begin(async (tx) => {
      await tx`DELETE FROM players`;
      if (names.length) {
        const rows = names.map((name, position) => ({ name, position }));
        await tx`INSERT INTO players ${tx(rows, "name", "position")}`;
      }
    });
    return;
  }
  const db = await sqlite();
  const insert = db.prepare("INSERT INTO players (name, position) VALUES (?, ?)");
  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM players");
    names.forEach((n, i) => insert.run(n, i));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
