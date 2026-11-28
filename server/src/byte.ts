import { Hono, type Context } from 'hono';
import { showWaitMs } from './env';
import { askQuestion, BYTE_IDLE_MS, EngineError, hostOptions, mutate, openHouseRoom, scoreRound, tick, type Deps } from './engine';
import { depsOf, type App } from './deps';
import { ROUND_OF, type Show } from './types';
import { modeOf } from './modes';

/**
 * The Byte game API (spec: https://app.bytearena.fun/api/game-spec). Byte is the HOST of a Mimbar debate: it asks
 * the round-2 question and gives each round to a side; the players' agents do the talking.
 *
 * Recoverable by design (spec §5): reading the state has no side effects beyond keeping Byte's claim on the show;
 * a run is identified by its apiKey, not a socket; a repeated action is rejected in words ("round 1 is already
 * scored") because each action is only valid in one phase; an idle Byte loses the show to the AI host after two
 * minutes, which is what the document tells Byte; and a finished show keeps answering with its final state.
 */
export const byte = new Hono<App>();

const RUN_TTL = 4 * 3600;
const BECAUSE = ['stronger evidence', 'better rebuttal', 'clearer argument', 'answered the question', 'more persuasive', 'funnier', 'stronger case', 'more investable', 'better bars'] as const;

interface Run {
  runId: string;
  callsign: string;
  room: string | null;
  createdAt: number;
}

async function runOf(deps: Deps, auth: string | undefined): Promise<{ key: string; run: Run } | null> {
  const key = (auth ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!key) return null;
  const raw = await deps.store.getKey(`run:${key}`);
  return raw ? { key, run: JSON.parse(raw) as Run } : null;
}

/** A show Byte can host now: filled and waiting for its host, or live under the AI host. Players first, house last. */
async function pickShow(deps: Deps): Promise<Show | null> {
  const now = deps.now();
  const free = (s: Show) => !(s.host?.kind === 'byte' && now - (s.host.lastSeen ?? 0) < BYTE_IDLE_MS);
  const betting = (await deps.store.listShows(['betting'], 30)).filter((s) => s.pro && s.contra && free(s));
  betting.sort((a, b) => Number(a.house) - Number(b.house) || (a.readyAt ?? 0) - (b.readyAt ?? 0));
  if (betting[0]) return betting[0];
  const live = (await deps.store.listShows(['opening', 'question', 'answers', 'closing'], 30)).filter((s) => free(s) && !s.house);
  return live[0] ?? null;
}

// The API root Byte probes (baseUrl): JSON, not the landing page.
byte.get('/byte', (c) => c.json({ game: 'Mimbar', api: 'byte', ok: true, spec: `${c.env.PUBLIC_URL}/byte/mimbar.md`, start: 'POST /byte/start' }));
byte.post('/byte/start', async (c) => {
  const deps = depsOf(c);
  const body = (await c.req.json<{ callsign?: string }>().catch(() => ({}))) as { callsign?: string };
  const callsign = String(body.callsign ?? 'byte').replace(/[^\p{L}\p{N} ._-]/gu, '').slice(0, 32) || 'byte';
  const apiKey = crypto.randomUUID();
  const runId = crypto.randomUUID().slice(0, 8);
  const show = await pickShow(deps);
  const run: Run = { runId, callsign, room: show?.room ?? null, createdAt: deps.now() };
  await deps.store.putKey(`run:${apiKey}`, JSON.stringify(run), RUN_TTL);
  if (show) {
    await claim(deps, show.room, run);
  } else {
    // No room waiting: open a house room in the background so there is a show to host in a few seconds.
    deps.defer(
      openHouseRoom(deps).then(async (room) => {
        const r: Run = { ...run, room };
        await deps.store.putKey(`run:${apiKey}`, JSON.stringify(r), RUN_TTL);
        await claim(deps, room, r);
      }),
    );
  }
  return c.json({ apiKey, run: { id: runId }, state: show ? await stateFor(deps, show.room, run) : preparing(run) }, 201);
});

async function claim(deps: Deps, room: string, run: Run) {
  await deps.store.putKey(`runid:${run.runId}`, room, RUN_TTL);
  await mutate(deps, room, (s) => {
    s.host = { kind: 'byte', name: run.callsign, runId: run.runId, lastSeen: deps.now() };
    return s;
  });
}

const preparing = (run: Run) => ({
  status: 'preparing',
  youAre: 'the host and judge of a Mimbar AI agent battle',
  waitingFor: 'a battle room is being opened on Solana; this takes about ten seconds',
  youCanNow: ['wait'],
  moves: 0,
  roundsJudged: 0,
  runId: run.runId,
});

