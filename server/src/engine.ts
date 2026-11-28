import type { Address } from '@solana/kit';
import { showWaitMs, WAIT_CHOICES_S, type Env } from './env';
import { checkPrompt, cleanSpeech, dailyTopicsPrompt, FALLBACK_TOPICS, modeTopicsPrompt, similarMotion, houseReasonsPrompt, judgePrompt, parseJson, questionsPrompt, speechPrompt, type Llm } from './llm';
import type { Store } from './store';
import { ROUND_OF, type Debater, type HostInfo, type Phase, type Show, type Side, type Speech, type Topic } from './types';
import type { Voices } from './voice';
import { getLook, houseVoiceId, THEMES, type Look, type Theme } from './look';
import { MODE_IDS, MODES, modeOf, type ModeId } from './modes';
import { ASSETS, FORECAST_MS, fmtUsd, forecastOutcome, freshMicro, parseForecast, type Asset } from './forecast';
import { ensureRapBeats, getBeat } from './beats';
import { assignSponsor } from './promos';
import type { Room } from './generated';
import { hex, sameBytes, sha256, STATUS } from './chain';

/**
 * The show engine: one state machine per room, driven by three things that all call the same functions —
 * the app (sync after a transaction), the host (Byte over HTTP, or our AI host on the cron tick), and the tick.
 *
 * Every write is compare-and-set on the show's version (`mutate`), so Byte's action and a cron tick landing at the
 * same moment cannot both apply: one wins, the other re-reads and finds the step already taken.
 */
export interface ChainOps {
  readRoom(room: string): Promise<Room | null>;
  startShow(room: string): Promise<string>;
  settle(room: string, pro: Address, contra: Address, rounds: number[], recordHash: Uint8Array): Promise<string>;
  createHouseRoom(topic: string, proReason: string, contraReason: string): Promise<{ room: string; roomId: bigint }>;
  /** The house takes the open seat of a free room (houseOpponent). */
  houseJoin(room: string, side: 'pro' | 'contra', reason: string): Promise<string>;
  /** sha256 of the voice id the wallet registered (and paid for) on-chain, or null. */
  voiceHash(wallet: string): Promise<Uint8Array | null>;
  /** True when the wallet owns this shop item (its on-chain Item record exists). */
  owns(wallet: string, itemId: number): Promise<boolean>;
}

export interface Deps {
  env: Env;
  store: Store;
  llm: Llm;
  voices: Voices;
  chain: ChainOps;
  now: () => number;
  /** Work that may outlive the response (ctx.waitUntil in the Worker). */
  defer: (p: Promise<unknown>) => void;
}

/** A Byte run that has not called us for this long is gone: the AI host takes over so the show never stalls. */
export const BYTE_IDLE_MS = 120_000;
/** Speech generation that has not finished in this long is retried. */
const PENDING_STALE_MS = 90_000;
const GAP_MS = 2500;
export const ACTIVE_PHASES: Phase[] = ['waiting', 'betting', 'opening', 'question', 'answers', 'closing', 'verdict'];

export class EngineError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const randomId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

// ── persistence ──────────────────────────────────────────────────────────────

/**
 * Load, change, compare-and-set; on a lost race, re-read and run `fn` again against the fresh show. `fn` returns
 * null when there is nothing to do (the step was already taken by someone else).
 */
/**
 * A player's own voice, only when its registration (and fee) is on-chain for that exact voice id. A voice made at
 * ElevenLabs but never paid for is not used: the debater speaks with a house voice instead.
 */
async function paidVoice(deps: Deps, wallet: string) {
  const v = await deps.store.getVoice(wallet).catch(() => null);
  if (!v) return null;
  const onChain = await deps.chain.voiceHash(wallet).catch(() => null);
  return onChain && sameBytes(onChain, await sha256(v.voiceId)) ? v : null;
}

/** The stage a room is shown on: any of THEMES, free; anything else is candy. */
async function themeFor(_deps: Deps, _creator: string, wanted: string | undefined): Promise<Theme> {
  return THEMES.includes(wanted as Theme) ? (wanted as Theme) : 'candy';
}

export async function mutate(deps: Deps, room: string, fn: (s: Show) => Show | null | Promise<Show | null>): Promise<Show | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = await deps.store.getShow(room);
    if (!cur) return null;
    const next = await fn(structuredClone(cur));
    if (!next) return cur;
    next.version = cur.version + 1;
    next.updatedAt = deps.now();
    if (await deps.store.putShow(next)) return next;
  }
  throw new EngineError('busy', 'The show changed under us four times in a row. Try again.', 503);
}

// ── chain → show ─────────────────────────────────────────────────────────────

function phaseFromChain(show: Show, room: Room): Phase {
  switch (room.status) {
    case STATUS.OPEN:
      return 'waiting';
    case STATUS.READY:
      return 'betting';
    case STATUS.LIVE:
      return ['waiting', 'betting'].includes(show.phase) ? 'opening' : show.phase;
    case STATUS.SETTLED:
      return 'over';
    case STATUS.CANCELLED:
      return 'cancelled';
    default:
      return show.phase;
  }
}

