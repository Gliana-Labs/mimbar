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
    const res = await fetch('https://api.elevenlabs.io/v1/music', {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ prompt: PROMPTS[have.length], music_length_ms: 60_000 }),
    });
    if (!res.ok) {
      console.error('rap beat', res.status, (await res.text()).slice(0, 200));
      return;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const url = await deps.store.putAudio(`beats/rap-${have.length + 1}.mp3`, bytes, 'audio/mpeg');
    await deps.store.putKey(KEY, JSON.stringify([...have, url]), YEARS);
  } finally {
    await deps.store.putKey(`${KEY}:making`, '', 1).catch(() => undefined);
  }
}
