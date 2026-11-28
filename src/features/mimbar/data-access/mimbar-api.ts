import { File as ExpoFile } from 'expo-file-system';
/**
 * Mimbar server calls (server/, a Cloudflare Worker). The server holds show content (speeches, questions, the host's
 * reasons), topics and voices; it never moves money. Rooms, bets, votes and claims are wallet transactions
 * (mimbar/chain.ts) and the server only reads them back from the chain.
 */
import Constants from 'expo-constants'

export const MIMBAR_URL = String(process.env.EXPO_PUBLIC_MIMBAR_URL ?? Constants.expoConfig?.extra?.mimbarUrl ?? 'https://mimbar.glianalabs.com').replace(/\/$/, '')

export type Side = 'pro' | 'contra';
export type Phase = 'waiting' | 'betting' | 'opening' | 'question' | 'answers' | 'closing' | 'verdict' | 'over' | 'cancelled';

export interface Debater {
  wallet: string;
  name: string;
  reason: string;
  reasonHidden?: boolean;
  voiceKind: 'clone' | 'designed' | 'house';
  /** The player's character when they made one (server/src/look.ts). */
  look?: { color: string; hat: string; voice: string; skin?: string; eyes?: string; effect?: string };
}
export interface Speech {
  id: string;
  round: 1 | 2 | 3;
  side: Side;
  text: string;
  audioUrl: string | null;
  durationMs: number;
  at: number;
}
export interface Show {
  /** Boosted (paid promotion): the room is pinned first until then (ms), 0 if not. */
  featuredUntil?: number
  /** Micro-USDC boosted while the boost runs (boosted rooms are ordered by it). */
  boostAmount?: number
  /** Show format (server modes.ts); missing = debate. */
  mode?: string;
  /** Forecast shows: the asset and the line in micro-dollars (old shows: `cents`, SOL), and the outcome time and price once known. */
  forecast?: { asset?: string; micro?: number; cents?: number; startMicro?: number; resolveAt?: number; price?: number };
  theme?: string;
  room: string;
  roomId: string;
  creator: string;
  topic: string;
  topicId: string | null;
  pro: Debater | null;
  contra: Debater | null;
  stake: string;
  mint: string;
  phase: Phase;
  speeches?: Speech[];
  speechCount?: number;
  question: string | null;
  scores: number[];
  reasons: string[];
  host: { kind: 'ai' | 'byte'; name: string } | null;
  pools: { pro: string; contra: string; bettors: number };
  crowd: { pro: number; contra: number };
  winner: 0 | 1 | 2 | 3;
  txs: { start?: string; settle?: string };
  house: boolean;
  error: string | null;
  readyAt: number | null;
  startsAt: number | null;
  now: number;
}
export interface Topic {
  id: string;
  text: string;
  official: boolean;
  day: string;
  hash: string;
}
export interface Config {
  cluster: string;
  rpc: string;
  programId: string;
  mint: string;
  /** Custom voices are paid in USDC (stakes and bets in SKR). */
  usdcMint: string;
  /** Show formats (server modes.ts). */
  modes?: ModeInfo[];
  /** Voice fees in whole USDC. */
  voiceFees: { designed: number; clone: number };
  betWindowSeconds: number;
  voices: boolean;
}
export interface ModeInfo {
  id: string;
  name: string;
  emoji: string;
  noun: string;
  sides: Record<Side, string>;
  rounds: [string, string, string];
  reasonHint: string;
  /** Taste formats: the crowd's votes take round 3. */
  crowdDecides?: boolean;
  /** Decided by a real outcome (Forecast: Pyth's SOL price), not by the host. */
  outcome?: boolean;
}
export const DEBATE: ModeInfo = { id: 'debate', name: 'Debate', emoji: '🎙', noun: 'motion', sides: { pro: 'PRO', contra: 'CONTRA' }, rounds: ['Opening', 'Host question', 'Closing'], reasonHint: 'One reason, in your own words' };
export interface VoicePreview {
  generatedVoiceId: string;
  audioBase64: string;
  mediaType: string;
}
export interface MyVoice {
  kind: 'clone' | 'designed';
  name: string;
  description?: string;
  voiceHash: string;
}

