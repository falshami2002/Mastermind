# Mastermind

FIFA-inspired Next.js front end with Supabase-backed lobbies (replacing the earlier AWS Lambda / DynamoDB / API Gateway WebSocket plan). Inspired by [SDS Football Mastermind](https://www.youtube.com/playlist?list=PLlGQ4PjqgAUfcR5Sxf-j4qSWR9u_BH5sG).

## Stack

- Next.js 15 (App Router) — lobby authorization and game rules live here
- FIFA-inspired shared UI shell (`app/components/fifa/*`, `app/theme/fifa.ts`)
- Supabase Auth + Postgres + Realtime; lobby writes via Next.js → service-role RPCs
- Mode catalogue UI at `/modes` (Lies, Buzzer, What Do You Know, 20 Questions, Career Paths)
- Profile / form at `/profile` (Supabase `player_stats` for signed-in users; guests keep no W/L)
- Match engine (1v1 start / buzz / answer / advance) via Next.js + service-role RPCs
- Live match boards wake over Supabase Realtime (broadcast + `match_players`), then refresh via `GET /api/match/:id`

## Setup

1. Copy env template:

```bash
cp .env.example .env.local
```

2. Create a free [Supabase](https://supabase.com) project.

3. In the Supabase SQL editor, run in order: `supabase/schema.sql`, `supabase/match-schema.sql`, `supabase/profile-schema.sql` (W/L form), then `supabase/matchmaking-schema.sql` (shared queue, dual mode votes, sudden death). Re-run after pulls that change the schema.

4. Paste Project Settings → API values into `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (**required** for create/join/leave)

5. Install and run:

```bash
bun install
bun run dev
```

Open `/dashboard` to **Find match** (shared queue, no mode split) or **Play a friend** (create/join code). Seats are bound to Auth users (`lobby_players.user_id`). Friend lobbies pick any number of modes for a playlist series; queue lobbies each vote one mode and play both. If series points tie, host starts sudden-death **Buzzer** rounds until someone answers correctly. Blank display names become `Guest####`; duplicate names in a lobby/match are rejected. Find match waits on Supabase Realtime (`matchmaking_queue` DELETE wake) plus a slow fallback poll — not a 1s chatter loop. Invite links stay public to browse. Without env vars, API routes return `503`.

Auth: enable the Email provider under Authentication → Providers for `/signup` and `/login`. For guest play, also enable **Anonymous sign-ins** (Dashboard → Authentication → Providers, and `auth.enable_anonymous_sign_ins` in `supabase/config.jsonc`). Anonymous users are normal `auth.users` rows (`is_anonymous`), so lobby/match seats bound to `user_id` keep working via the same cookie session + service-role RPCs.

### Netlify

`netlify.toml` builds with Bun (`BUN_VERSION=1.4.5`) and `@netlify/plugin-nextjs` (publish `.next`). Set the same three Supabase env vars in the Netlify UI (including `SUPABASE_SERVICE_ROLE_KEY`). In Supabase Auth → URL configuration, add the Netlify site URL and `https://<your-site>/login` to the redirect allow-list.

### Data API (PostgREST)

**Keep the Supabase Data API enabled.** Server routes call `.rpc()` / `.from()` with `SUPABASE_SERVICE_ROLE_KEY` through PostgREST. Turning the Data API fully off breaks lobbies (Auth can still work). Lock down by keeping mutation RPCs **service_role only** (already in `schema.sql`). Browser lobby refresh uses `GET /api/lobby/:code`, not client `.from()`.

### Match Realtime

Live boards subscribe to a `match:<id>` channel: peers broadcast a refresh wake after actions, and `match_players` postgres_changes cover leave/score. The client then calls `GET /api/match/:id` for a sanitized snapshot — `matches` is **not** in the Realtime publication (it still stores `answer_key`). Re-run `supabase/match-schema.sql` after pull so seat RLS + publication stay in sync.

## API

Mutations require a signed-in Supabase Auth cookie session (`401` otherwise) and `SUPABASE_SERVICE_ROLE_KEY`.

- `POST /api/create-lobby` `{ "displayName": "Firas", "clientId": "<uuid>", "maxPlayers": 4 }`
- `POST /api/join-lobby` `{ "code": "ABC123", "displayName": "Alex", "clientId": "<uuid>" }`
- `POST /api/leave-lobby` `{ "lobbyId": "<uuid>", "clientId": "<uuid>" }` (`clientId` optional)
- `GET /api/my-lobby` (signed-in seat restore; `{ "lobby": null }` when none)
- `GET /api/lobby/:code` (public read)
- `POST /api/matchmaking/enqueue` `{ "displayName", "clientId" }` (shared queue → 2-seat lobby)
- `POST /api/matchmaking/cancel` · `GET /api/matchmaking/status`
- `POST /api/lobby/vote-mode` `{ "lobbyId", "mode" }` (Find match: each seat picks one)
- `POST /api/lobby/series-modes` `{ "lobbyId", "modes": ["buzzer", "lies", ...] }` (Play a friend playlist)
- `POST /api/match/start` `{ "lobbyId" }` (host; mode from votes / sudden-death Buzzer)
- `GET /api/match/:id` / `GET /api/match/by-lobby/:lobbyId`
- `POST /api/match/:id/buzz` `{ "expectedVersion" }`
- `POST /api/match/:id/answer` `{ "answer" }`
- `POST /api/match/:id/reveal` · `POST /api/match/:id/advance` · `POST /api/match/:id/open-turn`
- `POST /api/match/:id/bid` `{ "action": "raise" | "challenge" | "prove" }` (Lies)
- `POST /api/match/:id/pass` (What Do You Know)
- `POST /api/match/:id/timeout` (expires timed phases)
- `GET /api/profile/stats` (signed-in W/L, form, mode splits)
