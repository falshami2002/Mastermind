# Supabase

Local CLI config (`config.jsonc`) for Supabase CLI v3+, plus the hand-maintained schema SQL this app applies to hosted projects.

## Hosted project (current workflow)

Create a free project at [supabase.com](https://supabase.com), then in the SQL editor run **in order**:

1. `schema.sql` — lobbies, players, RLS (lobby wakes use Realtime broadcast, not `lobby_players` WAL)
2. `match-schema.sql` — matches / seats (keeps `matches` **out** of Realtime; publishes `match_players` and sanitized `match_live_stream`; locks `question_bank` so `answer_key` is not readable by `anon` / `authenticated`)
3. `profile-schema.sql` — `player_stats` W/L
4. `matchmaking-schema.sql` — shared queue, mode votes / playlists, sudden death

Re-run after pulls that change these files. Friend lobbies are forced to **2** seats (1v1). Keep the **Data API** enabled for service-role PostgREST; `anon` has no table grants, and `authenticated` may `SELECT` only seated match/queue rows needed for Realtime. Mutation RPCs stay **service_role** only. `schema.sql` also revokes PostgreSQL's **global** default `EXECUTE` grant to `PUBLIC` on new functions, because a schema-scoped revoke cannot remove that grant.

App env (also set these in Netlify → Environment variables):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only)

Auth → URL configuration: Site URL + redirect allow-list must include your Netlify origin and `https://<site>/login` (password reset).

**Anonymous sign-ins:** turn on under Authentication → Providers (or Settings) so guests can play without email. Local CLI has `enable_anonymous_sign_ins: true` in `config.jsonc`.

**hCaptcha:** enable under Authentication → Attack Protection / CAPTCHA. Paste the hCaptcha **secret** only in the Supabase dashboard (never in the app). The public **site key** is used by login, signup, and guest play (`NEXT_PUBLIC_HCAPTCHA_SITE_KEY`, with a default in code).

## Local CLI

```bash
bunx supabase start   # needs Docker
```

`config.jsonc` is the CLI v3 default. Seeds are **off** (`db.seed.enabled = false`) because there is no `seed.sql` yet. `db.migrations.schema_paths` is empty — the `*.sql` files above are **not** wired as CLI migrations. Prefer the SQL editor on the hosted project until those files are converted into `supabase/migrations/`.

Do not commit `.temp/`, `.branches`, or env files with secrets (see `.gitignore`).
