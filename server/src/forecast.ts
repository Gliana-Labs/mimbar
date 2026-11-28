import { address, createSolanaRpc } from '@solana/kit';
import type { Env } from './env';
import { base64Bytes } from './chain';

/**
 * Forecast shows are decided by the real SOL price, read from Pyth's on-chain price account on Solana mainnet (the
 * sponsored SOL/USD push feed, owner rec5EKMG… the Pyth receiver). Pyth's Hermes HTTP API answers "unauthorized"
 * without a key (2026-11-28), so we read the account directly.
 *
 * The prompt names only the line, never a clock time, so its hash (on-chain) does not depend on when the room fills:
 * "Will SOL be above $71.32, 15 minutes after the show starts?". The outcome is read FORECAST_MS after the room's
 * on-chain start. Topic ids carry the line: "fc_SOL_<cents>".
 */
export const SOL_USD_ACCOUNT = '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE';
export const FORECAST_MS = 15 * 60_000;
/** A price older than this is not trusted for the outcome (the read is retried on the next tick). */
const MAX_AGE_S = 120;

/** Mainnet RPC: the server's provider key when it is a Helius URL (same key, mainnet host), else the public RPC. */
function mainnetRpc(env: Env) {
  const own = env.SOLANA_RPC ?? '';
  const url = own.includes('helius-rpc.com') ? own.replace('devnet.helius-rpc.com', 'mainnet.helius-rpc.com') : 'https://api.mainnet-beta.solana.com';
  return createSolanaRpc(url);
}

/** Pyth PriceUpdateV2: discriminator(8) write_authority(32) verification_level(1|2) feed_id(32) price(i64) conf(u64) expo(i32) publish_time(i64)… */
export function decodePythPrice(data: Uint8Array): { price: number; publishTime: number } {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let o = 8 + 32;
  o += data[o] === 0 ? 2 : 1;
  o += 32;
  const price = v.getBigInt64(o, true);
  o += 16;
  const expo = v.getInt32(o, true);
  o += 4;
  const publishTime = Number(v.getBigInt64(o, true));
  return { price: Number(price) * 10 ** expo, publishTime };
}

export async function solPrice(env: Env): Promise<{ price: number; publishTime: number }> {
  const { value } = await mainnetRpc(env).getAccountInfo(address(SOL_USD_ACCOUNT), { encoding: 'base64' }).send();
  if (!value) throw new Error('Pyth SOL/USD account not found');
  return decodePythPrice(base64Bytes(value.data[0]));
}

export const forecastText = (cents: number) => `Will SOL be above $${(cents / 100).toFixed(2)}, 15 minutes after the show starts?`;
export const forecastId = (cents: number) => `fc_SOL_${cents}`;
export function parseForecast(id: string | null | undefined, text: string): { cents: number } | null {
  const m = /^fc_SOL_(\d{1,9})$/.exec(id ?? '');
  if (!m) return null;
  const cents = Number(m[1]);
  return forecastText(cents) === text ? { cents } : null;
}

/** A fresh prompt with the line at the current price. */
export async function newForecast(env: Env): Promise<{ id: string; text: string; price: number }> {
  const { price } = await solPrice(env);
  const cents = Math.round(price * 100);
  return { id: forecastId(cents), text: forecastText(cents), price };
}

/** The outcome, once the price is fresh: 1 = YES (above the line), 2 = NO. */
export async function forecastOutcome(env: Env, cents: number, now: number): Promise<{ winner: 1 | 2; price: number } | null> {
  const p = await solPrice(env);
  if (now / 1000 - p.publishTime > MAX_AGE_S) return null;
  return { winner: Math.round(p.price * 100) > cents ? 1 : 2, price: p.price };
}
