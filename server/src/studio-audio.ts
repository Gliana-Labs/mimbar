import type { Deps } from './engine';
import type { ModeId } from './modes';

/**
 * The stage's sound: crowd effects (ElevenLabs Sound Effects) and a quiet background track per format (ElevenLabs
 * Music; rap keeps its beats, beats.ts). Each is made ONCE by the cron, one per minute, stored in our Storage bucket
 * and reused by every show, so no show waits for audio or spends credits. Until an item exists the stage just goes
 * without it.
 */
const SOUNDS_KEY = 'stage-sounds';
const BEDS_KEY = 'mode-beds';
const YEARS = 10 * 365 * 24 * 3600;

export const SOUND_PROMPTS = {
  cheer: { text: 'Small excited studio audience cheering and clapping, short happy burst', s: 3 },
  applause: { text: 'Big studio audience applause with cheering and whistles, game show finale', s: 6 },
  ooh: { text: 'Studio audience going "ooooh" together in surprise and interest', s: 2 },
  laugh: { text: 'Studio audience laughing warmly at a good joke', s: 3 },
  boo: { text: 'Playful pantomime crowd booing jokingly, light-hearted, not angry', s: 2 },
  gavel: { text: 'Wooden judge gavel banging twice on a sound block in a courtroom', s: 2 },
  drumroll: { text: 'Snare drum roll building suspense, ending with a cymbal crash', s: 4 },
  cash: { text: 'Cash register cha-ching with a coin sparkle', s: 2 },
} as const;
export type SoundId = keyof typeof SOUND_PROMPTS;

/** Quiet, loopable beds that sit under the voices. */
export const BED_PROMPTS: Partial<Record<ModeId, string>> = {
  debate: 'Calm modern talk show background music, soft pulsing synths and light percussion, 90 bpm, unobtrusive, no vocals, loopable',
  roast: 'Playful light comedy background music, plucky pizzicato strings and soft bass, cheeky mood, quiet, no vocals, loopable',
  court: 'Light playful courtroom mystery underscore, soft strings and gentle ticking percussion, no vocals, loopable',
  pitch: 'Soft upbeat startup pitch background music, light electric piano and claps, optimistic, quiet, no vocals, loopable',
  forecast: 'Chill electronic background music with a soft ticking clock motif, gentle suspense, 100 bpm, no vocals, loopable',
};

const readMap = async (deps: Deps, key: string): Promise<Record<string, string>> => {
  try {
    return JSON.parse((await deps.store.getKey(key)) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
};
export const stageSounds = (deps: Deps) => readMap(deps, SOUNDS_KEY);
export const modeBeds = (deps: Deps) => readMap(deps, BEDS_KEY);

async function elevenlabs(key: string, path: string, body: unknown, what: string): Promise<Uint8Array | null> {
  const res = await fetch(`https://api.elevenlabs.io${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    console.error('studio audio', what, res.status, (await res.text()).slice(0, 200));
    return null;
  }
  return new Uint8Array(await res.arrayBuffer());
}

/** Makes the next missing sound or bed (one per call; the cron calls it every minute). */
export async function ensureStudioAudio(deps: Deps): Promise<void> {
  const key = deps.env.ELEVENLABS_API_KEY;
  if (!key) return;
  const sounds = await stageSounds(deps);
  const beds = await modeBeds(deps);
  const sound = (Object.keys(SOUND_PROMPTS) as SoundId[]).find((id) => !sounds[id]);
  const bed = (Object.keys(BED_PROMPTS) as ModeId[]).find((id) => !beds[id]);
  if (!sound && !bed) return;
  if (!(await deps.store.claimKey('studio-audio:making', '1', 120))) return;
  try {
    if (sound) {
      const p = SOUND_PROMPTS[sound];
      const bytes = await elevenlabs(key, '/v1/sound-generation', { text: p.text, duration_seconds: p.s, prompt_influence: 0.5 }, sound);
      if (bytes) {
        sounds[sound] = await deps.store.putAudio(`stage/${sound}.mp3`, bytes, 'audio/mpeg');
        await deps.store.putKey(SOUNDS_KEY, JSON.stringify(sounds), YEARS);
        return;
      }
      // A refused sound (the key lacks sound_generation, seen 2026-11-28) must not hold back the music beds.
    }
    if (bed) {
      const bytes = await elevenlabs(key, '/v1/music', { prompt: BED_PROMPTS[bed], music_length_ms: 60_000 }, `bed ${bed}`);
      if (!bytes) return;
      beds[bed] = await deps.store.putAudio(`stage/bed-${bed}.mp3`, bytes, 'audio/mpeg');
      await deps.store.putKey(BEDS_KEY, JSON.stringify(beds), YEARS);
    }
  } finally {
    await deps.store.putKey('studio-audio:making', '', 1).catch(() => undefined);
  }
}
