# Nested Tic Tac Toe

Ultimate (nested) tic tac toe in the browser: nine 3×3 mini-boards on one meta grid.

- **Online:** sign in, create or join a room with a **room code**, play a friend in real time, and see **match history** + **room leaderboard** (Supabase).
- **Practice:** [`solo.html`](solo.html) — same device, X and O alternate (no account).

## Supabase setup (online play)

### Option A — automated (recommended)

1. Sign up / sign in at [supabase.com](https://supabase.com) (GitHub works).
2. Create an access token: [Account → Access Tokens](https://supabase.com/dashboard/account/tokens).
3. From the repo root (any OS; requires [Node.js](https://nodejs.org)):

```bash
# macOS / Linux / Git Bash
export SUPABASE_ACCESS_TOKEN="sbp_your_token_here"
node scripts/provision-supabase.mjs
```

```bat
REM Windows Command Prompt
set SUPABASE_ACCESS_TOKEN=sbp_your_token_here
node scripts\provision-supabase.mjs
```

This creates the **`nested-tic-tac-toe`** project (region `ap-south-1` by default), runs migrations, and writes **`js/config.js`**.

4. In the Supabase dashboard → **Authentication → Email**: enable Email; for testing you can disable **Confirm email**.
5. **`js/config.js`** is committed for GitHub Pages (anon/publishable key is public by design). For a different project, edit that file locally.

### Option B — manual

1. Create a project at [supabase.com](https://supabase.com).
2. Run [`supabase/schema.sql`](supabase/schema.sql) in **SQL → New query** (or `npx supabase link` + `npx supabase db push` after linking).
3. Copy [`js/config.example.js`](js/config.example.js) → `js/config.js` with your **URL** and **anon** key.

Game rules are enforced in Postgres (`play_move` RPC).

## Run locally

ES modules need a local server (not `file://`):

```bash
npx serve .
```

Open `http://localhost:3000` for the lobby, or `solo.html` for practice.

## GitHub Pages

Push the repo and enable **Settings → Pages → `main` / root**. The hosted site uses **`js/config.js`** for Supabase.

Live site: [hitisha-goyal.github.io/Nested-tic-tac-toe/](https://hitisha-goyal.github.io/Nested-tic-tac-toe/)

## How rooms work

1. Player A signs up / signs in → **Create room** → shares the 6-character code.
2. Player B signs in → **Join room** with that code.
3. When two players are in the room, a match starts (first joiner is **X**, second is **O**).
4. Moves sync over Supabase Realtime; finished games are stored in `game_history` and update the **room leaderboard**.
5. After a game ends, either player can click **Rematch**.

## Rules (short)

1. Win a mini-board with three in a row.
2. Win the game with three won mini-boards in a row on the meta grid.
3. Your cell choice inside a mini-board sends the opponent to the matching mini-board.
4. If that mini-board is finished, they may play on any open mini-board.

## Author

[hitisha-goyal](https://github.com/hitisha-goyal)