# Mastermind

FIFA-inspired Next.js front end with Supabase-backed lobbies (replacing the earlier AWS Lambda / DynamoDB / API Gateway WebSocket plan).

## Stack

- Next.js 15 (App Router)
- FIFA-inspired shared UI shell (`app/components/fifa/*`, `app/theme/fifa.ts`)
- Supabase Postgres + Realtime for create/join lobby and live player lists

## Setup

1. Copy env template:

```bash
cp .env.example .env.local
```

2. Create a free [Supabase](https://supabase.com) project.

3. In the Supabase SQL editor, run `supabase/schema.sql` (creates tables, grants, Realtime replica identity, and atomic create/join/leave RPCs). Re-run after pulls that change the schema.

4. Paste Project Settings → API values into `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (optional but recommended for server routes)

5. Install and run:

```bash
bun install
bun run dev
```

Open `/dashboard` to create or join a lobby (sign-in required). Each seat is bound to `auth.users` via `lobby_players.user_id`; the browser still keeps a local `clientId` for device continuity and refresh restore. Invite links stay public to browse, but create/join/leave need a cookie Auth session. Without env vars, API routes return `503` with a clear configuration message.

Auth: enable the Email provider under Authentication → Providers, then use `/signup` and `/login`. Display names from Auth seed the lobby player name. Share a lobby from the squad panel (copy code or invite link `/dashboard?mode=join&code=…`).

## API

Mutations require a signed-in Supabase Auth cookie session (`401` otherwise). Anon execute on create/join/leave RPCs is revoked; only `authenticated` (+ `service_role`) may call them.

- `POST /api/create-lobby` `{ "displayName": "Firas", "clientId": "<uuid>", "maxPlayers": 4 }`
- `POST /api/join-lobby` `{ "code": "ABC123", "displayName": "Alex", "clientId": "<uuid>" }`
- `POST /api/leave-lobby` `{ "lobbyId": "<uuid>", "clientId": "<uuid>" }` (`clientId` optional; leave matches the Auth user)
- `GET /api/my-lobby` (signed-in seat restore; `{ "lobby": null }` when none)
- `GET /api/lobby/:code` (public read)