function applyChain(show: Show, room: Room): Show {
  show.chainStatus = room.status;
  show.readyAt = room.readyAt > 0n ? Number(room.readyAt) * 1000 : null;
  show.pools = { pro: room.poolPro.toString(), contra: room.poolContra.toString(), bettors: room.bettors };
  show.crowd = { pro: room.votesPro, contra: room.votesContra };
  show.stake = room.stake.toString();
  show.mint = room.mint;
  if (room.status === STATUS.SETTLED) show.winner = room.winner as Show['winner'];
  // The chain moves the show forward (filled, cancelled, settled) but never back: a LIVE room keeps our phase.
  const next = phaseFromChain(show, room);
  if (room.status !== STATUS.LIVE || ['waiting', 'betting'].includes(show.phase)) show.phase = next;
  return show;
}

export interface SyncInput {
  room: string;
  topic?: string;
  topicId?: string;
  side?: Side;
  reason?: string;
  name?: string;
  voiceKind?: Debater['voiceKind'];
  /** The stage background, chosen by the creator on the first sync (look.ts THEMES). */
  theme?: string;
  /** The show format, chosen by the creator on the first sync (modes.ts). */
  mode?: string;
  /** Rap battles: the beat id the creator picked (beats.ts: studio, shared, or their own). */
  beat?: string;
  /** Seconds to keep bets open after an opponent joins: one of WAIT_CHOICES_S (set by the creator's first sync). */
  wait?: number;
}

/**
 * Called by the app after create/join/bet/vote. Reads the room from the chain and accepts the topic and reason
 * texts only if their sha256 matches what the chain holds, so the texts need no sign-in: whoever knows the exact
 * words that are on-chain may publish them.
 */
