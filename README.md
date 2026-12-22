# Agent Readiness Checker

MVP web app that scans a public website and scores how usable it is for AI agents and crawlers.

## What it does

- Free URL scan with an overall Agent Readiness Score (0–100) and sub-scores
- High-level compatibility indications for GPTBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, Google-Extended, Grok/xAI, and headless browser agents
- Google Sign-In gate for the full per-agent report and E2E flow tester
- Local/preview **Demo Sign-In** when Google OAuth is not configured
- Basic `/admin` overview of scans, E2E runs, latency, and quota usage

## Setup

```bash
npm install
cp .env.example .env.local
# set AUTH_SECRET to a random string
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are empty, Demo Sign-In is enabled automatically.

## Google OAuth

1. Create an OAuth client in Google Cloud Console.
2. Add authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
3. Put the client ID and secret in `.env.local` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. Restart the dev server.

Auth.js also accepts `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

## Tests and production build

```bash
npm test
npm run build
```

## Vercel

1. Import the repo into Vercel.
2. Set `AUTH_SECRET`.
3. Set Google OAuth credentials for production, and add `https://<your-domain>/api/auth/callback/google` as a redirect URI.
4. Deploy.

Notes:

- Persistence is a local JSON store behind a repository interface (`lib/store.ts`). On Vercel it writes to `/tmp`, which is ephemeral. Swap the store for Postgres/Neon when you need durable multi-instance storage.
- The E2E tester uses Playwright and a local Chrome/Chromium binary. Serverless hosts often cannot launch a full browser; the API returns a clear error in that case.
- Every outbound fetch and browser navigation is checked by the SSRF guard: only `http`/`https`, public DNS results, and re-validated redirects.

## Safety

The E2E runner never submits payments, purchases, or irreversible forms, and never enters credentials or payment data.
