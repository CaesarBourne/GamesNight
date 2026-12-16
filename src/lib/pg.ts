import postgres from "postgres";
import { DECK } from "@/games/truth-or-dare/deck";
import { PLAYER_NAME_EDITS } from "@/games/truth-or-dare/player-name-edits";
import { PLACEHOLDER_TEXTS } from "@/games/truth-or-dare/seed";

/**
 * Postgres backend (e.g. Supabase), used when DATABASE_URL is set.
 * On serverless hosts (Vercel) point DATABASE_URL at the *transaction pooler*
 * (port 6543) — prepared statements are disabled so that works.
 */
export type Sql = postgres.Sql;

const globalForPg = globalThis as unknown as { __gamesNightPg?: Promise<Sql> };

const SEED_BATCHES: {
  name: string;
  run: (tx: postgres.TransactionSql) => Promise<unknown>;
}[] = [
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
  {
    name: "player-names-v1",
    async run(tx) {
      for (const [from, to] of PLAYER_NAME_EDITS) {
        await tx`UPDATE prompts SET text = ${to} WHERE game = 'truth-or-dare' AND text = ${from}`;
      }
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
    CREATE TABLE IF NOT EXISTS rooms (
      code       TEXT PRIMARY KEY,
      game       TEXT NOT NULL,
      state      TEXT NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS matches (
      code       TEXT PRIMARY KEY,
      game       TEXT NOT NULL,
      state      TEXT NOT NULL,
      secret     TEXT NOT NULL,
      version    INTEGER NOT NULL DEFAULT 1,
      seen_a     BIGINT NOT NULL DEFAULT 0,
      seen_b     BIGINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS push_subs (
      id         TEXT PRIMARY KEY,
      target     TEXT NOT NULL,
      endpoint   TEXT NOT NULL,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      seen_at    BIGINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (target, endpoint)
    )`;
  await sql`CREATE INDEX IF NOT EXISTS push_subs_target_idx ON push_subs (target)`;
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
