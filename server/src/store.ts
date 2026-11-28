import type { Env } from './env';
import type { Show, Topic, VoiceRow } from './types';

/**
 * Where Mimbar keeps everything that is not money: shows, topics, voices, short-lived keys, and speech audio.
 *
 * Production is Supabase (Postgres through PostgREST, Storage for audio; schema in supabase/schema.sql). Without
 * SUPABASE_URL the server falls back to memory, which is only good for `wrangler dev` and tests: a Worker isolate
 * forgets it.
 */
export interface Store {
  getShow(room: string): Promise<Show | null>;
  /** Writes only if the stored version is still `show.version - 1` (or the row is new). False = someone else won. */
  putShow(show: Show): Promise<boolean>;
  /** Newest first; `before` (ms) pages back: only shows last updated earlier than it. */
  listShows(phases: string[], limit?: number, before?: number): Promise<Show[]>;
  getTopic(id: string): Promise<Topic | null>;
  putTopic(t: Topic): Promise<void>;
  listTopics(opts: { day?: string; official?: boolean; limit?: number }): Promise<Topic[]>;
  getVoice(wallet: string): Promise<VoiceRow | null>;
  putVoice(v: VoiceRow): Promise<void>;
  deleteVoice(wallet: string): Promise<void>;
  getKey(key: string): Promise<string | null>;
  /** Sets the key only if it is absent (or expired). True when this call set it. */
  claimKey(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  putKey(key: string, value: string, ttlSeconds: number): Promise<void>;
  putAudio(path: string, bytes: Uint8Array, contentType: string): Promise<string>;
}

// ── memory ───────────────────────────────────────────────────────────────────

const mem = {
  shows: new Map<string, Show>(),
  topics: new Map<string, Topic>(),
  voices: new Map<string, VoiceRow>(),
  keys: new Map<string, { value: string; exp: number }>(),
  audio: new Map<string, { bytes: Uint8Array; type: string }>(),
};

export class MemoryStore implements Store {
  constructor(private origin = '') {}
  static reset() {
    mem.shows.clear();
    mem.topics.clear();
    mem.voices.clear();
    mem.keys.clear();
    mem.audio.clear();
  }
  static audio(path: string) {
    return mem.audio.get(path) ?? null;
  }
  async getShow(room: string) {
    const s = mem.shows.get(room);
    return s ? structuredClone(s) : null;
  }
  async putShow(show: Show) {
    const cur = mem.shows.get(show.room);
    if (cur && cur.version !== show.version - 1) return false;
    if (!cur && show.version !== 1) return false;
    mem.shows.set(show.room, structuredClone(show));
    return true;
  }
  async listShows(phases: string[], limit = 50, before?: number) {
    return [...mem.shows.values()]
      .filter((s) => phases.includes(s.phase) && (!before || s.updatedAt < before))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, limit)
      .map((s) => structuredClone(s));
  }
  async getTopic(id: string) {
    return mem.topics.get(id) ?? null;
  }
  async putTopic(t: Topic) {
    mem.topics.set(t.id, t);
  }
  async listTopics({ day, official, limit = 50 }: { day?: string; official?: boolean; limit?: number }) {
    return [...mem.topics.values()]
      .filter((t) => (day ? t.day === day : true) && (official === undefined ? true : t.official === official))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  }
  async getVoice(wallet: string) {
    return mem.voices.get(wallet) ?? null;
  }
  async putVoice(v: VoiceRow) {
    mem.voices.set(v.wallet, v);
  }
  async deleteVoice(wallet: string) {
    mem.voices.delete(wallet);
  }
  async getKey(key: string) {
    const k = mem.keys.get(key);
    if (!k || k.exp < Date.now()) return null;
    return k.value;
  }
  async claimKey(key: string, value: string, ttlSeconds: number) {
    if (await this.getKey(key)) return false;
    mem.keys.set(key, { value, exp: Date.now() + ttlSeconds * 1000 });
    return true;
  }
  async putKey(key: string, value: string, ttlSeconds: number) {
    mem.keys.set(key, { value, exp: Date.now() + ttlSeconds * 1000 });
  }
  async putAudio(path: string, bytes: Uint8Array, contentType: string) {
    mem.audio.set(path, { bytes, type: contentType });
    return `${this.origin}/media/${path}`;
  }
}

// ── supabase ─────────────────────────────────────────────────────────────────

/**
 * Auth: the `apikey` header only. Supabase's new secret keys (sb_secret_…) are not JWTs and are refused as a Bearer
 * token; the gateway turns an apikey into the right role itself, and legacy service_role keys work the same way.
 *
 * Supabase through its REST API, not supabase-js: the Worker needs six queries, and the client library is most of a
 * megabyte of bundle for them. Shows are one row each with the whole show as JSON plus the columns we filter on.
 */
export class SupabaseStore implements Store {
  constructor(
    private url: string,
    private key: string,
  ) {}