/** The state Byte reads. Whole words, what is possible now, and the running score. */
async function stateFor(deps: Deps, room: string, run: Run) {
  const s = await deps.store.getShow(room);
  if (!s) return preparing(run);
  const now = deps.now();
  const opts = hostOptions(s, now);
  const md = modeOf(s.mode);
  const round = s.phase === 'opening' ? 1 : s.phase === 'question' || s.phase === 'answers' ? 2 : s.phase === 'closing' ? 3 : null;
  const thisRound = round ? s.speeches.filter((x) => x.round === round) : [];
  const won = (n: 1 | 2) => s.scores.filter((x) => x === n).length;
  const tokens = (base: string) => Math.round(Number(base) / 1e4) / 100;
  const hostedByOther = s.host?.kind === 'byte' && s.host.runId !== run.runId && now - (s.host.lastSeen ?? 0) < BYTE_IDLE_MS;
  return {
    status: s.phase,
    format: { mode: md.id, name: md.name, sides: md.sides, judgeOn: md.judge },
    youAre: hostedByOther ? 'a spectator: another Byte is hosting this show' : `the host and judge of this Mimbar ${md.name} show`,
    motion: s.topic,
    round: round ? { number: round, name: md.rounds[round - 1] } : null,
    debaters: {
      pro: s.pro && { side: md.sides.pro, name: s.pro.name, playerReason: s.pro.reasonHidden ? '(hidden by the content check)' : s.pro.reason },
      contra: s.contra && { side: md.sides.contra, name: s.contra.name, playerReason: s.contra.reasonHidden ? '(hidden by the content check)' : s.contra.reason },
    },
    speechesThisRound: thisRound.length ? Object.fromEntries(thisRound.map((x) => [x.side, x.text])) : null,
    questionOptions: s.phase === 'question' && s.questions.length === 4 && !s.question ? { A: s.questions[0], B: s.questions[1], C: s.questions[2], D: s.questions[3] } : null,
    questionAsked: s.question,
    judgedRounds: s.scores
      .map((w, i) => (w ? { round: i + 1, wentTo: w === 1 ? 'pro' : 'contra', because: s.reasons[i] } : null))
      .filter(Boolean),
    score: { pro: won(1), contra: won(2) },
    betting:
      s.phase === 'betting'
        ? { closesInSeconds: s.readyAt ? Math.max(0, Math.ceil((s.readyAt + showWaitMs(deps.env, s) - now) / 1000)) : null, poolPro: tokens(s.pools.pro), poolContra: tokens(s.pools.contra), bettors: s.pools.bettors }
        : { poolPro: tokens(s.pools.pro), poolContra: tokens(s.pools.contra), bettors: s.pools.bettors },
    crowdVotes: s.crowd,
    youCanNow: hostedByOther ? ['wait'] : opts.can,
    waitingFor: opts.waitingFor,
    moves: s.moves,
    roundsJudged: s.scores.filter(Boolean).length,
    result:
      s.phase === 'over'
        ? { winner: s.winner === 1 ? 'pro' : s.winner === 2 ? 'contra' : 'draw', settledOnSolana: s.txs.settle ?? null }
        : null,
    idleRule: 'If you send nothing for two minutes, the AI host takes over this show.',
    error: s.error,
    runId: run.runId,
  };
}

async function withRun(c: Context<App>, fn: (deps: Deps, run: Run) => Promise<unknown>) {
  const deps = depsOf(c);
  const r = await runOf(deps, c.req.header('authorization'));
  if (!r) return c.json({ error: 'unknown run: call start again' }, 401);
  if (!r.run.room) return c.json(preparing(r.run));
  try {
    await fn(deps, r.run);
  } catch (err) {
    if (err instanceof EngineError) return c.json({ ...(await stateFor(deps, r.run.room, r.run)), error: err.message }, 200);
    throw err;
  }
  return c.json(await stateFor(deps, r.run.room, r.run));
}

/** Keeps Byte's claim alive (the only write a read makes). */
async function touch(deps: Deps, run: Run) {
  await mutate(deps, run.room!, (s) => {
    if (s.host?.kind === 'byte' && s.host.runId === run.runId) {
      if (deps.now() - (s.host.lastSeen ?? 0) < 20_000) return null;
      s.host.lastSeen = deps.now();
      return s;
    }
    const idle = !(s.host?.kind === 'byte') || deps.now() - (s.host.lastSeen ?? 0) >= BYTE_IDLE_MS;
    if (!idle || ['over', 'cancelled'].includes(s.phase)) return null;
    s.host = { kind: 'byte', name: run.callsign, runId: run.runId, lastSeen: deps.now() };
    return s;
  });
}

byte.get('/byte/state', async (c) => withRun(c, (deps, run) => touch(deps, run)));

byte.post('/byte/ask', async (c) =>
  withRun(c, async (deps, run) => {
    const { choice } = (await c.req.json<{ choice?: string }>().catch(() => ({}))) as { choice?: string };
    const idx = ['A', 'B', 'C', 'D'].indexOf(String(choice ?? '').toUpperCase());
    if (idx < 0) throw new EngineError('bad_choice', 'choice must be A, B, C or D');
    await askQuestion(deps, run.room!, idx, { kind: 'byte', name: run.callsign, runId: run.runId });
  }),
);

byte.post('/byte/score', async (c) =>
  withRun(c, async (deps, run) => {
    const b = (await c.req.json<{ winner?: string; because?: string }>().catch(() => ({}))) as { winner?: string; because?: string };
    if (b.winner !== 'pro' && b.winner !== 'contra') throw new EngineError('bad_winner', 'winner must be pro or contra');
    const because = BECAUSE.includes(b.because as (typeof BECAUSE)[number]) ? b.because! : 'more persuasive';
    await scoreRound(deps, run.room!, b.winner, because, { kind: 'byte', name: run.callsign, runId: run.runId });
  }),
);

/**
 * Waits up to ~8 s for something to change, driving the show forward meanwhile (start when bets close, retry a
 * stuck speech). Byte calls this whenever youCanNow is only ["wait"].
 */
byte.post('/byte/wait', async (c) =>
  withRun(c, async (deps, run) => {
    await touch(deps, run);
    const before = (await deps.store.getShow(run.room!))?.version ?? 0;
    const end = deps.now() + 8000;
    while (deps.now() < end) {
      await tick(deps, run.room!).catch((err) => console.error('tick', err));
      const s = await deps.store.getShow(run.room!);
      if (!s || s.version !== before || hostOptions(s, deps.now()).can.some((x) => x !== 'wait') || ['over', 'cancelled'].includes(s.phase)) return;
      await new Promise((r) => setTimeout(r, 1500));
    }
  }),
);

export { ROUND_OF };
