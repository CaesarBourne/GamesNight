import { getDb } from "./db";
import type { Kind, Level, Prompt, PromptInput } from "@/games/truth-or-dare/types";

type PromptRow = {
  id: number;
  game: string;
  kind: Kind;
  level: Level;
  category: string;
  emoji: string;
  text: string;
  created_at: string;
};

const toPrompt = (r: PromptRow): Prompt => ({
  id: r.id,
  game: r.game,
  kind: r.kind,
  level: r.level,
  category: r.category,
  emoji: r.emoji,
  text: r.text,
  createdAt: r.created_at,
});

export function listPrompts(game: string): Prompt[] {
  const rows = getDb()
    .prepare("SELECT * FROM prompts WHERE game = ? ORDER BY id DESC")
    .all(game) as PromptRow[];
  return rows.map(toPrompt);
}

export function addPrompts(
  game: string,
  common: Omit<PromptInput, "text">,
  texts: string[],
): Prompt[] {
  const db = getDb();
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

export function updatePrompt(id: number, patch: Partial<PromptInput>): Prompt | null {
  const db = getDb();
  const current = db.prepare("SELECT * FROM prompts WHERE id = ?").get(id) as
    | PromptRow
    | undefined;
  if (!current) return null;
  const next = { ...current, ...patch };
  const row = db
    .prepare(
      `UPDATE prompts SET kind = ?, level = ?, category = ?, emoji = ?, text = ?
       WHERE id = ? RETURNING *`,
    )
    .get(next.kind, next.level, next.category, next.emoji, next.text, id) as PromptRow;
  return toPrompt(row);
}

export function deletePrompt(id: number): boolean {
  const res = getDb().prepare("DELETE FROM prompts WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function listPlayers(): string[] {
  const rows = getDb()
    .prepare("SELECT name FROM players ORDER BY position")
    .all() as { name: string }[];
  return rows.map((r) => r.name);
}

export function savePlayers(names: string[]) {
  const db = getDb();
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
