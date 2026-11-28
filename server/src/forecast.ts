import { address, createSolanaRpc } from '@solana/kit';
import type { Env } from './env';
import { base64Bytes } from './chain';

/**
 * Forecast shows are decided by the real SOL price, read from Pyth's on-chain price account on Solana mainnet (the
 * sponsored SOL/USD push feed, owner rec5EKMG… the Pyth receiver). Pyth's Hermes HTTP API answers "unauthorized"
 * without a key (2026-11-28), so we read the account directly.
 *
 * The prompt names only the line, never a clock time, so its hash (on-chain) does not depend on when the room fills:
 * "Will JUP be above $0.2416, 15 minutes after the show starts?". The outcome is read FORECAST_MS after the room's
 * on-chain start. Topic ids carry the asset and the line in micro-dollars: "fc_<ASSET>_<micro>".
 */
/**
 * Assets a forecast can be about: Solana tokens whose Pyth price is pushed on-chain often (checked 2026-11-28: these
 * update within a minute; BONK, WIF, RAY and others were days old, and SKR has no on-chain Pyth account). Each account
 * is the Pyth push-oracle PDA for the feed (program pythWSns…, shard 0).
 */
export const ASSETS = {
  SOL: '7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE',
  JUP: '7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5',
  JTO: '7ajR2zA4MGMMTqRAVjghTKqPPn4kbrj3pYkAVRVwTGzP',
  PYTH: '8vjchtMuJNY4oFQdTi8yCe6mhCaNBFaUbktT482TpLPS',
} as const;
export type Asset = keyof typeof ASSETS;
export const ASSET_IDS = Object.keys(ASSETS) as Asset[];
export const SOL_USD_ACCOUNT = ASSETS.SOL;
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

export async function assetPrice(env: Env, asset: Asset): Promise<{ price: number; publishTime: number }> {
  const { value } = await mainnetRpc(env).getAccountInfo(address(ASSETS[asset]), { encoding: 'base64' }).send();
  if (!value) throw new Error(`Pyth ${asset}/USD account not found`);
  return decodePythPrice(base64Bytes(value.data[0]));
}
export const solPrice = (env: Env) => assetPrice(env, 'SOL');

/** Digits that make the line meaningful: $70.89, $2.037, $0.2416, $0.04643. */
const decimals = (usd: number) => (usd >= 10 ? 2 : usd >= 1 ? 3 : usd >= 0.1 ? 4 : 5);
export const fmtUsd = (usd: number) => `$${usd.toFixed(decimals(usd))}`;
/**
 * UP or DOWN (2026-11-29): "Will SOL go up in the 15 minutes after the show starts?". No price in the prompt (so its
 * on-chain hash never depends on timing): the start price is read from Pyth when the show starts on-chain, the end
 * price FORECAST_MS later, and UP wins when the end is higher. Ids: "fc_<ASSET>_up". Older shows had a fixed line
 * ("fc_<ASSET>_<micro>", "above $X") and still parse, with micro set.
 */
export const forecastText = (asset: Asset) => `Will ${asset} go up in the 15 minutes after the show starts?`;
export const forecastId = (asset: Asset) => `fc_${asset}_up`;
const oldText = (asset: Asset, micro: number) => `Will ${asset} be above ${fmtUsd(micro / 1e6)}, 15 minutes after the show starts?`;
export function parseForecast(id: string | null | undefined, text: string): { asset: Asset; micro?: number } | null {
  const up = /^fc_([A-Z]+)_up$/.exec(id ?? '');
  if (up && up[1] in ASSETS) return forecastText(up[1] as Asset) === text ? { asset: up[1] as Asset } : null;
  const m = /^fc_([A-Z]+)_(\d{1,12})$/.exec(id ?? '');
  if (!m || !(m[1] in ASSETS)) return null;
  const asset = m[1] as Asset, micro = Number(m[2]);
  return oldText(asset, micro) === text ? { asset, micro } : null;
}
/** The price now, in micro-dollars, when Pyth's is fresh; null otherwise (the start price of an UP/DOWN show). */
export async function freshMicro(env: Env, asset: Asset, now: number): Promise<number | null> {
  const p = await assetPrice(env, asset).catch(() => null);
  return p && now / 1000 - p.publishTime <= MAX_AGE_S ? Math.round(p.price * 1e6) : null;
}

/** A prompt per asset whose Pyth price is fresh right now. */
export async function newForecasts(env: Env): Promise<{ id: string; text: string; asset: Asset; price: number }[]> {
  const out = await Promise.all(
    ASSET_IDS.map(async (asset) => {
      const p = await assetPrice(env, asset).catch(() => null);
      if (!p || Date.now() / 1000 - p.publishTime > MAX_AGE_S) return null;
      return { id: forecastId(asset), text: forecastText(asset), asset, price: p.price };
    }),
  );
  return out.filter((x): x is NonNullable<typeof x> => !!x);
}

/** The outcome, once the price is fresh: 1 = UP / YES (above the start price or line), 2 = DOWN / NO. */
export async function forecastOutcome(env: Env, asset: Asset, micro: number, now: number): Promise<{ winner: 1 | 2; price: number } | null> {
  const p = await assetPrice(env, asset);
  if (now / 1000 - p.publishTime > MAX_AGE_S) return null;
  return { winner: Math.round(p.price * 1e6) > micro ? 1 : 2, price: p.price };
}
