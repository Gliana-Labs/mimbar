import { address } from '@solana/kit';
import type { Deps } from './engine';
import type { Env } from './env';
import { rpcFor } from './chain';
import { fetchMaybePromo, findPromoPda, PROMO_AD, PROMO_BOOST } from './generated';

/**
 * Paid promotion (program: buy_promo, USDC to TREASURY_WALLET). The server shows a promotion only after reading its
 * on-chain Promo record, and records each promo id once, so nothing is shown unpaid and one payment shows once.
 *  - boost: a room pinned at the top of every room list, with a Featured badge, for BOOST_MS (stacks on a running boost);
 *  - ad: a short sponsored message rotating on every stage for AD_MS.
 */
export const BOOST_MS = 60 * 60 * 1000;
export const AD_MS = 24 * 60 * 60 * 1000;
const ADS = 'ads';
const DAY_S = 24 * 3600;

export interface Ad {
  id: string;
  text: string;
  by: string;
  /** Optional https link (the sponsor's product or project), shown with its domain. */
  link?: string;
  until: number;
  /** Wallet that paid for it (only its owner can boost it). */
  owner?: string;
  /** Boosted (a paid boost on the ad): first on /sponsors and twice as often on the stage until then. */
  featuredUntil?: number;
}

const boostKey = (room: string) => `boost:${room}`;

/** The on-chain Promo for this buyer and id, or null. */
export async function readPromo(env: Env, wallet: string, idHex: string) {
  const promoId = Uint8Array.from(idHex.match(/../g)!.map((h) => parseInt(h, 16)));
  const [pda] = await findPromoPda({ buyer: address(wallet), promoId });
  const acc = await fetchMaybePromo(rpcFor(env), pda);
  return acc.exists ? acc.data : null;
}

export async function boostedUntil(deps: Deps, room: string): Promise<number> {
  return Number((await deps.store.getKey(boostKey(room)).catch(() => null)) ?? 0);
}

export async function activeAds(deps: Deps): Promise<Ad[]> {
  try {
    const all = JSON.parse((await deps.store.getKey(ADS)) ?? '[]') as Ad[];
    const now = deps.now();
    return all.filter((a) => a.until > now).sort((a, b) => Number((b.featuredUntil ?? 0) > now) - Number((a.featuredUntil ?? 0) > now));
  } catch {
    return [];
  }
}

/** Records a paid boost (the caller checked the wallet signed in). Returns when it ends. */
export async function applyBoost(deps: Deps, wallet: string, idHex: string, room: string): Promise<number> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_BOOST) throw new PromoError('not_paid', 'Pay for the boost first (0.50 USDC on Solana).', 402);
  if (!(await deps.store.getShow(room))) throw new PromoError('not_found', 'No such room.', 404);
  if (!(await deps.store.claimKey(`promo:${idHex}`, room, 400 * DAY_S))) return boostedUntil(deps, room); // already applied
  const until = Math.max(await boostedUntil(deps, room), deps.now()) + BOOST_MS;
  await deps.store.putKey(boostKey(room), String(until), Math.ceil((until - deps.now()) / 1000) + 60);
  return until;
}

/**
 * House sponsors: Gliana Labs' own products, always listed AFTER the paid ads (a paying sponsor always comes first),
 * labelled as ours so nobody mistakes them for a third party.
 */
export const HOUSE_ADS: Ad[] = [
  { id: 'house-glianaai', text: 'GlianaAI: one API, 150+ AI models, pay per call. Powers the voices and words on this stage.', by: 'From Gliana Labs', link: 'https://ai.glianalabs.com/', until: 0 },
  { id: 'house-motion', text: 'GlianaMotion: upload once, get edited short videos for every platform.', by: 'From Gliana Labs', link: 'https://motion.glianalabs.com/', until: 0 },
];
/** What viewers see: the paid ads (boosted first), then the house sponsors. */
export async function shownAds(deps: Deps): Promise<Ad[]> {
  return [...(await activeAds(deps)), ...HOUSE_ADS];
}

/** Records a paid boost on one of the wallet's own running ads. Returns when the boost ends. */
export async function applyAdBoost(deps: Deps, wallet: string, idHex: string, adId: string): Promise<number> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_BOOST) throw new PromoError('not_paid', 'Pay for the boost first (0.50 USDC on Solana).', 402);
  const all = await activeAds(deps);
  const ad = all.find((a) => a.id === adId);
  if (!ad) throw new PromoError('not_found', 'That ad is not running.', 404);
  if (ad.owner !== wallet) throw new PromoError('not_yours', 'Only the ad\'s owner can boost it.', 403);
  if (!(await deps.store.claimKey(`promo:${idHex}`, `ad:${adId}`, 400 * DAY_S))) return ad.featuredUntil ?? 0; // already applied
  ad.featuredUntil = Math.max(ad.featuredUntil ?? 0, deps.now()) + BOOST_MS;
  await deps.store.putKey(ADS, JSON.stringify(all.slice(-50)), 2 * DAY_S);
  return ad.featuredUntil;
}

/** Records a paid stage ad (text already through the content check). */
export async function applyAd(deps: Deps, wallet: string, idHex: string, text: string, by: string, link?: string): Promise<Ad> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_AD) throw new PromoError('not_paid', 'Pay for the ad first (2 USDC on Solana).', 402);
  const ads = await activeAds(deps);
  const existing = ads.find((a) => a.id === idHex);
  if (existing) return existing;
  if (!(await deps.store.claimKey(`promo:${idHex}`, 'ad', 400 * DAY_S))) throw new PromoError('used', 'This payment was already used.', 409);
  const ad: Ad = { id: idHex, text, by, owner: wallet, ...(link ? { link } : {}), until: deps.now() + AD_MS };
  await deps.store.putKey(ADS, JSON.stringify([...ads, ad].slice(-50)), 2 * DAY_S);
  return ad;
}

/** An ad link: https only, no credentials or odd ports, at most 200 characters; anything else is dropped. */
export function cleanLink(raw: unknown): string | undefined {
  const t = String(raw ?? '').trim();
  if (!t) return undefined;
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || t.length > 200) return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

export class PromoError extends Error {
  constructor(public code: string, public detail: string, public status: number) {
    super(detail);
  }
}
