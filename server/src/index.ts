import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './env';
import { api } from './api';
import { byte } from './byte';
import { watchPage } from './watch';
import { depsFor, depsOf, type App } from './deps';
import { ACTIVE_PHASES, ensureDailyTopics, tick } from './engine';
import { BYTE_DOC } from './byte-doc';
import { landingPage } from './landing';
import { sponsorDetailPage, sponsorsPage } from './sponsors-page';
import { shownAds, sponsorDetail } from './promos';
import { PROMO_AD_FEE } from './generated';
import { ensureRapBeats, rapBeats } from './beats';
import { ensureStudioAudio, stageSounds } from './studio-audio';
import { PLAY_PAGE } from './play-page';

/**
 * Mimbar server (Cloudflare Worker): the app's API, the show engine, the Byte game API, and the 3D stage.
 * Money never passes through here: it is on Solana (anchor/programs/mimbar).
 */
const app = new Hono<App>();

app.use('/api/*', cors({ origin: '*', allowHeaders: ['content-type', 'authorization'], allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'] }));
app.use('/byte/*', cors({ origin: '*', allowHeaders: ['content-type', 'authorization'] }));

app.get('/', (c) => c.html(landingPage(c.env)));
// Play in the browser (logic in public/play.js, a static asset built from web/play.ts).
app.get('/play', (c) => c.html(PLAY_PAGE));
app.get('/health', (c) => c.json({ ok: true, cluster: c.env.CLUSTER }));
// The stage gets the ready-made audio in its config: rap beats (beats.ts) and crowd sounds (studio-audio.ts).
const stageAudio = async (c: Context<App>) => {
  const deps = depsOf(c);
  const [rapBeatList, sounds] = await Promise.all([rapBeats(deps).catch(() => []), stageSounds(deps).catch(() => ({}))]);
  return { rapBeats: rapBeatList, sounds };
};
app.get('/watch/run/:runId', async (c) => watchPage(c.env, { runId: c.req.param('runId') }, await stageAudio(c)));
app.get('/watch/:room', async (c) => watchPage(c.env, { room: c.req.param('room') }, await stageAudio(c)));
app.get('/sponsors/:id', async (c) => {
  const d = await sponsorDetail(depsOf(c), c.req.param('id')).catch(() => null);
  return d ? c.html(sponsorDetailPage(d as never)) : c.redirect('/sponsors');
});
app.get('/sponsors', async (c) => c.html(sponsorsPage(await shownAds(depsOf(c)).catch(() => []), Number(PROMO_AD_FEE) / 1e6)));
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
  // Ready-made rap beats: one per minute until all exist (a cheap key read once they do).
  deps.defer(ensureRapBeats(deps).catch((err) => console.error('beats', err)));
  // Crowd sounds: one per minute until all exist.
  deps.defer(ensureStudioAudio(deps).catch((err) => console.error('studio audio', err)));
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
