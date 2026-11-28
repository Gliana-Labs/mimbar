import { address } from '@solana/kit';
import type { Deps } from './engine';
import type { Env } from './env';
import { rpcFor } from './chain';
import { fetchMaybePromo, findPromoPda, PROMO_AD, PROMO_BOOST } from './generated';

/**
 * Paid promotion (program: buy_promo, USDC to TREASURY_WALLET). The server shows a promotion only after reading its
 * on-chain Promo record, and records each promo id once, so nothing is shown unpaid and one payment shows once.
 *  - boost: a room, or a sponsor listing, pinned at the top of its list with a Featured badge for BOOST_MS (stacks);
 *  - sponsor (kind PROMO_AD): a listing kept FOREVER on the Sponsors page, plus AD_SHOWS shows: each room that goes on
 *    air takes one sponsor with shows left (assignSponsor) and shows it on its banners. A top-up (same price) adds
 *    AD_SHOWS more. With no quota anywhere, rooms show the house sponsors.
 */
export const BOOST_MS = 60 * 60 * 1000;
/** Shows per sponsor purchase or top-up. */
export const AD_SHOWS = 10;
/** Kept for /api/promos (hours); a listing itself never expires. */
export const AD_MS = 0;
const ADS = 'sponsors';
const YEARS_S = 10 * 365 * 24 * 3600;

export interface Ad {
  id: string;
  text: string;
  by: string;
  /** Optional https link (the sponsor's product or project), shown with its domain. */
  link?: string;
  /** Kept for old clients: 0 = never expires. */
  until: number;
  /** Shows left on room banners (each room that goes on air with this sponsor takes one). */
  quota?: number;
  /** Shows used so far. */
  shown?: number;
  createdAt?: number;
  /** Wallet that paid for it (only its owner can boost or top it up). */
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

/** Every sponsor listing (kept forever): boosted first, then those with shows left, then the newest. */
export async function activeAds(deps: Deps): Promise<Ad[]> {
  try {
    const all = JSON.parse((await deps.store.getKey(ADS)) ?? '[]') as Ad[];
    const now = deps.now();
    return all.sort(
      (a, b) =>
        Number((b.featuredUntil ?? 0) > now) - Number((a.featuredUntil ?? 0) > now) ||
        Number((b.quota ?? 0) > 0) - Number((a.quota ?? 0) > 0) ||
        (b.createdAt ?? 0) - (a.createdAt ?? 0),
    );
  } catch {
    return [];
  }
}
const saveAds = (deps: Deps, ads: Ad[]) => deps.store.putKey(ADS, JSON.stringify(ads.slice(0, 300)), YEARS_S);

/**
 * The sponsor for a room going on air: a paid listing with shows left (the one shown least, boosted ones first), and
 * one show taken from its quota; else a house sponsor. Called once per room (claimKey in the engine).
 */
export async function assignSponsor(deps: Deps): Promise<Ad> {
  const ads = await activeAds(deps);
  const now = deps.now();
  const live = ads.filter((a) => (a.quota ?? 0) > 0).sort((a, b) => Number((b.featuredUntil ?? 0) > now) - Number((a.featuredUntil ?? 0) > now) || (a.shown ?? 0) - (b.shown ?? 0));
  const pick = live[0];
  if (!pick) return HOUSE_ADS[Math.floor(now / 60000) % HOUSE_ADS.length];
  pick.quota = (pick.quota ?? 0) - 1;
  pick.shown = (pick.shown ?? 0) + 1;
  await saveAds(deps, ads);
  return pick;
}

/** Records a paid boost (the caller checked the wallet signed in). Returns when it ends. */
export async function applyBoost(deps: Deps, wallet: string, idHex: string, room: string): Promise<number> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_BOOST) throw new PromoError('not_paid', 'Pay for the boost first (0.50 USDC on Solana).', 402);
  if (!(await deps.store.getShow(room))) throw new PromoError('not_found', 'No such room.', 404);
  if (!(await deps.store.claimKey(`promo:${idHex}`, room, YEARS_S))) return boostedUntil(deps, room); // already applied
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
  if (!(await deps.store.claimKey(`promo:${idHex}`, `ad:${adId}`, YEARS_S))) return ad.featuredUntil ?? 0; // already applied
  ad.featuredUntil = Math.max(ad.featuredUntil ?? 0, deps.now()) + BOOST_MS;
  await saveAds(deps, all);
  return ad.featuredUntil;
}

/** Records a paid sponsor listing (text already through the content check): listed forever, with AD_SHOWS shows. */
export async function applyAd(deps: Deps, wallet: string, idHex: string, text: string, by: string, link?: string): Promise<Ad> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_AD) throw new PromoError('not_paid', 'Pay for the listing first (2 USDC on Solana).', 402);
  const ads = await activeAds(deps);
  const existing = ads.find((a) => a.id === idHex);
  if (existing) return existing;
  if (!(await deps.store.claimKey(`promo:${idHex}`, 'ad', YEARS_S))) throw new PromoError('used', 'This payment was already used.', 409);
  const ad: Ad = { id: idHex, text, by, owner: wallet, ...(link ? { link } : {}), until: 0, quota: AD_SHOWS, shown: 0, createdAt: deps.now() };
  await saveAds(deps, [ad, ...ads]);
  return ad;
}

/** A top-up: the same payment (kind PROMO_AD) adds AD_SHOWS shows to one of the wallet's own listings. */
export async function topUpAd(deps: Deps, wallet: string, idHex: string, adId: string): Promise<Ad> {
  const p = await readPromo(deps.env, wallet, idHex);
  if (!p || p.kind !== PROMO_AD) throw new PromoError('not_paid', 'Pay for the top-up first (2 USDC on Solana).', 402);
  const ads = await activeAds(deps);
  const ad = ads.find((a) => a.id === adId);
  if (!ad) throw new PromoError('not_found', 'No such sponsor listing.', 404);
  if (ad.owner !== wallet) throw new PromoError('not_yours', 'Only the listing\'s owner can top it up.', 403);
  if (!(await deps.store.claimKey(`promo:${idHex}`, `topup:${adId}`, YEARS_S))) return ad; // already applied
  ad.quota = (ad.quota ?? 0) + AD_SHOWS;
  await saveAds(deps, ads);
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
