# Your Supabase project (nested-tic-tac-toe)

| Item | Value |
|------|--------|
| **Project name** | nested-tic-tac-toe |
| **Project ID** | `cjwoyzedkdnqzxjgokdf` |
| **API URL** | `https://cjwoyzedkdnqzxjgokdf.supabase.co` |
| **Region** | ap-southeast-2 (Sydney) |
| **Dashboard** | https://supabase.com/dashboard/project/cjwoyzedkdnqzxjgokdf |

## Finish setup (2 steps)

### 1. Anon key → `js/config.js`

1. In the dashboard, click **Connect** (top bar).
2. Open the **`.env.local`** tab.
3. Copy the **anon** key (`NEXT_PUBLIC_SUPABASE_ANON_KEY` or `SUPABASE_ANON_KEY`).
4. Paste it into `js/config.js` as `SUPABASE_ANON_KEY` (replace the `PASTE_ANON_...` placeholder).

The anon key is safe to use in the browser and in GitHub Pages.

### 2. Run database schema

1. Open [SQL Editor](https://supabase.com/dashboard/project/cjwoyzedkdnqzxjgokdf/sql/new).
2. Paste the full contents of [`supabase/schema.sql`](supabase/schema.sql).
3. Click **Run**.

## Auth URL config (fixes localhost on email confirm)

Confirmation emails use **Site URL**. If that is still `http://localhost:3000`, the confirm link opens localhost and fails.

1. Open [URL Configuration](https://supabase.com/dashboard/project/cjwoyzedkdnqzxjgokdf/auth/url-configuration).
2. Set **Site URL** to:
   `https://hitisha-goyal.github.io/Nested-tic-tac-toe/`
3. Under **Redirect URLs**, add (Save after each):
   - `https://hitisha-goyal.github.io/Nested-tic-tac-toe/**`
   - `http://localhost:3456/**` (optional, for local testing)
4. Save.

Signup in the app already sends `emailRedirectTo` as the current page origin.

### Optional: skip confirm email

**Authentication → Providers → Email** → turn off **Confirm email** so accounts work immediately (good for casual testing).

## Test the app

```bash
npx serve .
```

Open http://localhost:3000 → sign up → create/join a room.