  private async rest(path: string, init: RequestInit & { prefer?: string } = {}) {
    const headers: Record<string, string> = {
      apikey: this.key,
      'content-type': 'application/json',
    };
    if (init.prefer) headers.prefer = init.prefer;
    const res = await fetch(`${this.url}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
    if (!res.ok) throw new Error(`supabase ${init.method ?? 'GET'} ${path.split('?')[0]}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  }

  async getShow(room: string) {
    const rows = (await (await this.rest(`shows?room=eq.${encodeURIComponent(room)}&select=data`)).json()) as { data: Show }[];
    return rows[0]?.data ?? null;
  }

  async putShow(show: Show) {
    const row = { room: show.room, phase: show.phase, version: show.version, topic_id: show.topicId, data: show, updated_at: new Date(show.updatedAt).toISOString() };
    if (show.version === 1) {
      // A new row: insert, and lose (false) if another writer created it first.
      const res = await fetch(`${this.url}/rest/v1/shows`, {
        method: 'POST',
        headers: { apikey: this.key, 'content-type': 'application/json', prefer: 'return=minimal' },
        body: JSON.stringify(row),
      });
      if (res.status === 409) return false;
      if (!res.ok) throw new Error(`supabase insert show: ${res.status} ${(await res.text()).slice(0, 200)}`);
      return true;
    }
    // Compare-and-set on the version column: the update matches nothing if someone else wrote first.
    const res = await this.rest(`shows?room=eq.${encodeURIComponent(show.room)}&version=eq.${show.version - 1}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: JSON.stringify(row),
    });
    const out = (await res.json()) as unknown[];
    return out.length === 1;
  }

  async listShows(phases: string[], limit = 50, before?: number) {
    const older = before ? `&updated_at=lt.${encodeURIComponent(new Date(before).toISOString())}` : '';
    const rows = (await (
      await this.rest(`shows?phase=in.(${phases.join(',')})&select=data&order=updated_at.desc&limit=${limit}${older}`)
    ).json()) as { data: Show }[];
    return rows.map((r) => r.data);
  }

  async getTopic(id: string) {
    const rows = (await (await this.rest(`topics?id=eq.${encodeURIComponent(id)}`)).json()) as DbTopic[];
    return rows[0] ? fromDbTopic(rows[0]) : null;
  }
  async putTopic(t: Topic) {
    await this.rest('topics', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: JSON.stringify(toDbTopic(t)) });
  }
  async listTopics({ day, official, limit = 50 }: { day?: string; official?: boolean; limit?: number }) {
    const q = [day ? `day=eq.${day}` : '', official === undefined ? '' : `official=eq.${official}`, `order=created_at.desc`, `limit=${limit}`]
      .filter(Boolean)
      .join('&');
    return ((await (await this.rest(`topics?${q}`)).json()) as DbTopic[]).map(fromDbTopic);
  }

  async getVoice(wallet: string) {
    const rows = (await (await this.rest(`voices?wallet=eq.${encodeURIComponent(wallet)}`)).json()) as DbVoice[];
    return rows[0] ? fromDbVoice(rows[0]) : null;
  }
  async putVoice(v: VoiceRow) {
    await this.rest('voices', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify({ wallet: v.wallet, voice_id: v.voiceId, kind: v.kind, name: v.name, description: v.description, created_at: new Date(v.createdAt).toISOString() }),
    });
  }
  async deleteVoice(wallet: string) {
    await this.rest(`voices?wallet=eq.${encodeURIComponent(wallet)}`, { method: 'DELETE' });
  }

  async getKey(key: string) {
    const rows = (await (await this.rest(`kv?key=eq.${encodeURIComponent(key)}&expires_at=gt.${new Date().toISOString()}`)).json()) as { value: string }[];
    return rows[0]?.value ?? null;
  }
  async claimKey(key: string, value: string, ttlSeconds: number) {
    // Expired rows are removed first, so "absent" includes "expired"; the insert then wins at most once.
    await this.rest(`kv?key=eq.${encodeURIComponent(key)}&expires_at=lte.${new Date().toISOString()}`, { method: 'DELETE' });
    const res = await fetch(`${this.url}/rest/v1/kv`, {
      method: 'POST',
      headers: { apikey: this.key, 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ key, value, expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString() }),
    });
    if (res.status === 409) return false;
    if (!res.ok) throw new Error(`supabase claim key: ${res.status}`);
    return true;
  }
  async putKey(key: string, value: string, ttlSeconds: number) {
    await this.rest('kv', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify({ key, value, expires_at: new Date(Date.now() + ttlSeconds * 1000).toISOString() }),
    });
  }

  async putAudio(path: string, bytes: Uint8Array, contentType: string) {
    const res = await fetch(`${this.url}/storage/v1/object/speeches/${path}`, {
      method: 'POST',
      headers: { apikey: this.key, 'content-type': contentType, 'x-upsert': 'true' },
      body: bytes,
    });
    if (!res.ok) throw new Error(`supabase storage: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return `${this.url}/storage/v1/object/public/speeches/${path}`;
  }
}

type DbTopic = { id: string; text: string; official: boolean; day: string; hash: string; created_at: string };
const toDbTopic = (t: Topic): DbTopic => ({ id: t.id, text: t.text, official: t.official, day: t.day, hash: t.hash, created_at: new Date(t.createdAt).toISOString() });
const fromDbTopic = (r: DbTopic): Topic => ({ id: r.id, text: r.text, official: r.official, day: r.day, hash: r.hash, createdAt: Date.parse(r.created_at) });
type DbVoice = { wallet: string; voice_id: string; kind: 'clone' | 'designed'; name: string; description: string; created_at: string };
const fromDbVoice = (r: DbVoice): VoiceRow => ({ wallet: r.wallet, voiceId: r.voice_id, kind: r.kind, name: r.name, description: r.description, createdAt: Date.parse(r.created_at) });

export function storeFor(env: Env, origin: string): Store {
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_KEY) return new SupabaseStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_KEY);
  return new MemoryStore(origin);
}
