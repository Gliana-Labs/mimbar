# Mimbar server (Cloudflare Worker)

The show engine, the app's API, the Byte game API and the 3D stage. Money never passes through here: stakes, bets,
votes and results are on Solana (`program/mimbar`); this reads them back and runs the show.

## Routes

| Route | What |
|---|---|
| `GET /watch/:room`, `/watch/run/:runId` | the three.js stage (Byte's `watchUrl`; `frame-ancestors https://app.bytearena.fun`) |
| `GET /api/config` | cluster, RPC, program, mint, betting window |
| `GET/POST /api/topics` | today's three motions (picked daily, fallback list); propose one (AI content check) |
| `GET /api/rooms?phase=open|betting|live|done|all` | lobby lists |
| `GET /api/shows/:room` | one show (public) |
| `POST /api/rooms/sync` | after a transaction: reads the room from the chain; topic/reason texts accepted only if their sha256 matches the chain |
| `POST /api/faucet` | 100 tSKR + 0.02 devnet SOL, once a day per wallet |
| `POST /api/auth/challenge`, `/verify` | wallet sign-in (one signed message) for the voice endpoints |
| `/api/voices/*` | ElevenLabs: design (3 previews), save, consent code, clone (code must be heard by speech-to-text), delete |
| `POST /byte/start`, `GET /byte/state`, `POST /byte/ask|score|wait` | the Byte game (document: `/byte/mimbar.md`) |

A cron runs every minute (up to ~50 s): today's topics, then every active show — starting it when bets close,
retrying stuck speech generation, and making the AI host's decisions when no Byte is hosting.

## Local end to end

```bash
solana-test-validator --reset --bpf-program EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo ../program/mimbar/mimbar.so
npx tsx scripts/setup.mts --rpc http://127.0.0.1:8899 --window 10     # prints MINT
npx tsx scripts/e2e-local.mts --mint <MINT>     # faucet → room → join → bets → AI-hosted show → settle → claims
```

The e2e writes real speeches through the GlianaAI gateway (`~/.config/gliana/key`, a few cents) and checks every
payout against the rules. Verified 2026-11-27: `PAYOUTS MATCH THE RULES`.

## Deploy (operator)

Workers Builds from this folder (root directory `server`), never `wrangler deploy` by hand. Vars are in
`wrangler.jsonc` (set `MINT` from the setup script). Secrets: `HOST_KEY`, `GLIANA_KEY`, `ELEVENLABS_API_KEY`,
`SUPABASE_SERVICE_KEY`, `SESSION_SECRET`; vars `SUPABASE_URL`, `SUPABASE_ANON_KEY`. Supabase schema:
`supabase/schema.sql`.
