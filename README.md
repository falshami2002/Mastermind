# Mastermind

FIFA-inspired Next.js front end with Supabase-backed lobbies (replacing the earlier AWS Lambda / DynamoDB / API Gateway WebSocket plan). Inspired by [SDS Football Mastermind](https://www.youtube.com/playlist?list=PLlGQ4PjqgAUfcR5Sxf-j4qSWR9u_BH5sG).

## Stack

- Next.js 15 (App Router) — lobby authorization and game rules live here
- FIFA-inspired shared UI shell (`app/components/fifa/*`, `app/theme/fifa.ts`)
- Supabase Auth + Postgres + Realtime (tables/reads; service role for writes)

## Setup

1. Copy env template:

```bash
cp .env.example .env.local
```

2. Create a free [Supabase](https://supabase.com) project.

3. In the Supabase SQL editor, run `supabase/schema.sql` (tables, RLS select-only, Realtime, repair trigger). Re-run after pulls that change the schema.

4. Paste Project Settings → API values into `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (**required** for create/join/leave)

5. Install and run:

```bash
bun install
bun run dev
```

Open `/dashboard` to create or join a lobby (sign-in required). Seats are bound to Auth users (`lobby_players.user_id`). Next.js authorizes the cookie user, then calls service-role RPCs with that `user_id` for atomic create/join/leave. Invite links stay public to browse. Without env vars, API routes return `503`.

Auth: enable the Email provider under Authentication → Providers, then use `/signup` and `/login`.

## API

Mutations require a signed-in Supabase Auth cookie session (`401` otherwise) and `SUPABASE_SERVICE_ROLE_KEY`.

- `POST /api/create-lobby` `{ "displayName": "Firas", "clientId": "<uuid>", "maxPlayers": 4 }`
- `POST /api/join-lobby` `{ "code": "ABC123", "displayName": "Alex", "clientId": "<uuid>" }`
- `POST /api/leave-lobby` `{ "lobbyId": "<uuid>", "clientId": "<uuid>" }` (`clientId` optional)
- `GET /api/my-lobby` (signed-in seat restore; `{ "lobby": null }` when none)
- `GET /api/lobby/:code` (public read)
