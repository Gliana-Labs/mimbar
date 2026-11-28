/**
 * Every binding and variable the Mimbar server reads. Vars live in wrangler.jsonc; secrets are set by the operator
 * with `wrangler secret put` and are never committed.
 */
export interface Env {
  /** 'devnet' during the hackathon. */
  CLUSTER: string;
  /** Public Solana JSON-RPC, told to the app (phones can use the public devnet RPC). */
  RPC_URL: string;
  /** SECRET: the server's own RPC (a provider URL with its API key, e.g. Helius devnet). The public devnet RPC
   * answers 403 to Cloudflare Workers (seen 2026-11-28), so reads and the host's transactions go here. */
  SOLANA_RPC?: string;
  /** The Mimbar program (program/mimbar). */
  PROGRAM_ID: string;
  /** The token rooms use: tSKR on devnet (classic SPL, 6 decimals, the host is its mint authority). */
  MINT: string;
  /** This server's public origin, e.g. https://mimbar.glianalabs.com — used in links and the Byte document. */
  PUBLIC_URL: string;
  /** The GlianaAI gateway: speech writing (chat) and the fallback text-to-speech. */
  GATEWAY_URL: string;
  /** The chat model that writes speeches and judges for the AI host. */
  LLM_MODEL: string;
  /** Seconds a filled room stays open for bets before the show may start. Must match the on-chain config. */
  BET_WINDOW_SECONDS?: string;
  /** Supabase project URL. Without it the server keeps everything in memory (local development only). */
  SUPABASE_URL?: string;
  /** Public anon key: the watch page uses it read-only for Realtime. */
  SUPABASE_ANON_KEY?: string;

  // ── secrets ──
  /** Server-side Supabase key. Never sent to a browser. */
  SUPABASE_SERVICE_KEY?: string;
  /** ElevenLabs: voice design, voice clone, text-to-speech in players' voices, speech-to-text for consent. */
  ELEVENLABS_API_KEY?: string;
  /** A GlianaAI gk_ key that pays for speech writing and the fallback voices. */
  GLIANA_KEY?: string;
  /** The host authority keypair: the JSON array a `solana-keygen` file holds (64 numbers). Signs start_show,
   * settle, the faucet, and the house debaters' rooms. */
  HOST_KEY?: string;
  /** HMAC key for wallet sign-in sessions. */
  SESSION_SECRET?: string;
}

/** Waits a room creator may pick before the show starts, counted from the moment an opponent joins (bets stay open). */
export const WAIT_CHOICES_S = [60, 300, 900] as const;
/** The wait for one show: the creator's pick, never shorter than the configured minimum bet window. */
export const showWaitMs = (env: Env, show: { waitS?: number }) => Math.max(betWindowMs(env), (show.waitS ?? 0) * 1000);
export const betWindowMs = (env: Env) => Math.max(0, Number(env.BET_WINDOW_SECONDS ?? 60)) * 1000;
