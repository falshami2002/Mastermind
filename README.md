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

3. In the Supabase SQL editor, run `supabase/schema.sql` (creates tables, grants, Realtime replica identity, and atomic create/join RPCs).

4. Paste Project Settings → API values into `.env.local`:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (optional but recommended for server routes)

5. Install and run:

```bash
npm install
npm run dev
```

Open `/dashboard` to create or join a lobby. Without env vars, API routes return `503` with a clear configuration message.

## API

- `POST /api/create-lobby` `{ "displayName": "Firas", "maxPlayers": 4 }`
- `POST /api/join-lobby` `{ "code": "ABC123", "displayName": "Alex" }`
- `GET /api/lobby/:code`
