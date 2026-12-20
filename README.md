# Nested Tic Tac Toe

Ultimate (nested) tic tac toe in the browser: nine 3×3 mini-boards on one meta grid.

- **Online:** sign in, create or join a room with a **room code**, play a friend in real time, and see **match history** + **room leaderboard** (Supabase).
- **Practice:** [`solo.html`](solo.html) — same device, X and O alternate (no account).

## Supabase setup (online play)

1. Create a project at [supabase.com](https://supabase.com).
2. **Authentication → Providers → Email** — enable Email, and for testing you may disable “Confirm email”.
3. **SQL → New query** — paste and run [`supabase/schema.sql`](supabase/schema.sql).
4. **Database → Publications** — confirm `active_games`, `room_members`, `game_history`, and `room_leaderboard` are in the `supabase_realtime` publication (the script adds them).
5. **Project Settings → API** — copy **Project URL** and **anon public** key.
6. Copy [`js/config.example.js`](js/config.example.js) to `js/config.js` and paste your values:

```js
export const SUPABASE_URL = "https://xxxx.supabase.co";
export const SUPABASE_ANON_KEY = "eyJ...";
```

The anon key is safe to use in the browser; game rules are enforced in Postgres (`play_move` RPC).

## Run locally

ES modules need a local server (not `file://`):

```bash
npx serve .
```

Open `http://localhost:3000` for the lobby, or `solo.html` for practice.

## GitHub Pages

Push the repo, enable **Settings → Pages → `main` / root**, and **commit `js/config.js`** with your Supabase URL and anon key so the hosted site can connect.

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