import type { Deps } from './engine';

/**
 * Backing beats for rap battles: made ONCE with ElevenLabs Music (instrumental, no vocals), stored in our Storage
 * bucket and reused by every rap show, so a battle never waits for music or spends credits. Until they exist (or if
 * the ElevenLabs plan refuses music), the stage plays its own synthesized drum beat.
 */
const KEY = 'rap-beats';
const YEARS = 10 * 365 * 24 * 3600;
const PROMPTS = [
  'Instrumental old-school boom bap hip hop beat, 90 bpm, punchy kick and snare, vinyl crackle, warm bass, no vocals, loopable',
  'Instrumental playful bouncy hip hop beat, 95 bpm, funky bassline, claps and hi-hats, light synth stabs, no vocals, loopable',
  'Instrumental chill lo-fi rap battle beat, 85 bpm, mellow piano chords, dusty drums, no vocals, loopable',
];

/** Elevenlabs Music call shared by the studio beats and players' paid beats. */
async function compose(key: string, prompt: string, ms: number): Promise<Uint8Array | null> {
  const res = await fetch('https://api.elevenlabs.io/v1/music', {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({ prompt, music_length_ms: ms }),
  });
  if (!res.ok) {
    console.error('rap beat', res.status, (await res.text()).slice(0, 200));
    return null;
  }
  return new Uint8Array(await res.arrayBuffer());
}

export async function rapBeats(deps: Deps): Promise<string[]> {
  const raw = await deps.store.getKey(KEY).catch(() => null);
  try {
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

/** Makes the next missing beat (one per call; the engine calls it when a rap show starts). */
export async function ensureRapBeats(deps: Deps): Promise<void> {
  const key = deps.env.ELEVENLABS_API_KEY;
  if (!key) return;
  const have = await rapBeats(deps);
  if (have.length >= PROMPTS.length) return;
  if (!(await deps.store.claimKey(`${KEY}:making`, '1', 300))) return;
  try {
    const bytes = await compose(key, PROMPTS[have.length], 60_000);
    if (!bytes) return;
    const url = await deps.store.putAudio(`beats/rap-${have.length + 1}.mp3`, bytes, 'audio/mpeg');
    await deps.store.putKey(KEY, JSON.stringify([...have, url]), YEARS);
  } finally {
    await deps.store.putKey(`${KEY}:making`, '', 1).catch(() => undefined);
  }
}

// ── players' beats: paid on-chain (buy_beat, 0.50 USDC), made once, optionally shared with everyone ──
export interface BeatInfo {
  id: string;
  url: string;
  title: string;
  /** Wallet that paid for it; '' for the studio's own beats. */
  by: string;
  shared: boolean;
  createdAt: number;
}
const STUDIO_TITLES = ['Studio · Boom bap', 'Studio · Bouncy', 'Studio · Lo-fi'];
const LIB = 'beatlib';
const mine = (w: string) => `mybeats:${w}`;
const one = (id: string) => `beat:${id}`;
const list = async (deps: Deps, key: string): Promise<string[]> => {
  try {
    return JSON.parse((await deps.store.getKey(key)) ?? '[]') as string[];
  } catch {
    return [];
  }
};
export async function getBeat(deps: Deps, id: string): Promise<BeatInfo | null> {
  const m = /^studio-(\d)$/.exec(id);
  if (m) {
    const url = (await rapBeats(deps))[Number(m[1]) - 1];
    return url ? { id, url, title: STUDIO_TITLES[Number(m[1]) - 1] ?? 'Studio beat', by: '', shared: true, createdAt: 0 } : null;
  }
  try {
    return JSON.parse((await deps.store.getKey(one(id))) ?? 'null') as BeatInfo | null;
  } catch {
    return null;
  }
}
/** What a player can pick: the studio's beats, the shared library, and their own. */
export async function beatChoices(deps: Deps, wallet: string | null) {
  const studio = (await rapBeats(deps)).map((url, i) => ({ id: `studio-${i + 1}`, url, title: STUDIO_TITLES[i] ?? 'Studio beat', by: '', shared: true, createdAt: 0 }));
  const shared = (await Promise.all((await list(deps, LIB)).slice(0, 40).map((id) => getBeat(deps, id)))).filter((b): b is BeatInfo => !!b && b.shared);
  const own = wallet ? (await Promise.all((await list(deps, mine(wallet))).map((id) => getBeat(deps, id)))).filter((b): b is BeatInfo => !!b) : [];
  return { studio, shared, mine: own };
}
/** Makes a paid beat (the caller has checked the on-chain record), once per id; returns the existing one on a repeat. */
export async function makeBeat(deps: Deps, wallet: string, id: string, prompt: string, title: string, share: boolean): Promise<BeatInfo | null> {
  const existing = await getBeat(deps, id);
  if (existing) return existing;
  const key = deps.env.ELEVENLABS_API_KEY;
  if (!key) return null;
  if (!(await deps.store.claimKey(`${one(id)}:making`, '1', 300))) return null;
  const bytes = await compose(key, `Instrumental rap battle beat, no vocals, loopable. ${prompt}`, 45_000);
  if (!bytes) return null;
  const url = await deps.store.putAudio(`beats/${id}.mp3`, bytes, 'audio/mpeg');
  const b: BeatInfo = { id, url, title: title || 'My beat', by: wallet, shared: share, createdAt: deps.now() };
  await deps.store.putKey(one(id), JSON.stringify(b), YEARS);
  await deps.store.putKey(mine(wallet), JSON.stringify([id, ...(await list(deps, mine(wallet)))].slice(0, 30)), YEARS);
  if (share) await deps.store.putKey(LIB, JSON.stringify([id, ...(await list(deps, LIB))].slice(0, 100)), YEARS);
  return b;
}
/** The owner shares (or unshares) their beat with everyone. */
export async function shareBeat(deps: Deps, wallet: string, id: string, share: boolean): Promise<BeatInfo | null> {
  const b = await getBeat(deps, id);
  if (!b || b.by !== wallet) return null;
  b.shared = share;
  await deps.store.putKey(one(id), JSON.stringify(b), YEARS);
  const lib = (await list(deps, LIB)).filter((x) => x !== id);
  await deps.store.putKey(LIB, JSON.stringify(share ? [id, ...lib].slice(0, 100) : lib), YEARS);
  return b;
}
