import type { Store } from './store';

/**
 * A player's character: blob colour, hat, stage name and a free house voice. Stored per wallet (Supabase kv), read
 * by the engine when a debater takes a seat, drawn by the app and the 3D stage. The lists here are the single source:
 * the app fetches them from GET /api/look, so a new hat or voice only needs adding here (and drawing in both
 * renderers).
 */
export const COLORS = ['#FF5C8A', '#38BDF8', '#8B5CF6', '#34D399', '#FFC93C', '#FB923C', '#F472B6', '#2DD4BF'] as const;
/** The crown is not here: it is the winner's, drawn by the stage on whoever won. */
export const HATS = ['none', 'party', 'beret', 'headphones', 'bow', 'shades', 'chef', 'cap', 'halo', 'tiara'] as const;
/** Hats you have to buy in the shop (the rest are free). */
export const PREMIUM_HATS = ['halo', 'tiara'] as const;
export const SKINS = ['none', 'glitter', 'rainbow', 'galaxy', 'gold'] as const;
export const EYES = ['none', 'sparkle', 'heart', 'star', 'anime'] as const;
export const EFFECTS = ['none', 'sparkles', 'hearts', 'notes', 'raincloud'] as const;
export type Skin = (typeof SKINS)[number];
export type Eyes = (typeof EYES)[number];
export type Effect = (typeof EFFECTS)[number];

/**
 * The shop, paid in SKR on-chain (buy_item). The INDEX is the program's item id and the price must equal the
 * program's ITEM_PRICES[index] (anchor/programs/mimbar/src/constants.rs); a test checks this list against it. New
 * items are appended, never inserted.
 */
export const SHOP = [
  { id: 'glitter', slot: 'skin', name: 'Glitter', price: 40 },
  { id: 'rainbow', slot: 'skin', name: 'Rainbow', price: 60 },
  { id: 'galaxy', slot: 'skin', name: 'Galaxy', price: 120 },
  { id: 'gold', slot: 'skin', name: 'Solid gold', price: 80 },
  { id: 'sparkle', slot: 'eyes', name: 'Sparkle eyes', price: 15 },
  { id: 'heart', slot: 'eyes', name: 'Heart eyes', price: 20 },
  { id: 'star', slot: 'eyes', name: 'Star eyes', price: 20 },
  { id: 'anime', slot: 'eyes', name: 'Anime eyes', price: 25 },
  { id: 'sparkles', slot: 'effect', name: 'Sparkle aura', price: 30 },
  { id: 'hearts', slot: 'effect', name: 'Floating hearts', price: 30 },
  { id: 'notes', slot: 'effect', name: 'Music notes', price: 25 },
  { id: 'raincloud', slot: 'effect', name: 'Little rain cloud', price: 20 },
  { id: 'halo', slot: 'hat', name: 'Halo', price: 50 },
  { id: 'tiara', slot: 'hat', name: 'Tiara', price: 60 },
] as const;
/** Debate backgrounds, free for any room creator (the operator decided stages are not sold, 2026-11-28). */
export const THEMES = ['candy', 'agora', 'keraton'] as const;
export type Theme = (typeof THEMES)[number];
export type ShopSlot = (typeof SHOP)[number]['slot'];
export const shopIndex = (slot: ShopSlot, id: string) => SHOP.findIndex((x) => x.slot === slot && x.id === id);
export type Hat = (typeof HATS)[number];

/**
 * Free house voices: ElevenLabs premade voices, spoken through the GlianaAI gateway (no ElevenLabs credits). Each id
 * was checked through the gateway on 2026-11-28 (an unknown id fails there rather than falling back).
 */
