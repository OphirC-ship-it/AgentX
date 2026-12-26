# AgentX

AgentX is the AI Agent Readiness & Compatibility Checker. It scans a public website and scores how usable that site is for AI agents and crawlers.

## What it does

- Free URL scan with an overall Agent Readiness Score (0–100) and sub-scores
- High-level compatibility indications for GPTBot, ChatGPT-User, ClaudeBot, Claude-User, PerplexityBot, Google-Extended, Grok/xAI, and headless browser agents
- Google Sign-In gate for the full per-agent report, deep TLS/DNS root-cause analysis, branded PDF download, and E2E flow tester
- Local/preview **Demo Sign-In** when Google OAuth is not configured, or when `ENABLE_DEMO_AUTH=true`
- Basic `/admin` overview of scans, E2E runs, latency, and quota usage

## Setup

```bash
npm install
cp .env.example .env.local
# set AUTH_SECRET to a random string
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are empty, Demo Sign-In is enabled automatically and the Google button stays visible but disabled.

## Google OAuth

AgentX uses the OAuth 2.0 Authorization Code flow with a CSRF `state` cookie and PKCE.

1. Create a Web application OAuth client in Google Cloud Console.
2. Add the authorized JavaScript origin and redirect URI for each environment:
   - Production origin: `https://agentx-alpha-ruddy.vercel.app`
   - Production redirect URI: `https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback`
   - Local origin: `http://localhost:3000`
   - Local redirect URI: `http://localhost:3000/api/auth/google/callback`
3. Set these environment variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `AUTH_SECRET`
   - optional `NEXT_PUBLIC_APP_URL`
   - optional `ADMIN_EMAILS`
   - optional `ENABLE_DEMO_AUTH=true`
4. Restart the dev server, or redeploy on Vercel.

Start URL: `/api/auth/google?returnTo=/scan/<id>`
Callback URL: `/api/auth/google/callback`
Session check: `GET /api/auth/me`
Sign out: `POST /api/auth/logout`

The redirect URI is built from `NEXT_PUBLIC_APP_URL` when set. Otherwise AgentX uses `x-forwarded-proto` and `x-forwarded-host`, so the same deployment works on the Vercel URL, a custom domain, and localhost.

## Tests and production build

```bash
npm test
npm run build
```

## Vercel

1. Import the repo into Vercel.
2. Set `AUTH_SECRET`.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
4. In Google Cloud Console, add authorized JavaScript origin `https://agentx-alpha-ruddy.vercel.app` and redirect URI `https://agentx-alpha-ruddy.vercel.app/api/auth/google/callback`.
5. Optionally set `NEXT_PUBLIC_APP_URL=https://agentx-alpha-ruddy.vercel.app` and `ADMIN_EMAILS`.
6. Deploy.

Notes:

- Persistence uses Firestore when Firebase Admin credentials are set. When they are missing, AgentX falls back to the current JSON/tmp store so local and preview still work. Direct client access is denied in `firestore.rules`.
- The E2E tester uses Playwright and Chrome/Chromium. If Chromium is unavailable in a serverless runtime, the API returns a clear message instead of crashing.
- Every outbound fetch and browser navigation is checked by the SSRF guard: only `http`/`https`, public DNS results, and re-validated redirects.

## Firebase setup (Ophir)

1. Create a Firebase project and a Firestore database.
2. Create a service account with the Cloud Datastore User role (or Firebase Admin).
3. In Vercel, set either `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_PROJECT_ID` + `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY`.
4. Publish `firestore.rules` from this repo. The rules deny all direct client reads and writes.
5. Redeploy. `/api/logs` should then report `storageMode: firestore`.

Until those env vars exist, preview and local keep using the current fallback store.

## CDN logs (Stage A)

Signed-in users can upload Cloudflare CSV/JSON/NDJSON exports or connect a read-only Cloudflare token. Other CDN parsers can plug into the same screening and analysis path later.

## Safety

The E2E runner never submits payments, purchases, or irreversible forms, and never enters credentials or payment data.
