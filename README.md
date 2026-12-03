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

- **Play:** `/games/truth-or-dare` — add player names, pick a vibe. A roulette wheel spins to pick
  who's up; choose Truth/Dare (or "Let fate decide" to spin for it) and the card flips in.
  "Pass" draws another; "Done" spins for the next player. Cards don't repeat until a pile runs out.
- **Deck:** the 281-card deck lives in `src/games/truth-or-dare/deck.ts` (emoji + category + level per
  card). It's imported once by the `pdf-deck-v1` seed batch in `src/lib/db.ts`; to ship more cards
  in code, add a new batch with a new name.
- **Admin:** `/admin` — log in with `ADMIN_PASSWORD` (defaults to `gamesnight` if unset) to add, edit,
  re-categorise or delete truths & dares. Paste several at once, one per line.
  Use `{player}` in a card to insert a random other player's name.

## How it works

| Piece | Where |
| --- | --- |
| Database | SQLite via Node's built-in `node:sqlite` — file at `data/gamesnight.db` (override with `DATABASE_PATH`). Created + seeded on first request. |
| Data access | `src/lib/db.ts`, `src/lib/repo.ts` |
| API | `src/app/api/prompts/[game]` (public), `src/app/api/players`, `src/app/api/admin/*` (cookie-protected) |
| Offline | `public/sw.js` caches pages, assets and game data; the game also mirrors data to `localStorage` |
| Manifest/icons | `src/app/manifest.ts`, `public/icon*.png` |

## Adding a new game

1. Add an entry to `src/games/registry.ts` — it shows up on the home screen automatically.
2. Create `src/app/games/<slug>/page.tsx`.
3. Need cards/questions? Set `hasPrompts: true` and reuse the `prompts` table (`game = '<slug>'`);
   the admin panel and `/api/prompts/<slug>` work out of the box.
4. Add `/games/<slug>` and `/api/prompts/<slug>` to `PRECACHE` in `public/sw.js` and bump `VERSION`.

## Deploying

SQLite needs a persistent disk, so host it somewhere with a volume (Fly.io, Railway, a VPS, Docker).
Serverless hosts like Vercel won't keep the database file — swap `src/lib/db.ts` for a hosted DB
(e.g. Turso/libSQL or Postgres) if you go that route. PWA install requires HTTPS.