export const HOUSE_VOICES = [
  { id: 'professor', name: 'The Professor', vibe: 'Warm British, measured', voiceId: 'JBFqnCBsd6RMkjVDRZzb' },
  { id: 'anchor', name: 'News Anchor', vibe: 'Calm, clear, trustworthy', voiceId: '21m00Tcm4TlvDq8ikWAM' },
  { id: 'narrator', name: 'Deep Narrator', vibe: 'Big, slow, dramatic', voiceId: 'pNInz6obpgDQGcFmaJgB' },
  { id: 'sweet', name: 'Sweet Storyteller', vibe: 'Soft, friendly, bright', voiceId: 'EXAVITQu4vr4xnSDxMaL' },
  { id: 'firebrand', name: 'Young Firebrand', vibe: 'Punchy, energetic', voiceId: 'TxGEqnHWrfWFTfGW9XjX' },
  { id: 'captain', name: 'Bold Captain', vibe: 'Strong, confident', voiceId: 'AZnzlk1XvdvUeBnXmlld' },
  { id: 'aussie', name: 'Chill Aussie', vibe: 'Laid-back, casual', voiceId: 'IKne3meq5aSn9XLyUdCD' },
  { id: 'uncle', name: 'Grumpy Uncle', vibe: 'Raspy, seen it all', voiceId: 't0jbNlBVZ17f02VDIeMI' },
] as const;
export type HouseVoiceId = (typeof HOUSE_VOICES)[number]['id'];
export const PREVIEW_LINE = 'Ladies and gentlemen, my opponent means well, but tonight the facts are on my side.';

export interface Look {
  name: string;
  color: string;
  hat: Hat;
  voice: HouseVoiceId;
  skin: Skin;
  eyes: Eyes;
  effect: Effect;
  /** True when the player chose a house voice even though they own a voice (their own voice is the default). */
  useHouse?: boolean;
}

const KEY = (wallet: string) => `profile:${wallet}`;
const TEN_YEARS = 10 * 365 * 24 * 3600;

/** Clean, validated: unknown values fall back to the defaults instead of failing a save. */
export function cleanLook(input: Partial<Record<keyof Look, unknown>>, fallback?: Look): Look {
  const name = String(input.name ?? fallback?.name ?? '')
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .trim()
    .slice(0, 20);
  // Any #RRGGBB: the app picks from a hue bar (candy saturation/lightness), the presets are only suggestions.
  const color = typeof input.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(input.color) ? input.color.toUpperCase() : (fallback?.color ?? COLORS[0]);
  const hat = HATS.includes(input.hat as Hat) ? (input.hat as Hat) : (fallback?.hat ?? 'none');
  const voice = HOUSE_VOICES.some((v) => v.id === input.voice) ? (input.voice as HouseVoiceId) : (fallback?.voice ?? 'professor');
  const pick = <T extends string>(list: readonly T[], v: unknown, fb: T | undefined): T => (list.includes(v as T) ? (v as T) : (fb ?? list[0]));
  const useHouse = typeof input.useHouse === 'boolean' ? input.useHouse : (fallback?.useHouse ?? false);
  return { name, color, hat, voice, skin: pick(SKINS, input.skin, fallback?.skin), eyes: pick(EYES, input.eyes, fallback?.eyes), effect: pick(EFFECTS, input.effect, fallback?.effect), useHouse };
}

export async function getLook(store: Store, wallet: string): Promise<Look | null> {
  const raw = await store.getKey(KEY(wallet)).catch(() => null);
  if (!raw) return null;
  try {
    return cleanLook(JSON.parse(raw));
  } catch {
    return null;
  }
}

export async function putLook(store: Store, wallet: string, look: Look): Promise<void> {
  await store.putKey(KEY(wallet), JSON.stringify(look), TEN_YEARS);
}

export const houseVoiceId = (id: string | undefined) => HOUSE_VOICES.find((v) => v.id === id)?.voiceId;

/**
 * Premium choices the wallet does not own are taken off (back to 'none'), so a look can only wear what was bought
 * on-chain. `owned` is the set of item ids the wallet holds (chain.ts ownedItems).
 */
export function wearOnlyOwned(look: Look, owned: Set<number>): Look {
  const ok = (slot: ShopSlot, id: string) => id === 'none' || shopIndex(slot, id) < 0 || owned.has(shopIndex(slot, id));
  return {
    ...look,
    skin: ok('skin', look.skin) ? look.skin : 'none',
    eyes: ok('eyes', look.eyes) ? look.eyes : 'none',
    effect: ok('effect', look.effect) ? look.effect : 'none',
    hat: ok('hat', look.hat) ? look.hat : 'none',
  };
}
