import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { DECK } from "@/games/truth-or-dare/deck";
import { PLAYER_NAME_EDITS } from "@/games/truth-or-dare/player-name-edits";
import { PLACEHOLDER_TEXTS } from "@/games/truth-or-dare/seed";

const DB_PATH =
  process.env.DATABASE_PATH ??
  path.join(process.cwd(), "data", "gamesnight.db");

// Reuse one connection across hot reloads in dev. Bump SCHEMA_VERSION when
// init() changes so a running dev server re-applies migrations on reload.
const SCHEMA_VERSION = 5;
const globalForDb = globalThis as unknown as {
  __gamesNightDb?: DatabaseSync;
  __gamesNightSchema?: number;
};

function addColumnIfMissing(
  db: DatabaseSync,
  table: string,
  column: string,
  ddl: string,
) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as {
    name: string;
  }[];
  if (!cols.some((c) => c.name === column))
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

/**
 * Seed batches run exactly once per database (tracked in `seed_batches`),
 * so content can ship with the app without ever duplicating or
 * overwriting what the admin has added or edited.
 */
const SEED_BATCHES: { name: string; run: (db: DatabaseSync) => void }[] = [
  {
    name: "pdf-deck-v1",
    run(db) {
      // Remove the original placeholder cards (only exact, unedited ones).
      const del = db.prepare(
        "DELETE FROM prompts WHERE game = 'truth-or-dare' AND text = ?",
      );
      for (const t of PLACEHOLDER_TEXTS) del.run(t);

      const insert = db.prepare(
        `INSERT INTO prompts (game, kind, level, category, emoji, text)
         VALUES ('truth-or-dare', ?, ?, ?, ?, ?)`,
      );
      for (const g of DECK) {
        for (const [emoji, text] of g.cards)
          insert.run(g.kind, g.level, g.category, emoji, text);
      }
    },
  },
  {
    // Cards now name the other player ({player}) instead of "me"/"your partner".
    name: "player-names-v1",
    run(db) {
      const upd = db.prepare(
        "UPDATE prompts SET text = ? WHERE game = 'truth-or-dare' AND text = ?",
      );
      for (const [from, to] of PLAYER_NAME_EDITS) upd.run(to, from);
    },
  },
];

function init(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS prompts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      game       TEXT NOT NULL,
      kind       TEXT NOT NULL,
      level      TEXT NOT NULL,
      text       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS prompts_game_idx ON prompts (game);

    CREATE TABLE IF NOT EXISTS rooms (
      code       TEXT PRIMARY KEY,
      game       TEXT NOT NULL,
      state      TEXT NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS matches (
      code       TEXT PRIMARY KEY,
      game       TEXT NOT NULL,
      state      TEXT NOT NULL,
      secret     TEXT NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      seen_a     INTEGER NOT NULL DEFAULT 0,
      seen_b     INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS seed_batches (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS push_subs (
      id         TEXT PRIMARY KEY,
      target     TEXT NOT NULL,
      endpoint   TEXT NOT NULL,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      seen_at    INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (target, endpoint)
    );
    CREATE INDEX IF NOT EXISTS push_subs_target_idx ON push_subs (target);
  `);

  addColumnIfMissing(
    db,
    "prompts",
    "category",
    "category TEXT NOT NULL DEFAULT ''",
  );
  addColumnIfMissing(db, "prompts", "emoji", "emoji TEXT NOT NULL DEFAULT ''");

  const applied = db.prepare("SELECT 1 FROM seed_batches WHERE name = ?");
  const mark = db.prepare("INSERT INTO seed_batches (name) VALUES (?)");
  for (const batch of SEED_BATCHES) {
    if (applied.get(batch.name)) continue;
    db.exec("BEGIN");
    try {
      batch.run(db);
      mark.run(batch.name);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

export function getDb(): DatabaseSync {
  if (!globalForDb.__gamesNightDb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    globalForDb.__gamesNightDb = new DatabaseSync(DB_PATH);
  }
  if (globalForDb.__gamesNightSchema !== SCHEMA_VERSION) {
    init(globalForDb.__gamesNightDb); // idempotent
    globalForDb.__gamesNightSchema = SCHEMA_VERSION;
  }
  return globalForDb.__gamesNightDb;
}
