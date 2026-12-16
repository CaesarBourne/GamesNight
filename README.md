# Games Night 🎲

A Next.js PWA for party & couple games:

| Game | Path | Players |
| --- | --- | --- |
| 🎲 **Truth or Dare** (Normal 😇 / Hot 🔥 / Mixed) | `/games/truth-or-dare` | 2+ on one phone, or an online room |
| ⚡ **Higher or Lower** (Duel / Time Attack) | `/games/higher-or-lower` | 2 — two phones or pass-and-play |
| 🔮 **Guess My Pick** (mind-reading challenge) | `/games/guess-my-pick` | 2 — two phones or pass-and-play |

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
  "Done" spins for the next player; "🥃 Pass" opens a full-screen shot animation and "Shot taken" moves on.
  Cards don't repeat until a pile runs out.
- **Picking who's next:** choose 🎡 wheel, 🎲 3D dice, 🍾 spin the bottle or 🎠 3D name carousel on the
  setup screen (`src/app/games/truth-or-dare/Pickers.tsx`, `PlayerWheel.tsx`).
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
  asking yes/no questions (or guessing). Answers are Yes / No / Sort of / Don't know, or a typed reply
  of up to 30 characters (`NOTE_MAX` in the engine) for when none of those fit. Every turn uses one of your 10–30 turns and your last one must
  be a guess; if the starter cracks it the other gets one last guess to tie. Guesses are auto-matched
  (ignores case, accents, punctuation, small typos); anything else the picker confirms. Picks are kept in
  `matches.secret` and only sent to their owner's phone (`src/games/guess-my-pick/engine.ts`,
  `src/lib/pick-server.ts`); they become public when the round ends.
- **Sounds:** synthesized with the Web Audio API in `src/lib/sfx.ts` — no audio files, works offline.
  Every game has a 🔊/🔇 toggle (`src/components/SoundToggle.tsx`; the setting is per device, shared by
  all games). Phones only play sound after the first tap on the page.
- **"Your turn!" alert:** in online games, when your opponent's move hands the turn to you, your phone
  plays a loud doorbell chime, vibrates (Android) and flashes the tab title if the app is in the
  background (`src/lib/turn-alert.ts`). Your own moves never ring your phone. In Truth or Dare rooms
  it rings on the other phones whenever someone moves the game on to the next player.
- **Lock-screen alerts (Web Push):** tap **🔔 Alert me when it's my turn** in an online match or room.
  After that, when the turn comes to you and the app isn't on screen (phone locked, app closed,
  other tab), you get a notification, for example *"Mel asked: “Do they fly?” — tap to answer."*.
  Tapping it opens the game. Polls carry an `x-push-id` header while the page is visible; a phone
  seen on screen in the last 4 s gets the in-app chime instead of a push. Code: `src/lib/push-server.ts`
  (sending, using `after()` so moves aren't slowed), `src/lib/push-client.ts` +
  `src/components/PushToggle.tsx` (opt-in), `src/app/api/push/route.ts` (subscribe; a match seat
  needs its seat token), the `push`/`notificationclick` handlers in `public/sw.js`, and the
  `push_subs` table. **iPhone:** iOS 16.4+ only, and only once Games Night is added to the Home
  Screen and opened from there. Safari tabs can't get push, so the button explains this instead.
  Needs the VAPID keys below; without them the button just doesn't show.
  - Truth or Dare: ding when the picker lands, swoosh when a card flips in, buzzer on Pass, ticks in the
    last 5 s of the hourglass then an alarm at time-up, fanfare on Done, glass clink on "Shot taken".
  - Higher or Lower / Guess My Pick: fanfare for a correct guess, buzzer for the player who got cracked
    or ran out of time, short beep for wrong guesses / answers, ding when something needs your answer.
- **Inviting:** the invite sheet (`src/components/InviteSheet.tsx`) shows a QR code (`/api/qr?path=…`,
  only accepts room/match join paths) and can **share the QR image + link** together through the
  phone's share sheet, share the link only, or save the QR as an image (drawn in the browser with
  `qrcode`).
- **Flaky networks:** `src/lib/net.ts` gives every request a 10 s timeout (`fetchWithTimeout`), falls
  back to a full page load if a navigation stalls (`go`), and resets "Setting up…/Creating…" buttons
  when you come back to a screen (`useBusy`). Polls never stack up while one is still in flight.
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
| API | `api/prompts/[game]` (cards), `api/rooms` + `api/rooms/[code]` (Truth or Dare rooms), `api/hilo` + `api/hilo/[code]` (Higher or Lower), `api/pick` + `api/pick/[code]` (Guess My Pick), `api/qr` (QR codes), `api/admin/*` (cookie-protected) |
| Two-player matches | `matches` table: public `state` + private `secret` column, per-seat tokens (stored in the phone's `localStorage`), `seen_a`/`seen_b` for "seems disconnected". Game rules are pure functions in `src/games/<game>/engine.ts`; `src/lib/hilo-server.ts` / `pick-server.ts` load, validate and save with a version check (retrying on conflicts). Phones poll once a second. |
| Offline | `public/sw.js` caches pages, assets and game data (8 s network timeout, never caches live rooms/matches or their APIs); the game also mirrors data to `localStorage` |
| Admin | `/admin` (not linked from the home page): **Cards** tab for truths & dares, **Rooms** tab lists every room/match (⚡ / 🔮 / 🎲) with delete and "delete idle" |
| Manifest/icons | `src/app/manifest.ts`, `public/icon*.png` |

## Adding a new game

1. Add an entry to `src/games/registry.ts` — it shows up on the home screen automatically.
2. Create `src/app/games/<slug>/page.tsx`.
3. Need cards/questions? Set `hasPrompts: true` and reuse the `prompts` table (`game = '<slug>'`);
   the admin panel and `/api/prompts/<slug>` work out of the box.
4. Add `/games/<slug>` and `/api/prompts/<slug>` to `PRECACHE` in `public/sw.js` and bump `VERSION`.
5. Two players with hidden secrets? Copy the Guess My Pick pattern: rules in
   `src/games/<slug>/engine.ts` (`PublicState` / `PrivateState` / `applyAction`), a server file like
   `src/lib/pick-server.ts` whose `view()` decides what each phone may see, routes under
   `src/app/api/<name>/`, store matches with `createMatch("<slug>", …)`, and exclude `/api/<name>` from
   caching in `public/sw.js`. Give the registry entry a `Logo` component for a custom home-screen icon.

## Deploying

**Vercel + Supabase:** set these environment variables in Vercel, then redeploy:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Supabase → Connect → **Transaction pooler** string (port `6543`), with your DB password filled in |
| `ADMIN_PASSWORD` | your admin password |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | lock-screen alerts. Generate once with `npx web-push generate-vapid-keys` (keep the private key secret; changing keys means players must turn alerts on again) |
| `VAPID_SUBJECT` | optional: `mailto:you@…` or your site URL, sent to push services as a contact (defaults to the Vercel production URL) |

When `DATABASE_URL` is set the app uses Postgres (`src/lib/pg.ts`); tables are created and the deck is
seeded automatically on the first request. Without it, it uses the local SQLite file — which needs a
persistent disk, so that mode only suits local dev or a host with a volume. PWA install requires HTTPS.
