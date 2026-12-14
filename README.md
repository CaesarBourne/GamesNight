# Games Night 🎲

A Next.js PWA for party & couple games. First game: **Truth or Dare** (Normal 😇 / Hot 🔥 / Mixed).

## Run it

```bash
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD
npm run dev                  # http://localhost:3000
```

For the full PWA/offline experience (service worker is production-only):

```bash
npm run build && npm start
```

- **Play:** `/games/truth-or-dare` — add player names (saved only in that browser, never on the server), pick a vibe. A roulette wheel spins to pick
  who's up; choose Truth/Dare (or "Let fate decide" to spin for it) and the card flips in.
  "Pass" draws another; "Done" spins for the next player. Cards don't repeat until a pile runs out.
- **Hourglass:** each card gets 60 seconds (`TURN_MS` in `src/games/truth-or-dare/state.ts`); when the
  sand runs out the Pass/shot screen opens automatically.
- **Online rooms:** "Create a room" on the setup screen → share the QR code / link
  (`/games/truth-or-dare/room/<CODE>`). Names, settings and the whole game are stored in the `rooms`
  table and every phone polls `/api/rooms/<CODE>` once a second; writes use a version number so two
  phones tapping at once can't overwrite each other. Animations play locally on each phone.
- **Higher or Lower:** `/games/higher-or-lower` — two phones (QR/link/code) or pass-and-play on one.
  Modes: **Duel** (default — both hide a number, alternate one guess each with a shot clock; if the
  first guesser cracks it the other gets one last shot to tie) and **Time Attack** (take turns
  hunting; fewest guesses wins, time breaks ties).
  The server runs the game (`src/games/higher-or-lower/engine.ts`, `src/lib/hilo-server.ts`): the
  secret lives in the `matches.secret` column and is never sent to the guesser; every action is
  validated server-side and saved with a version check, so simultaneous taps can't clash.
- **Guess My Pick:** `/games/guess-my-pick` — mind-reading game for two (two phones or pass-and-play).
  Each player secretly picks a celebrity, fictional character or famous figure, then they take turns
  asking yes/no questions (or guessing). Every turn uses one of your 10–30 turns and your last one must
  be a guess; if the starter cracks it the other gets one last guess to tie. Guesses are auto-matched
  (ignores case, accents, punctuation, small typos); anything else the picker confirms. Picks are kept in
  `matches.secret` and only sent to their owner's phone (`src/games/guess-my-pick/engine.ts`,
  `src/lib/pick-server.ts`); they become public when the round ends.
- **Deck:** the 281-card deck lives in `src/games/truth-or-dare/deck.ts` (emoji + category + level per
  card). It's imported once by the `pdf-deck-v1` seed batch (in both `src/lib/db.ts` and
  `src/lib/pg.ts`); to ship more cards in code, add a new batch with a new name to both.
- **Admin:** `/admin` — log in with `ADMIN_PASSWORD` (defaults to `gamesnight` if unset) to add, edit,
  re-categorise or delete truths & dares. Paste several at once, one per line.
  Use `{player}` in a card to insert a random other player's name.

## How it works

| Piece | Where |
| --- | --- |
| Database | Postgres when `DATABASE_URL` is set (`src/lib/pg.ts`), else SQLite via `node:sqlite` at `data/gamesnight.db` (`src/lib/db.ts`, override with `DATABASE_PATH`). Created + seeded on first request. |
| Data access | `src/lib/repo.ts` (picks the backend) |
| API | `src/app/api/prompts/[game]` (public), `src/app/api/admin/*` (cookie-protected) |
| Offline | `public/sw.js` caches pages, assets and game data; the game also mirrors data to `localStorage` |
| Manifest/icons | `src/app/manifest.ts`, `public/icon*.png` |

## Adding a new game

1. Add an entry to `src/games/registry.ts` — it shows up on the home screen automatically.
2. Create `src/app/games/<slug>/page.tsx`.
3. Need cards/questions? Set `hasPrompts: true` and reuse the `prompts` table (`game = '<slug>'`);
   the admin panel and `/api/prompts/<slug>` work out of the box.
4. Add `/games/<slug>` and `/api/prompts/<slug>` to `PRECACHE` in `public/sw.js` and bump `VERSION`.

## Deploying

**Vercel + Supabase:** set these environment variables in Vercel, then redeploy:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase → Connect → **Transaction pooler** string (port `6543`), with your DB password filled in |
| `ADMIN_PASSWORD` | your admin password |

When `DATABASE_URL` is set the app uses Postgres (`src/lib/pg.ts`); tables are created and the deck is
seeded automatically on the first request. Without it, it uses the local SQLite file — which needs a
persistent disk, so that mode only suits local dev or a host with a volume. PWA install requires HTTPS.
