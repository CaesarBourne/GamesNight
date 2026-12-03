import postgres from "postgres";
import { DECK } from "@/games/truth-or-dare/deck";
import { PLACEHOLDER_TEXTS } from "@/games/truth-or-dare/seed";

/**
 * Postgres backend (e.g. Supabase), used when DATABASE_URL is set.
 * On serverless hosts (Vercel) point DATABASE_URL at the *transaction pooler*
 * (port 6543) — prepared statements are disabled so that works.
 */
export type Sql = postgres.Sql;

const globalForPg = globalThis as unknown as { __gamesNightPg?: Promise<Sql> };

const SEED_BATCHES: { name: string; run: (tx: postgres.TransactionSql) => Promise<unknown> }[] = [
  {
    name: "pdf-deck-v1",
    async run(tx) {
      await tx`DELETE FROM prompts WHERE game = 'truth-or-dare' AND text IN ${tx(PLACEHOLDER_TEXTS)}`;
      const rows = DECK.flatMap((g) =>
        g.cards.map(([emoji, text]) => ({
          game: "truth-or-dare",
          kind: g.kind,
          level: g.level,
          category: g.category,
          emoji,
          text,
        })),
      );
      await tx`INSERT INTO prompts ${tx(rows, "game", "kind", "level", "category", "emoji", "text")}`;
    },
  },
];

async function init(sql: Sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS prompts (
      id         SERIAL PRIMARY KEY,
      game       TEXT NOT NULL,
      kind       TEXT NOT NULL,
      level      TEXT NOT NULL,
      category   TEXT NOT NULL DEFAULT '',
      emoji      TEXT NOT NULL DEFAULT '',
      text       TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`CREATE INDEX IF NOT EXISTS prompts_game_idx ON prompts (game)`;
  await sql`
    CREATE TABLE IF NOT EXISTS players (
      id       SERIAL PRIMARY KEY,
      name     TEXT NOT NULL,
      position INTEGER NOT NULL
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS seed_batches (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;

  // Each batch runs once. Claiming the row inside the transaction means
  // concurrent cold starts block on it instead of seeding twice.
  for (const batch of SEED_BATCHES) {
    await sql.begin(async (tx) => {
      const claimed = await tx`
        INSERT INTO seed_batches (name) VALUES (${batch.name})
        ON CONFLICT (name) DO NOTHING RETURNING name`;
      if (claimed.length) await batch.run(tx);
    });
  }
}

export function getSql(): Promise<Sql> {
  if (!globalForPg.__gamesNightPg) {
    const sql = postgres(process.env.DATABASE_URL!, {
      prepare: false, // required for Supabase's transaction pooler
      max: 3,
      idle_timeout: 20,
      onnotice: () => {},
    });
    globalForPg.__gamesNightPg = init(sql)
      .then(() => sql)
      .catch((e) => {
        globalForPg.__gamesNightPg = undefined; // retry on next request
        throw e;
      });
  }
  return globalForPg.__gamesNightPg;
}