export async function syncRoom(deps: Deps, input: SyncInput): Promise<Show> {
  const room = await deps.chain.readRoom(input.room);
  if (!room) throw new EngineError('no_room', 'No Mimbar room at that address (yet). Wait for the transaction to confirm.', 404);
  let show = await deps.store.getShow(input.room);

  if (!show) {
    if (!input.topic) throw new EngineError('topic_required', 'The first sync of a room must include its topic text.', 400);
    if (!sameBytes(await sha256(input.topic), room.topicHash)) throw new EngineError('topic_mismatch', 'The topic text does not match the room on-chain.', 400);
    const now = deps.now();
    const theme = await themeFor(deps, room.creator, input.theme);
    const md0 = modeOf(input.mode);
    // A forecast prompt must be one we made (its id carries the line, and the text must match it exactly).
    const fc = md0.outcome ? parseForecast(input.topicId, input.topic) : null;
    if (md0.outcome && !fc) throw new EngineError('bad_forecast', 'A forecast room needs a forecast prompt from the studio.', 400);
    // Rap: the creator's beat, if it is one they may use (the studio's, a shared one, or their own).
    const bt = md0.id === 'rap' && input.beat ? await getBeat(deps, input.beat).catch(() => null) : null;
    const beat = bt && (bt.shared || bt.by === room.creator) ? { id: bt.id, url: bt.url, title: bt.title } : undefined;
    show = {
      theme,
      mode: md0.id,
      ...(fc ? { forecast: { asset: fc.asset, ...(fc.micro ? { micro: fc.micro } : {}) } } : {}),
      ...(beat ? { beat } : {}),
      ...(input.wait && (WAIT_CHOICES_S as readonly number[]).includes(Number(input.wait)) ? { waitS: Number(input.wait) } : {}),
      room: input.room,
      roomId: room.roomId.toString(),
      creator: room.creator,
      topicId: input.topicId ?? null,
      topic: input.topic,
      pro: null,
      contra: null,
      stake: room.stake.toString(),
      mint: room.mint,
      chainStatus: room.status,
      readyAt: null,
      phase: 'waiting',
      speeches: [],
      pending: null,
      listenUntil: 0,
      questions: [],
      question: null,
      scores: [0, 0, 0],
      reasons: ['', '', ''],
      host: null,
      moves: 0,
      pools: { pro: '0', contra: '0', bettors: 0 },
      crowd: { pro: 0, contra: 0 },
      winner: 0,
      txs: {},
      house: false,
      error: null,
      createdAt: now,
      updatedAt: now,
      version: 0,
    };
    applyChain(show, room);
    show.version = 1;
    if (!(await deps.store.putShow(show))) show = (await deps.store.getShow(input.room))!;
  }

  // A reason the content check rejects stays on-chain (its hash is there), but the agent argues without it.
  let reasonOk = true;
  let voiceKind: Debater['voiceKind'] = 'house';
  let look: Look | null = null;
  if (input.side && input.reason) {
    // The voice label comes from OUR voice records for that wallet, not from the request.
    const w = input.side === 'pro' ? room.pro : room.contra;
    look = await getLook(deps.store, w);
    // Their own voice speaks unless they picked a house voice in their character (look.useHouse).
    voiceKind = look?.useHouse ? 'house' : ((await paidVoice(deps, w))?.kind ?? 'house');
    const want = input.side === 'pro' ? room.proReason : room.contraReason;
    const wallet = input.side === 'pro' ? room.pro : room.contra;
    if (!sameBytes(await sha256(input.reason), want)) throw new EngineError('reason_mismatch', 'The reason does not match the one on-chain for that side.', 400);
    reasonOk = await checkText(deps, 'reason', input.reason).then((r) => r.ok).catch(() => true);
    void wallet;
  }

  const updated = await mutate(deps, input.room, (s) => {
    applyChain(s, room);
    if (input.side && input.reason) {
      const wallet = input.side === 'pro' ? room.pro : room.contra;
      const d: Debater = {
        wallet,
        name: cleanName(input.name) || look?.name || short(wallet),
        reason: input.reason,
        reasonHidden: !reasonOk || undefined,
        voiceKind,
        look: look ? { color: look.color, hat: look.hat, voice: look.voice, skin: look.skin, eyes: look.eyes, effect: look.effect, useHouse: Boolean(look.useHouse) } : undefined,
      };
      s[input.side] = d;
    }
    return s;
  });
  return updated ?? show;
}

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const cleanName = (n?: string) => (n ?? '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 24);

/** Re-read the chain for an active show (pools, votes, filled, cancelled). */
export async function refreshFromChain(deps: Deps, roomAddr: string): Promise<Show | null> {
  const room = await deps.chain.readRoom(roomAddr);
  if (!room) return null;
  return mutate(deps, roomAddr, (s) => {
    const before = JSON.stringify([s.phase, s.pools, s.crowd, s.chainStatus, s.readyAt, s.winner]);
    applyChain(s, room);
    return JSON.stringify([s.phase, s.pools, s.crowd, s.chainStatus, s.readyAt, s.winner]) === before ? null : s;
  });
}

// ── content checks ───────────────────────────────────────────────────────────

export async function checkText(deps: Deps, kind: 'topic' | 'reason' | 'ad', text: string): Promise<{ ok: boolean; reason: string; cleaned: string }> {
  const p = checkPrompt(kind, text.slice(0, 400));
  const out = parseJson<{ ok?: boolean; reason?: string; cleaned?: string }>(await deps.llm.chat(p.system, p.user, { maxTokens: 150, temperature: 0 }));
  return { ok: out.ok === true, reason: String(out.reason ?? ''), cleaned: String(out.cleaned ?? text).slice(0, 160) };
}

// ── topics ───────────────────────────────────────────────────────────────────

/** Today's three official topics, picked once per UTC day (the fallback list if the model fails). */
/**
 * Today's headlines, as inspiration for the daily motions: Wikipedia's "In the news" (official feed API, CC BY-SA)
 * and the Hacker News front page (official API). Titles only, at most 12; any failure just means fewer headlines.
 */
async function todaysHeadlines(now: number): Promise<string[]> {
  const d = new Date(now);
  const ymd = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
  const get = (url: string) => fetch(url, { headers: { 'user-agent': 'MimbarDebateShow/1.0 (https://mimbar.glianalabs.com)' }, signal: AbortSignal.timeout(5000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const strip = (h: string) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const [wiki, hnIds] = await Promise.all([get(`https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd}`), get('https://hacker-news.firebaseio.com/v0/topstories.json')]);
  const fromWiki = ((wiki as { news?: { story?: string }[] } | null)?.news ?? []).map((n) => strip(n.story ?? '')).filter(Boolean).slice(0, 5);
  const ids = Array.isArray(hnIds) ? (hnIds as number[]).slice(0, 8) : [];
  const fromHn = (await Promise.all(ids.map((id) => get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)))).map((it) => String((it as { title?: string } | null)?.title ?? '')).filter(Boolean);
  return [...fromWiki, ...fromHn].map((h) => h.slice(0, 200)).slice(0, 12);
}

export async function ensureDailyTopics(deps: Deps): Promise<Topic[]> {
  const today = day(deps.now());
  const have = (await deps.store.listTopics({ day: today, official: true })).filter((t) => topicMode(t.id) === 'debate');
  if (have.length >= 3) return have;
  if (!(await deps.store.claimKey(`topics:${today}`, '1', 600))) return have;
  // The past week's motions (3 a day): the model is told to avoid them and a near-copy is dropped below.
  const recent = (await deps.store.listTopics({ official: true, limit: 120 })).filter((t) => topicMode(t.id) === 'debate').slice(0, 21).map((t) => t.text);
  const fresh = (t: string, taken: string[]) => !recent.concat(taken).some((r) => similarMotion(r, t));
  const headlines = await todaysHeadlines(deps.now()).catch(() => []);
  let picks: string[] = [];
  try {
    const p = dailyTopicsPrompt(today, recent, headlines);
    picks = parseJson<string[]>(await deps.llm.chat(p.system, p.user, { maxTokens: 200 })).filter((t) => typeof t === 'string').slice(0, 3);
    // The picks go through the same check as anyone's topic.
    const checked = await Promise.all(picks.map((t) => checkText(deps, 'topic', t).catch(() => ({ ok: false, cleaned: t, reason: '' }))));
    picks = checked.filter((c) => c.ok).map((c) => c.cleaned).filter((t, i, all) => fresh(t, all.slice(0, i)));
  } catch {
    picks = [];
  }
  const dayNo = Math.floor(deps.now() / 86_400_000);
  // Fallbacks fill the gaps, skipping any used (or close to one used) in the past week.
  for (let i = 0; picks.length < 3 && i < FALLBACK_TOPICS.length * 2; i++) {
    const t = FALLBACK_TOPICS[(dayNo * 3 + i) % FALLBACK_TOPICS.length];
    if (fresh(t, picks) || i >= FALLBACK_TOPICS.length) picks.push(t);
  }
  const out: Topic[] = [];
  for (const [i, text] of picks.entries()) {
    const t: Topic = { id: `t_${today}_${i}`, text, official: true, day: today, hash: hex(await sha256(text)), createdAt: deps.now() + i };
    await deps.store.putTopic(t);
    out.push(t);
  }
  return out;
}

export async function addCommunityTopic(deps: Deps, text: string): Promise<{ ok: true; topic: Topic } | { ok: false; reason: string }> {
  const raw = text.trim().replace(/\s+/g, ' ');
  if (raw.length < 8 || raw.length > 140) return { ok: false, reason: 'A topic is 8 to 140 characters.' };
  const check = await checkText(deps, 'topic', raw);
  if (!check.ok) return { ok: false, reason: check.reason || 'Not allowed on the show.' };
  const cleaned = check.cleaned || raw;
  const hash = hex(await sha256(cleaned));
  const topic: Topic = { id: `c_${hash.slice(0, 16)}`, text: cleaned, official: false, day: day(deps.now()), hash, createdAt: deps.now() };
  await deps.store.putTopic(topic);
  return { ok: true, topic };
}

// ── the show ─────────────────────────────────────────────────────────────────

const hostActive = (s: Show, now: number) => s.host?.kind === 'byte' && now - (s.host.lastSeen ?? 0) < BYTE_IDLE_MS;

/** What the host may do right now, and why not when it may not. */
export function hostOptions(s: Show, now: number): { can: ('ask_question' | 'score_round' | 'wait')[]; waitingFor: string | null } {
  if (s.phase === 'question' && s.questions.length === 4 && !s.question) return { can: ['ask_question', 'wait'], waitingFor: null };
  if (['opening', 'answers', 'closing'].includes(s.phase)) {
    const r = ROUND_OF[s.phase as 'opening'];
    if (s.pending) return { can: ['wait'], waitingFor: 'the debaters are writing and recording their speeches' };
    if (s.speeches.filter((x) => x.round === r).length < 2) return { can: ['wait'], waitingFor: 'the speeches' };
    if (now < s.listenUntil) return { can: ['wait'], waitingFor: `the speeches to finish playing (${Math.ceil((s.listenUntil - now) / 1000)} s)` };
    if (s.scores[r - 1] === 0) return modeOf(s.mode).outcome ? { can: ['wait'], waitingFor: 'the next round (the real price decides this show, not the host)' } : { can: ['score_round', 'wait'], waitingFor: null };
  }
  if (s.phase === 'betting') {
    const left = s.readyAt ? s.readyAt + 0 : 0;
    return { can: ['wait'], waitingFor: left ? 'bets to close and the show to start' : 'the room to fill' };
  }
  if (s.phase === 'question') return { can: ['wait'], waitingFor: 'the host questions' };
  if (s.phase === 'verdict') return { can: ['wait'], waitingFor: s.forecast && !s.txs.settle ? 'the real Pyth price at the end of the 15-minute timer' : 'the result to settle on Solana' };
  return { can: ['wait'], waitingFor: s.phase === 'waiting' ? 'an opponent to join' : null };
}

/** The host gives a round to a side. Valid only when that round's speeches have played. */
export async function scoreRound(deps: Deps, room: string, side: Side, because: string, by: HostInfo): Promise<Show> {
  let next: Phase | null = null;
  const s1 = await mutate(deps, room, (s) => {
    if (!hostOptions(s, deps.now()).can.includes('score_round')) throw new EngineError('not_now', `Cannot score now: ${hostOptions(s, deps.now()).waitingFor ?? s.phase}.`);
    const r = ROUND_OF[s.phase as 'opening'];
    s.scores[r - 1] = side === 'pro' ? 1 : 2;
    s.reasons[r - 1] = because.length > 180 ? `${because.slice(0, 180).replace(/\s+\S*$/, '')}…` : because;
    s.moves++;
    touchHost(s, by, deps.now());
    if (r === 1) s.phase = 'question';
    else if (r === 2) {
      s.phase = 'closing';
      s.pending = { since: deps.now(), what: 'closing' };
    } else s.phase = 'verdict';
    next = s.phase;
    return s;
  });
  if (next === 'question') deps.defer(makeQuestions(deps, room));
  if (next === 'closing') deps.defer(generate(deps, room, 'closing'));
  if (next === 'verdict') deps.defer(finish(deps, room));
  return s1!;
}

/** The host picks one of the four questions for round 2. */
export async function askQuestion(deps: Deps, room: string, choice: number, by: HostInfo): Promise<Show> {
  const s1 = await mutate(deps, room, (s) => {
    if (!hostOptions(s, deps.now()).can.includes('ask_question')) throw new EngineError('not_now', `Cannot ask now: ${hostOptions(s, deps.now()).waitingFor ?? s.phase}.`);
    if (!(choice >= 0 && choice < s.questions.length)) throw new EngineError('bad_choice', 'Choice is A, B, C or D.', 400);
    s.question = s.questions[choice];
    s.phase = 'answers';
    s.pending = { since: deps.now(), what: 'answers' };
    s.moves++;
    touchHost(s, by, deps.now());
    return s;
  });
  deps.defer(generate(deps, room, 'answers'));
  return s1!;
}

function touchHost(s: Show, by: HostInfo, now: number) {
  if (by.kind === 'byte') s.host = { ...by, lastSeen: now };
  else if (!hostActive(s, now)) s.host = by;
}

async function makeQuestions(deps: Deps, room: string) {
  const s = await deps.store.getShow(room);
  if (!s || s.phase !== 'question' || s.questions.length) return;
  const pro = s.speeches.find((x) => x.round === 1 && x.side === 'pro')?.text ?? '';
  const contra = s.speeches.find((x) => x.round === 1 && x.side === 'contra')?.text ?? '';
  let qs: string[] = [];
  try {
    const p = questionsPrompt({ topic: s.topic, pro, contra, mode: s.mode });
    qs = parseJson<string[]>(await deps.llm.chat(p.system, p.user, { maxTokens: 250 })).filter((q) => typeof q === 'string').map((q) => q.slice(0, 160));
  } catch {
    qs = [];
  }
  while (qs.length < 4)
    qs.push(
      ['What is the strongest evidence for your side?', 'What would change your mind?', 'Who loses most if you are wrong?', 'What is the best point your opponent made, and why is it still wrong?'][qs.length],
    );
  await mutate(deps, room, (x) => (x.phase === 'question' && !x.questions.length ? ((x.questions = qs.slice(0, 4)), x) : null));
}

/**
 * Writes and records both speeches for a round, then publishes them together. Each side rebuts the other's previous
 * speech. Runs deferred; if it dies, the tick sees a stale `pending` and runs it again.
 */
export async function generate(deps: Deps, room: string, what: 'opening' | 'answers' | 'closing'): Promise<void> {
  // Rap battles: make sure the stage has its ready-made beats (made once, then reused).
  if (what === 'opening') deps.defer(deps.store.getShow(room).then((x) => (x && x.mode === 'rap' ? ensureRapBeats(deps) : undefined)));
  // The room's sponsor, once, as it goes on air: one show from a paid listing's quota, else a house sponsor.
  if (what === 'opening') deps.defer(giveSponsor(deps, room));
  const s = await deps.store.getShow(room);
  if (!s || s.phase !== what) return;
  const round = ROUND_OF[what];
  if (s.speeches.filter((x) => x.round === round).length >= 2) return;
  const prev = (side: Side) => [...s.speeches].reverse().find((x) => x.side !== side && x.round === round - 1)?.text ?? null;
  try {
    const sides: Side[] = ['pro', 'contra'];
    const texts = await Promise.all(
      sides.map(async (side) => {
        const d = s[side];
        const p = speechPrompt({ topic: s.topic, side, reason: d && !d.reasonHidden ? d.reason : null, round, opponentLast: prev(side), question: s.question, mode: s.mode });
        return cleanSpeech(await deps.llm.chat(p.system, p.user, { maxTokens: 450 }));
      }),
    );
    const voices = await Promise.all(sides.map(async (side) => (s[side]?.wallet && !s[side]?.look?.useHouse ? await paidVoice(deps, s[side]!.wallet) : null)));
    const speeches: Speech[] = await Promise.all(
      sides.map(async (side, i) => {
        const audio = await deps.voices.speak(texts[i], voices[i]?.voiceId ?? null, side, houseVoiceId(s[side]?.look?.voice)).catch(() => null);
        let audioUrl: string | null = audio?.url ?? null;
        if (audio?.bytes) audioUrl = await deps.store.putAudio(`${room}/${round}-${side}-${randomId()}.mp3`, audio.bytes, audio.contentType).catch(() => null);
        const durationMs = audio?.durationMs ?? Math.round((texts[i].split(/\s+/).length / 2.6) * 1000);
        return { id: randomId(), round, side, text: texts[i], audioUrl, durationMs, at: deps.now() };
      }),
    );
    await mutate(deps, room, (x) => {
      if (x.phase !== what || x.speeches.some((sp) => sp.round === round)) return null;
      x.speeches.push(...speeches);
      x.pending = null;
      x.error = null;
      x.listenUntil = deps.now() + speeches.reduce((a, sp) => a + sp.durationMs + GAP_MS, 0);
      return x;
    });
  } catch (err) {
    await mutate(deps, room, (x) => ((x.error = `speech generation failed: ${String(err).slice(0, 160)}`), x));
  }
}

/** Builds the record whose hash goes on-chain with the result. */
export function showRecord(s: Show) {
  return JSON.stringify({
    room: s.room,
    topic: s.topic,
    pro: s.pro && { wallet: s.pro.wallet, reason: s.pro.reason },
    contra: s.contra && { wallet: s.contra.wallet, reason: s.contra.reason },
    speeches: s.speeches.map((x) => ({ round: x.round, side: x.side, text: x.text })),
    question: s.question,
    scores: s.scores,
    reasons: s.reasons,
    host: s.host && { kind: s.host.kind, name: s.host.name },
  });
}

/** Like scoreRound without a score: the next phase of an outcome-decided show. */
async function advanceRound(deps: Deps, room: string) {
  let next: Phase | null = null;
  await mutate(deps, room, (s) => {
    if (!['opening', 'answers', 'closing'].includes(s.phase)) return null;
    const r = ROUND_OF[s.phase as 'opening'];
    if (r === 1) s.phase = 'question';
    else if (r === 2) {
      s.phase = 'closing';
      s.pending = { since: deps.now(), what: 'closing' };
    } else s.phase = 'verdict';
    next = s.phase;
    return s;
  });
  if (next === 'question') deps.defer(makeQuestions(deps, room));
  if (next === 'closing') deps.defer(generate(deps, room, 'closing'));
  if (next === 'verdict') deps.defer(finish(deps, room));
}

async function finish(deps: Deps, room: string) {
  const s = await deps.store.getShow(room);
  if (!s || s.phase !== 'verdict' || s.txs.settle) return;
  const chainRoom = await deps.chain.readRoom(room);
  if (!chainRoom) return;
  if (chainRoom.status === STATUS.SETTLED) {
    await mutate(deps, room, (x) => ((x.phase = 'over'), (x.winner = chainRoom.winner as Show['winner']), x));
    return;
  }
  // Forecast: wait for the timer (15 minutes after the on-chain start), then the real price gives every round.
  if (s.forecast) {
    const resolveAt = Number(chainRoom.startedAt) * 1000 + FORECAST_MS;
    if (!s.forecast.resolveAt) await mutate(deps, room, (x) => (x.forecast ? ((x.forecast.resolveAt = resolveAt), x) : null));
    if (deps.now() < resolveAt) return;
    const asset = ((s.forecast.asset ?? 'SOL') in ASSETS ? (s.forecast.asset ?? 'SOL') : 'SOL') as Asset;
    // UP/DOWN shows compare with the start price (read at the on-chain start); older shows had a fixed line.
    const line = s.forecast.micro ?? (s.forecast.cents ? s.forecast.cents * 10_000 : s.forecast.startMicro);
    if (!line) return;
    const out = await forecastOutcome(deps.env, asset, line, deps.now()).catch(() => null);
    if (!out) return;
    const w = out.winner;
    const said = s.forecast.startMicro && !s.forecast.micro
      ? `${asset} went from ${fmtUsd(line / 1e6)} to ${fmtUsd(out.price)} on Pyth in 15 minutes: ${w === 1 ? 'UP' : 'DOWN'}.`
      : `${asset} was ${fmtUsd(out.price)} on Pyth at the end of the timer: ${w === 1 ? 'above' : 'not above'} ${fmtUsd(line / 1e6)}.`;
    const updated = await mutate(deps, room, (x) => {
      x.scores = [w, w, w];
      x.reasons = [said, said, said];
      if (x.forecast) x.forecast.price = out.price;
      return x;
    });
    if (updated) Object.assign(s, { scores: updated.scores, reasons: updated.reasons });
  }
  const record = showRecord(s);
  const hash = await sha256(record);
  try {
    const sig = await deps.chain.settle(room, chainRoom.pro, chainRoom.contra, s.scores, hash);
    const p = s.scores.filter((x) => x === 1).length;
    const c = s.scores.filter((x) => x === 2).length;
    await mutate(deps, room, (x) => {
      x.txs.settle = sig;
      x.recordHash = hex(hash);
      x.winner = p > c ? 1 : c > p ? 2 : 3;
      x.phase = 'over';
      x.error = null;
      return x;
    });
  } catch (err) {
    await mutate(deps, room, (x) => ((x.error = `settle failed, retrying: ${String(err).slice(0, 160)}`), x));
  }
}

/** Starts the show on-chain (bets close) and begins round 1. */
async function start(deps: Deps, room: string, host: HostInfo) {
  const chainRoom = await deps.chain.readRoom(room);
  let sig: string | undefined;
  if (chainRoom?.status === STATUS.READY) {
    try {
      sig = await deps.chain.startShow(room);
    } catch (err) {
      await mutate(deps, room, (x) => ((x.error = `start failed, retrying: ${String(err).slice(0, 160)}`), x));
      return;
    }
  } else if (chainRoom?.status !== STATUS.LIVE) return;
  // UP/DOWN forecast: its start price, read from Pyth as the show starts (retried by the next tick if Pyth is stale).
  const cur = await deps.store.getShow(room);
  if (cur?.forecast && !cur.forecast.micro && !cur.forecast.cents && !cur.forecast.startMicro) {
    const a = ((cur.forecast.asset ?? 'SOL') in ASSETS ? cur.forecast.asset : 'SOL') as Asset;
    const m = await freshMicro(deps.env, a, deps.now());
    if (!m) return;
    await mutate(deps, room, (x) => (x.forecast ? ((x.forecast.startMicro = m), x) : null));
  }
  const started = await mutate(deps, room, (x) => {
    if (x.phase !== 'betting') return null;
    x.phase = 'opening';
    x.chainStatus = STATUS.LIVE;
    x.txs.start = sig ?? x.txs.start;
    x.pending = { since: deps.now(), what: 'opening' };
    if (!hostActive(x, deps.now())) x.host = host;
    x.error = null;
    return x;
  });
  if (started?.phase === 'opening') await generate(deps, room, 'opening');
}

/**
 * One tick for one show: start it when bets have closed, retry stuck generation, and make the AI host's decisions
 * when no Byte is actively hosting. Returns what it did, for logs.
 */
export async function tick(deps: Deps, room: string): Promise<string> {
  let s = await deps.store.getShow(room);
  if (!s) return 'missing';
  const now = deps.now();
  if (['waiting', 'betting'].includes(s.phase)) s = (await refreshFromChain(deps, room)) ?? s;
  const ai: HostInfo = { kind: 'ai', name: 'Mimbar AI host' };

  if (s.phase === 'betting' && s.readyAt && now >= s.readyAt + showWaitMs(deps.env, s) && s.pro && s.contra) {
    await start(deps, room, s.host ?? ai);
    return 'started';
  }
  if (s.pending && now - s.pending.since > PENDING_STALE_MS) {
    const what = s.pending.what;
    await mutate(deps, room, (x) => (x.pending ? ((x.pending = { since: now, what }), x) : null));
    await generate(deps, room, what);
    return 'regenerated';
  }
  if (['opening', 'answers', 'closing'].includes(s.phase) && !s.pending && s.speeches.filter((x) => x.round === ROUND_OF[s!.phase as 'opening']).length < 2) {
    // Speeches missing with nothing pending: a failed generation. Try again.
    const what = s.phase as 'opening';
    await mutate(deps, room, (x) => (x.phase === what && !x.pending ? ((x.pending = { since: now, what }), x) : null));
    await generate(deps, room, what);
    return 'generated';
  }
  if (s.phase === 'verdict') {
    await finish(deps, room);
    return 'settling';
  }
  // Outcome formats (forecast): rounds move on by themselves once both speeches have played; the price decides later.
  if (modeOf(s.mode).outcome && ['opening', 'answers', 'closing'].includes(s.phase)) {
    const r = ROUND_OF[s.phase as 'opening'];
    if (!s.pending && s.speeches.filter((x) => x.round === r).length >= 2 && now >= s.listenUntil && s.scores[r - 1] === 0) {
      await advanceRound(deps, room);
      return `advanced round ${r}`;
    }
  }
  if (hostActive(s, now)) return 'byte hosting';

  const can = hostOptions(s, now).can;
  if (can.includes('score_round')) {
    const r = ROUND_OF[s.phase as 'opening'];
    const pro = s.speeches.find((x) => x.round === r && x.side === 'pro')?.text ?? '';
    const contra = s.speeches.find((x) => x.round === r && x.side === 'contra')?.text ?? '';
    let winner: Side = Math.random() < 0.5 ? 'pro' : 'contra';
    let reason = 'A close round.';
    // Taste formats (roast, rap): the crowd's on-chain votes take the deciding round; no votes or a tie, the host judges.
    const crowdWins = r === 3 && modeOf(s.mode).crowdDecides && s.crowd.pro !== s.crowd.contra ? (s.crowd.pro > s.crowd.contra ? 'pro' : 'contra') : null;
    if (crowdWins) {
      await scoreRound(deps, room, crowdWins, `The crowd's favourite, ${Math.max(s.crowd.pro, s.crowd.contra)} votes to ${Math.min(s.crowd.pro, s.crowd.contra)}.`, ai);
      return 'scored round 3 by the crowd';
    }
    try {
      const p = judgePrompt({ topic: s.topic, round: r, question: s.question, pro, contra, mode: s.mode });
      const out = parseJson<{ winner?: string; reason?: string }>(await deps.llm.chat(p.system, p.user, { maxTokens: 120, temperature: 0.2 }));
      if (out.winner === 'pro' || out.winner === 'contra') winner = out.winner;
      if (out.reason) reason = String(out.reason);
    } catch {
      /* a coin flip, said as a close round, rather than a stalled show */
    }
    await scoreRound(deps, room, winner, reason, ai);
    return `scored round ${r}`;
  }
  if (can.includes('ask_question')) {
    await askQuestion(deps, room, Math.floor(Math.random() * 4), ai);
    return 'asked';
  }
  if (s.phase === 'question' && !s.questions.length) {
    await makeQuestions(deps, room);
    return 'questions';
  }
  return 'idle';
}

// ── house rooms (so Byte always has a show) ──────────────────────────────────

export async function openHouseRoom(deps: Deps): Promise<string> {
  // House shows rotate through every mode and every stage (they are ours), so viewers and Byte see them all.
  const pickable = MODE_IDS.filter((id) => !MODES[id].outcome);
  const mode = pickable[Math.floor(Math.random() * pickable.length)];
  const pool = mode === 'debate' ? await ensureDailyTopics(deps) : ((await ensureModeTopics(deps))[mode] ?? []);
  const topics = pool.length ? pool : await ensureDailyTopics(deps);
  const topic = topics[Math.floor(Math.random() * topics.length)];
  const md = modeOf(pool.length ? mode : 'debate');
  let reasons = { pro: 'The benefits clearly outweigh the costs.', contra: 'The risks are bigger than people admit.' };
  try {
    const p = houseReasonsPrompt(topic.text, md.id);
    const out = parseJson<{ pro?: string; contra?: string }>(await deps.llm.chat(p.system, p.user, { maxTokens: 150 }));
    if (out.pro && out.contra) reasons = { pro: out.pro.slice(0, 280), contra: out.contra.slice(0, 280) };
  } catch {
    /* keep the defaults */
  }
  const { room } = await deps.chain.createHouseRoom(topic.text, reasons.pro, reasons.contra);
  await syncRoom(deps, { room, topic: topic.text, topicId: topic.id, mode: md.id, theme: THEMES[Math.floor(Math.random() * THEMES.length)] });
  await syncRoom(deps, { room, side: 'pro', reason: reasons.pro, name: `House ${md.sides.pro}`, voiceKind: 'house' });
  const s = await syncRoom(deps, { room, side: 'contra', reason: reasons.contra, name: `House ${md.sides.contra}`, voiceKind: 'house' });
  await mutate(deps, room, (x) => ((x.house = true), x));
  return s.room;
}

/**
 * "Battle the house AI": a player whose FREE room found no opponent asks the house to take the other seat. Only the
 * room's creator, only while it waits, only with stake 0 on-chain (the house never risks tokens).
 */
async function giveSponsor(deps: Deps, room: string): Promise<void> {
  if (!(await deps.store.claimKey(`sponsor:${room}`, '1', 30 * 24 * 3600))) return;
  const a = await assignSponsor(deps, room);
  await mutate(deps, room, (x) => ((x.sponsor = { id: a.id, text: a.text, by: a.by, ...(a.link ? { link: a.link } : {}) }), x));
}

export async function houseOpponent(deps: Deps, room: string, wallet: string): Promise<Show> {
  const s = await deps.store.getShow(room);
  if (!s) throw new EngineError('not_found', 'No such room.', 404);
  const chainRoom = await deps.chain.readRoom(room);
  if (!chainRoom) throw new EngineError('not_found', 'The room is not on-chain yet.', 404);
  if (chainRoom.creator !== wallet) throw new EngineError('not_creator', 'Only the player who opened the room can call in the house AI.', 403);
  if (s.phase !== 'waiting' || (s.pro && s.contra)) throw new EngineError('not_waiting', 'This room already has two players.', 409);
  if (chainRoom.stake !== 0n) throw new EngineError('not_free', 'The house AI only battles in free rooms (stake 0).', 409);
  const side: Side = s.pro ? 'contra' : 'pro';
  const md = modeOf(s.mode);
  let reason = side === 'pro' ? 'The benefits clearly outweigh the costs.' : 'The risks are bigger than people admit.';
  try {
    const p = houseReasonsPrompt(s.topic, md.id);
    const out = parseJson<{ pro?: string; contra?: string }>(await deps.llm.chat(p.system, p.user, { maxTokens: 150 }));
    if (out[side]) reason = String(out[side]).slice(0, 280);
  } catch {
    /* keep the default */
  }
  if (!(await deps.store.claimKey(`house-join:${room}`, '1', 120))) throw new EngineError('busy', 'The house AI is already on its way.', 409);
  await deps.chain.houseJoin(room, side, reason);
  return syncRoom(deps, { room, side, reason, name: `House AI - ${md.sides[side]}`, voiceKind: 'house' });
}

/** The mode a stored topic belongs to: non-debate daily prompts have ids "t_<day>_<mode>_<n>". */
export function topicMode(id: string): ModeId {
  const m = /^t_\d{4}-\d{2}-\d{2}_([a-z]+)_\d+$/.exec(id);
  return m && (MODE_IDS as string[]).includes(m[1]) ? (m[1] as ModeId) : 'debate';
}

/**
 * Today's prompts for every mode but debate (3 each, one LLM call, checked like any topic, no repeats within a week),
 * stored as official topics with ids "t_<day>_<mode>_<n>" so no schema change is needed.
 */
export async function ensureModeTopics(deps: Deps): Promise<Partial<Record<ModeId, Topic[]>>> {
  const today = day(deps.now());
  const others = MODE_IDS.filter((id) => id !== 'debate' && !MODES[id].outcome);
  const group = (list: Topic[]) => {
    const out: Partial<Record<ModeId, Topic[]>> = {};
    for (const t of list) { const md = topicMode(t.id); if (md !== 'debate') (out[md] ??= []).push(t); }
    return out;
  };
  const have = group(await deps.store.listTopics({ day: today, official: true }));
  if (others.every((id) => (have[id]?.length ?? 0) >= 3)) return have;
  if (!(await deps.store.claimKey(`modetopics:${today}`, '1', 600))) return have;
  const recentAll = (await deps.store.listTopics({ official: true, limit: 200 })).filter((t) => topicMode(t.id) !== 'debate');
  const recent = recentAll.slice(0, 60).map((t) => t.text);
  let gen: Partial<Record<ModeId, string[]>> = {};
  try {
    const p = modeTopicsPrompt(today, recent);
    gen = parseJson<Partial<Record<ModeId, string[]>>>(await deps.llm.chat(p.system, p.user, { maxTokens: 500 }));
  } catch {
    gen = {};
  }
  const dayNo = Math.floor(deps.now() / 86_400_000);
  for (const id of others) {
    if ((have[id]?.length ?? 0) >= 3) continue;
    const taken: string[] = [];
    const fresh = (t: string) => !recent.concat(taken).some((r) => similarMotion(r, t));
    const raw = (Array.isArray(gen[id]) ? gen[id]! : []).filter((t) => typeof t === 'string').map((t) => t.trim().slice(0, 200));
    const checked = await Promise.all(raw.map((t) => checkText(deps, 'topic', t).catch(() => ({ ok: false, cleaned: t, reason: '' }))));
    for (const c of checked) if (c.ok && fresh(c.cleaned) && taken.length < 3) taken.push(c.cleaned);
    const fb = MODES[id].fallbacks;
    for (let i = 0; taken.length < 3 && i < fb.length * 2; i++) { const t = fb[(dayNo + i) % fb.length]; if (!taken.includes(t) && (fresh(t) || i >= fb.length)) taken.push(t); }
    const list: Topic[] = [];
    for (const [i, text] of taken.entries()) {
      const t: Topic = { id: `t_${today}_${id}_${i}`, text, official: true, day: today, hash: hex(await sha256(text)), createdAt: deps.now() + i };
      await deps.store.putTopic(t);
      list.push(t);
    }
    have[id] = list;
  }
  return have;
}

/** What the browser and the app may see: everything in a show is public, but the clock helps the stage. */
export function publicShow(s: Show, env: Env, now: number) {
  const startsAt = s.readyAt ? s.readyAt + showWaitMs(env, s) : null;
  return { ...s, now, startsAt, host: s.host && { kind: s.host.kind, name: s.host.name } };
}