export class MimbarError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body && !(init.body instanceof FormData)) headers['content-type'] = 'application/json';
  if (init.token) headers.authorization = `Bearer ${init.token}`;
  const res = await fetch(`${MIMBAR_URL}${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!res.ok) throw new MimbarError(body.error ?? `http_${res.status}`, body.detail ?? body.error ?? `HTTP ${res.status}`, res.status);
  return body as T;
}

export const getConfig = () => call<Config>('/api/config');
export const getTopics = () => call<{ today: Topic[]; modes?: Record<string, Topic[]>; community: Topic[] }>('/api/topics');
export const addTopic = (text: string) => call<Topic>('/api/topics', { method: 'POST', body: JSON.stringify({ text }) });
export const listRooms = (phase: 'open' | 'betting' | 'live' | 'done' | 'all', wallet?: string) =>
  call<{ rooms: Show[] }>(`/api/rooms?phase=${phase}${wallet ? `&wallet=${wallet}` : ''}`).then((r) => r.rooms);
/** One page of rooms, newest first; pass the previous page's `next` as `before` for the page after it. */
export const listRoomsPage = (phase: 'open' | 'betting' | 'live' | 'done' | 'all', before?: number | null, limit = 20) =>
  call<{ rooms: Show[]; next: number | null }>(`/api/rooms?phase=${phase}&limit=${limit}${before ? `&before=${before}` : ''}`)
export const getShow = (room: string) => call<Show>(`/api/shows/${room}`);
export const syncRoom = (input: { room: string; theme?: string; mode?: string; beat?: string; wait?: number; topic?: string; topicId?: string; side?: Side; reason?: string; name?: string; voiceKind?: Debater['voiceKind'] }) =>
  call<Show>('/api/rooms/sync', { method: 'POST', body: JSON.stringify(input) });
export const useFaucet = (wallet: string) => call<{ signature: string; tokens: number; sol: number; usdc?: number }>('/api/faucet', { method: 'POST', body: JSON.stringify({ wallet }) });
export const watchUrl = (room: string) => `${MIMBAR_URL}/watch/${room}`;

// ── characters ──
export type Hat = 'none' | 'party' | 'beret' | 'headphones' | 'bow' | 'shades' | 'chef' | 'cap' | 'halo' | 'tiara';
export interface Look {
  name: string;
  color: string;
  hat: Hat;
  voice: string;
  /** Shop items (worn only when owned on-chain; the server checks). */
  skin: string;
  eyes: string;
  effect: string;
  /** True when the player picked a house voice although they own a voice (their own voice is the default). */
  useHouse?: boolean;
}
export type ShopSlot = 'skin' | 'eyes' | 'effect' | 'hat' | 'stage';
export interface ShopItem {
  id: string;
  slot: ShopSlot;
  name: string;
  /** Whole SKR. */
  price: number;
  /** The program's item id. */
  itemId: number;
}
export interface LookOptions {
  colors: string[];
  hats: Hat[];
  premiumHats: Hat[];
  shop: ShopItem[];
  voices: { id: string; name: string; vibe: string; preview: string | null }[];
}
export const lookOptions = () => call<LookOptions>('/api/look');
export const getLook = (wallet: string) => call<Look | null>(`/api/profile/${wallet}`);
export const saveLook = (token: string, look: Partial<Look>) => call<Look>('/api/profile', { method: 'POST', token, body: JSON.stringify(look) });
export const ownedItems = (wallet: string) => call<{ owned: number[] }>(`/api/shop/${wallet}`).then((r) => r.owned);

// ── rap beats ──
export interface BeatInfo {
  id: string;
  url: string;
  title: string;
  by: string;
  shared: boolean;
  createdAt: number;
}
/** "Battle the house AI": the house takes the open seat of your FREE room (stake 0) when nobody joined. */
export const houseOpponent = (token: string, room: string) => call<Show>(`/api/rooms/${room}/house`, { method: 'POST', token })
// ── paid promotion (server promos.ts) ──
export interface Ad {
  id: string
  text: string
  by: string
  link?: string
  about?: string
  until: number
  owner?: string
  featuredUntil?: number
  /** Shows left on room banners (a listing itself never expires). */
  quota?: number
  /** Micro-USDC boosted while its boost runs. */
  boost?: number
  shown?: number
  /** Total paid in micro-USDC: the leaderboard. */
  paid?: number
  /** 1 = most paid; 0 = a house sponsor. */
  rank?: number
}
export interface SponsorDetail extends Ad {
  sponsors: number
  roomsShown: { room: string; topic: string; mode: string; phase: string }[]
}
/** The owner takes their sponsor listing down (no refund). */
export const removeSponsor = (token: string, id: string) => call<{ removed: boolean }>(`/api/promos/${id}/remove`, { method: 'POST', token })
export const getSponsor = (id: string) => call<SponsorDetail>(`/api/promos/${id}`)
export const listPromos = () => call<{ ads: Ad[]; fees: { boost: number; ad: number }; hours: { boost: number; ad: number } }>('/api/promos')
export const applyPromo = (token: string, b: { kind: 'boost' | 'ad'; promoId: string; room?: string; ad?: string; text?: string; name?: string; link?: string; about?: string }) =>
  call<{ featuredUntil?: number } & Partial<Ad>>('/api/promos', { method: 'POST', token, body: JSON.stringify(b) })
/** A short cached sample of a player's own (paid) ElevenLabs voice. */
export const voiceSample = (wallet: string) => call<{ url: string; name: string; kind: string }>(`/api/voices/sample?wallet=${wallet}`)
export const listBeats = (wallet?: string) => call<{ studio: BeatInfo[]; shared: BeatInfo[]; mine: BeatInfo[]; fee: number }>(`/api/beats${wallet ? `?wallet=${wallet}` : ''}`);
export const makeBeat = (token: string, b: { beatId: string; prompt: string; title: string; share: boolean }) => call<BeatInfo>('/api/beats', { method: 'POST', token, body: JSON.stringify(b) });
export const shareBeat = (token: string, id: string, share: boolean) => call<BeatInfo>(`/api/beats/${id}/share`, { method: 'POST', token, body: JSON.stringify({ share }) });

// ── sign-in and voices ──
export const authChallenge = (wallet: string) => call<{ nonce: string; message: string }>('/api/auth/challenge', { method: 'POST', body: JSON.stringify({ wallet }) });
export const authVerify = (wallet: string, signature: string) => call<{ token: string }>('/api/auth/verify', { method: 'POST', body: JSON.stringify({ wallet, signature }) });
export const myVoice = (token: string) => call<MyVoice | null>('/api/voices/me', { token });
export const designVoice = (token: string, description: string) =>
  call<{ previews: VoicePreview[]; sample: string }>('/api/voices/design', { method: 'POST', token, body: JSON.stringify({ description }) });
export const saveVoice = (token: string, generatedVoiceId: string, name: string, description: string) =>
  call<MyVoice>('/api/voices/save', { method: 'POST', token, body: JSON.stringify({ generatedVoiceId, name, description }) });
export const consentCode = (token: string) => call<{ code: string; sentence: string; after: string }>('/api/voices/consent', { method: 'POST', token });
export function cloneVoice(token: string, uri: string, name: string) {
  const form = new FormData();
  // Expo's fetch refuses React Native's { uri, name, type } parts ("Unsupported FormDataPart", seen 2026-11-28 on a
  // Seeker); expo-file-system's File is a real Blob, which it sends.
  form.append('audio', new ExpoFile(uri), 'voice.m4a');
  form.append('name', name);
  return call<MyVoice>('/api/voices/clone', { method: 'POST', token, body: form });
}
export const deleteVoice = (token: string) => call<{ deleted: boolean }>('/api/voices', { method: 'DELETE', token });
