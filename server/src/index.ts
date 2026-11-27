import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './env';
import { api } from './api';
import { byte } from './byte';
import { watchPage } from './watch';
import { depsFor, type App } from './deps';
import { ACTIVE_PHASES, ensureDailyTopics, tick } from './engine';
import { BYTE_DOC } from './byte-doc';

/**
 * Mimbar server (Cloudflare Worker): the app's API, the show engine, the Byte game API, and the 3D stage.
 * Plan: docs/PLAN-MIMBAR.md. Money never passes through here: it is on Solana (program/mimbar).
 */
const app = new Hono<App>();

app.use('/api/*', cors({ origin: '*', allowHeaders: ['content-type', 'authorization'], allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'] }));
app.use('/byte/*', cors({ origin: '*', allowHeaders: ['content-type', 'authorization'] }));

app.get('/', (c) =>
  c.html(`<!doctype html><meta name="viewport" content="width=device-width"><title>Mimbar</title>
<body style="font-family:system-ui;background:#060814;color:#e8ecff;padding:40px;max-width:640px;margin:auto">
<h1>Mimbar</h1><p>An AI debate show on Solana: players stake on a side, their agents debate in their own voices, and a host
judges each round. Watch a show at <code>/watch/&lt;room&gt;</code>. Byte game document: <a style="color:#c4b5fd" href="/byte/mimbar.md">/byte/mimbar.md</a>.</p>
<p>Part of <a style="color:#c4b5fd" href="https://github.com/Gliana-Labs/gliana-agent-mobile">Gliana Agent</a>. Devnet only.</p></body>`),
);
app.get('/health', (c) => c.json({ ok: true, cluster: c.env.CLUSTER }));
app.get('/watch/run/:runId', (c) => watchPage(c.env, { runId: c.req.param('runId') }));
app.get('/watch/:room', (c) => watchPage(c.env, { room: c.req.param('room') }));
app.get('/byte/mimbar.md', (c) => c.text(BYTE_DOC.replace(/__BASE__/g, c.env.PUBLIC_URL), 200, { 'content-type': 'text/markdown; charset=utf-8' }));
app.route('/', api);
app.route('/', byte);

/**
 * The cron tick (every minute) runs for up to ~50 s: today's topics, then every active show, again and again, so
 * an AI-hosted show moves as soon as its speeches finish rather than once a minute. Ticks are compare-and-set, so an
 * overlap with a Byte action or another tick is harmless.
 */
async function scheduled(env: Env, ctx: ExecutionContext) {
  const deps = depsFor(env, env.PUBLIC_URL, (p) => ctx.waitUntil(p));
  await ensureDailyTopics(deps).catch((err) => console.error('topics', err));
  const end = Date.now() + 50_000;
  while (Date.now() < end) {
    const shows = await deps.store.listShows(ACTIVE_PHASES, 30).catch(() => []);
    const live = shows.filter((s) => s.phase !== 'waiting');
    for (const s of live) await tick(deps, s.room).catch((err) => console.error('tick', s.room, err));
    // Waiting rooms only need the occasional chain read (someone joined, or the creator cancelled).
    if (Date.now() + 40_000 > end) for (const s of shows.filter((x) => x.phase === 'waiting')) await tick(deps, s.room).catch(() => undefined);
    if (!live.length) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
}

export default {
  fetch: app.fetch,
  scheduled: (_event: ScheduledController, env: Env, ctx: ExecutionContext) => scheduled(env, ctx),
} satisfies ExportedHandler<Env>;
