import type { Env } from './env';
import type { Side } from './types';

/**
 * Voices: ElevenLabs directly (the ElevenLabs track: Create Voices + Text to Speech + Speech to Text), with the
 * GlianaAI gateway's ElevenLabs text-to-speech as the fallback for house debaters when no ElevenLabs key is set.
 *
 * A player's voice id (designed or cloned) belongs to OUR ElevenLabs account, so it only works through the direct
 * API. The gateway reaches ElevenLabs through Cloudflare's account, where only premade voices exist.
 */
const EL = 'https://api.elevenlabs.io';
/** Premade ElevenLabs voices for house debaters and players with no voice of their own. */
export const HOUSE_VOICE: Record<Side, string> = { pro: 'pNInz6obpgDQGcFmaJgB', contra: '21m00Tcm4TlvDq8ikWAM' };
const TTS_MODEL = 'eleven_flash_v2_5';
/** 64 kbps MP3: 8 KB per second, so the duration follows from the size. */
const FORMAT = 'mp3_44100_64';
const BYTES_PER_SECOND = 8000;

export interface SpokenAudio {
  bytes?: Uint8Array;
  url?: string;
  contentType: string;
  durationMs: number;
}

export interface VoicePreview {
  generatedVoiceId: string;
  audioBase64: string;
  mediaType: string;
}

export interface Voices {
  readonly direct: boolean;
  /** voiceId: the player's own (paid) ElevenLabs voice. houseVoice: a premade id from look.ts for everyone else. */
  speak(text: string, voiceId: string | null, side: Side, houseVoice?: string): Promise<SpokenAudio>;
  design(description: string, sampleText: string): Promise<VoicePreview[]>;
  saveDesigned(generatedVoiceId: string, name: string, description: string): Promise<string>;
  clone(name: string, audio: Blob, filename: string): Promise<string>;
  transcribe(audio: Blob, filename: string): Promise<string>;
  remove(voiceId: string): Promise<void>;
}

/** Spoken English runs at about 2.6 words a second; used when the audio size is unknown. */
export const estimateMs = (text: string) => Math.round((text.trim().split(/\s+/).length / 2.6) * 1000) + 400;

export function voicesFor(env: Env): Voices {
  const key = env.ELEVENLABS_API_KEY;
  const el = async (path: string, init: RequestInit) => {
    if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
    const res = await fetch(`${EL}${path}`, { ...init, headers: { 'xi-api-key': key, ...(init.headers as Record<string, string>) } });
    if (!res.ok) throw new Error(`elevenlabs ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };

  return {
    direct: Boolean(key),

    async speak(text, voiceId, side, houseVoice) {
      const premade = houseVoice ?? HOUSE_VOICE[side];
      // ElevenLabs directly only for a player's own voice (designed or cloned): its credits are the scarce ones.
      // House debaters speak through the gateway's ElevenLabs model, paid by GLIANA_KEY (2026-11-28).
      if (key && voiceId) {
        const res = await el(`/v1/text-to-speech/${voiceId ?? HOUSE_VOICE[side]}?output_format=${FORMAT}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: TTS_MODEL }),
        });
        const bytes = new Uint8Array(await res.arrayBuffer());
        return { bytes, contentType: 'audio/mpeg', durationMs: Math.round((bytes.length / BYTES_PER_SECOND) * 1000) };
      }
      // House voices, or no ElevenLabs key: the gateway's ElevenLabs model with a premade voice.
      if (!env.GLIANA_KEY) {
        if (!key) throw new Error('no voice provider: set ELEVENLABS_API_KEY or GLIANA_KEY');
        const res = await el(`/v1/text-to-speech/${premade}?output_format=${FORMAT}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: TTS_MODEL }),
        });
        const bytes = new Uint8Array(await res.arrayBuffer());
        return { bytes, contentType: 'audio/mpeg', durationMs: Math.round((bytes.length / BYTES_PER_SECOND) * 1000) };
      }
      const res = await fetch(`${env.GATEWAY_URL}/v1/infer`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.GLIANA_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'eleven-flash-v2-5', text, voice_id: premade, output_format: 'mp3_44100_64' }),
      });
      const body = (await res.json().catch(() => ({}))) as { output?: unknown; error?: unknown };
      if (!res.ok) throw new Error(`gateway tts ${res.status}: ${JSON.stringify(body.error ?? body).slice(0, 200)}`);
      const url = findUrl(body.output);
      if (!url) throw new Error('gateway tts returned no audio url');
      return { url, contentType: 'audio/mpeg', durationMs: estimateMs(text) };
    },

    async design(description, sampleText) {
      const res = await el(`/v1/text-to-voice/design?output_format=mp3_22050_32`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ voice_description: description, text: sampleText, model_id: 'eleven_multilingual_ttv_v2' }),
      });
      const body = (await res.json()) as { previews?: { generated_voice_id: string; audio_base_64: string; media_type?: string }[] };
      return (body.previews ?? []).slice(0, 3).map((p) => ({ generatedVoiceId: p.generated_voice_id, audioBase64: p.audio_base_64, mediaType: p.media_type ?? 'audio/mpeg' }));
    },

    async saveDesigned(generatedVoiceId, name, description) {
      const res = await el('/v1/text-to-voice', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ voice_name: name, voice_description: description, generated_voice_id: generatedVoiceId }),
      });
      const body = (await res.json()) as { voice_id?: string };
      if (!body.voice_id) throw new Error('elevenlabs returned no voice_id');
      return body.voice_id;
    },

    async clone(name, audio, filename) {
      const form = new FormData();
      form.append('name', name);
      form.append('description', 'Mimbar player voice, cloned with the speaker\'s recorded consent');
      form.append('remove_background_noise', 'true');
      form.append('files', audio, filename);
      const res = await el('/v1/voices/add', { method: 'POST', body: form });
      const body = (await res.json()) as { voice_id?: string };
      if (!body.voice_id) throw new Error('elevenlabs returned no voice_id');
      return body.voice_id;
    },

    async transcribe(audio, filename) {
      const form = new FormData();
      form.append('model_id', 'scribe_v2');
      form.append('file', audio, filename);
      const res = await el('/v1/speech-to-text', { method: 'POST', body: form });
      const body = (await res.json()) as { text?: string };
      return body.text ?? '';
    },

    async remove(voiceId) {
      await el(`/v1/voices/${voiceId}`, { method: 'DELETE' });
    },
  };
}

/** The gateway's `output` is a URL or an object holding one. */
function findUrl(v: unknown): string | null {
  if (typeof v === 'string') return /^https?:\/\//.test(v) ? v : null;
  if (Array.isArray(v)) {
    for (const x of v) {
      const u = findUrl(x);
      if (u) return u;
    }
    return null;
  }
  if (v && typeof v === 'object') {
    for (const x of Object.values(v)) {
      const u = findUrl(x);
      if (u) return u;
    }
  }
  return null;
}
