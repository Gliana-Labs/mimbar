import { Hono } from 'hono';
import { address } from '@solana/kit';
import { betWindowMs } from './env';
import { addCommunityTopic, ACTIVE_PHASES, checkText, EngineError, ensureDailyTopics, ensureModeTopics, houseOpponent, publicShow, syncRoom, type SyncInput } from './engine';
import { challenge, digitsOf, verify, walletOf } from './auth';
import { depsOf, type App } from './deps';
import { faucet, hex, ownedItems, ownsBeat, readVoiceHash, sha256, usdcBalance } from './chain';
import { beatChoices, makeBeat, shareBeat } from './beats';
import { activeAds, removeAd, shownAds, sponsorDetail, topUpAd, AD_SHOWS, AD_MS, applyAd, applyAdBoost, applyBoost, boostedUntil, roomBoost, BOOST_MS, cleanLink, PromoError } from './promos';
import { BEAT_FEE, PROMO_AD_FEE, PROMO_BOOST_FEE, USDC_MINT, VOICE_FEE_CLONE, VOICE_FEE_DESIGNED } from './generated';
import { MemoryStore } from './store';
import { publicModes } from './modes';
import { newForecasts } from './forecast';
import { cleanLook, COLORS, EFFECTS, EYES, getLook, HATS, HOUSE_VOICES, PREMIUM_HATS, PREVIEW_LINE, putLook, SHOP, SKINS, wearOnlyOwned } from './look';

/** The app's API. Money is never moved here: rooms, bets and votes are wallet transactions the app sends itself. */
export const api = new Hono<App>();

const clientIp = (h: (n: string) => string | undefined) => h('cf-connecting-ip') ?? 'local';
const today = () => new Date().toISOString().slice(0, 10);
const fail = (err: unknown) => {
  if (err instanceof EngineError) return { status: err.status, body: { error: err.code, detail: err.message } };
  console.error(err);
  return { status: 500, body: { error: 'server_error', detail: 'Something went wrong on our side.' } };
};

/** A per-key daily allowance, atomic: the nth use claims slot n. */
async function allow(store: ReturnType<typeof depsOf>['store'], key: string, max: number) {
  for (let n = 1; n <= max; n++) if (await store.claimKey(`${key}:${today()}:${n}`, '1', 86_400)) return true;
  return false;
}

/**
 * ElevenLabs answers 403 feature_not_available when the account's plan cannot design or clone voices through the
 * API (the free plan; seen 2026-11-28). Then custom voices are switched off for an hour (/api/config voices=false,
 * so the app says so and locks the buttons) instead of every player hitting a confusing error. Upgrading the plan
 * brings them back on the next check.
 */
const PLAN_KEY = 'voices:plan_blocked';
const PLAN_OFF = { error: 'voices_plan', detail: 'Custom voices are switched off for now. House voices still work: pick one on your character page.' };
async function planBlocked(store: ReturnType<typeof depsOf>['store'], err: unknown) {
  if (!String((err as Error)?.message ?? err).includes('feature_not_available')) return false;
  await store.putKey(PLAN_KEY, '1', 3600).catch(() => undefined);
  return true;
}

api.get('/api/config', async (c) =>
  c.json({
    cluster: c.env.CLUSTER,
    rpc: c.env.RPC_URL,
    programId: c.env.PROGRAM_ID,
    mint: c.env.MINT,
    // Custom voices are paid in USDC (stakes and bets in SKR); fees in USDC, from the program's constants.
    // Show formats (modes.ts): names, sides and round names for the app and the stage.
    modes: publicModes(),
    usdcMint: USDC_MINT,
    voiceFees: { designed: Number(VOICE_FEE_DESIGNED) / 1e6, clone: Number(VOICE_FEE_CLONE) / 1e6 },
    betWindowSeconds: betWindowMs(c.env) / 1000,
    voices: Boolean(c.env.ELEVENLABS_API_KEY) && !(await depsOf(c).store.getKey(PLAN_KEY).catch(() => null)),
  }),
);

// ── topics ──
api.get('/api/topics', async (c) => {
  const deps = depsOf(c);
  const [official, byMode] = await Promise.all([ensureDailyTopics(deps).catch(() => []), ensureModeTopics(deps).catch(() => ({}))]);
  const community = await deps.store.listTopics({ official: false, limit: 20 });
  // "today" stays the debate motions (older apps read it); "modes" has every mode's prompts, debate included.
  // Forecast prompts are made live from Pyth prices on Solana (SOL, JUP, JTO, PYTH: the line is the price right now).
  const fcs = await newForecasts(c.env).catch(() => []);
  return c.json({ today: official, modes: { debate: official, ...byMode, ...(fcs.length ? { forecast: fcs.map((f) => ({ id: f.id, text: f.text, official: true, day: '', hash: '', createdAt: Date.now() })) } : {}) }, community });
});

api.post('/api/topics', async (c) => {
  const deps = depsOf(c);
  if (!(await allow(deps.store, `topic:${clientIp((n) => c.req.header(n))}`, 20))) return c.json({ error: 'limit', detail: '20 topics a day per connection.' }, 429);
  const { text } = (await c.req.json<{ text?: string }>().catch(() => ({}))) as { text?: string };
  const out = await addCommunityTopic(deps, String(text ?? '')).catch(() => ({ ok: false as const, reason: 'The checker is unavailable. Try again.' }));
  return out.ok ? c.json(out.topic, 201) : c.json({ error: 'rejected', detail: out.reason }, 422);
});

// ── rooms ──
api.get('/api/rooms', async (c) => {
  const deps = depsOf(c);
  const which = c.req.query('phase') ?? 'all';
  const phases =
    which === 'open' ? ['waiting'] : which === 'betting' ? ['betting'] : which === 'live' ? ['opening', 'question', 'answers', 'closing', 'verdict'] : which === 'done' ? ['over', 'cancelled'] : [...ACTIVE_PHASES, 'over'];
  // Pages: ?limit (1-50, default 50) and ?before=<ms> (the `next` of the previous page).
  const limit = Math.min(50, Math.max(1, Number(c.req.query('limit')) || 50));
  const before = Number(c.req.query('before')) || undefined;
  const shows = await deps.store.listShows(phases, limit, before);
  const wallet = c.req.query('wallet');
  const now = Date.now();
  return c.json({
    // Boosted rooms (promos.ts, paid on-chain) come first, with featuredUntil for the badge.
    rooms: (
      await Promise.all(
        shows
          .filter((s) => !wallet || s.creator === wallet || s.pro?.wallet === wallet || s.contra?.wallet === wallet)
          .map(async (s) => {
            const p = publicShow(s, c.env, now);
            const b = ACTIVE_PHASES.includes(s.phase) ? await roomBoost(deps, s.room) : { until: 0, amount: 0 };
            const on = b.until > now;
            return { ...p, speeches: undefined, speechCount: s.speeches.length, featuredUntil: on ? b.until : 0, boostAmount: on ? b.amount : 0 };
          }),
      )
    // Boosted rooms first, the most boosted on top.
    ).sort((a, b) => Number(b.featuredUntil > 0) - Number(a.featuredUntil > 0) || b.boostAmount - a.boostAmount),
    // The cursor for the next page: the oldest updatedAt on this one (null when this page was not full).
    next: shows.length === limit ? shows[shows.length - 1].updatedAt : null,
  });
});

api.get('/api/shows/:room', async (c) => {
  const deps = depsOf(c);
  const s = await deps.store.getShow(c.req.param('room'));
  if (!s) return c.json({ error: 'not_found' }, 404);
  // The room's running boost, for the banner in the room.
  const now = Date.now();
  const b = ACTIVE_PHASES.includes(s.phase) ? await roomBoost(deps, s.room) : { until: 0, amount: 0 };
  return c.json({ ...publicShow(s, c.env, now), featuredUntil: b.until > now ? b.until : 0, boostAmount: b.until > now ? b.amount : 0 });
});

/** Byte runs have a public id for the watch page; this resolves it to the room being hosted. */
api.get('/api/runs/:runId', async (c) => {
  const room = await depsOf(c).store.getKey(`runid:${c.req.param('runId')}`);
  return room ? c.json({ room }) : c.json({ room: null, preparing: true });
});

// "Battle the house AI": the creator of a FREE room nobody joined asks the house to take the other seat (engine.ts).
api.post('/api/rooms/:room/house', async (c) => {
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  try {
    const s = await houseOpponent(depsOf(c), c.req.param('room'), wallet);
    return c.json(publicShow(s, c.env, Date.now()));
  } catch (err) {
    const f = fail(err);
    return c.json(f.body, f.status as 400);
  }
});

api.post('/api/rooms/sync', async (c) => {
  const body = (await c.req.json<SyncInput>().catch(() => null)) as SyncInput | null;
  if (!body?.room) return c.json({ error: 'bad_input', detail: 'room is required' }, 400);
  try {
    address(body.room);
    if (body.reason && body.reason.length > 280) return c.json({ error: 'bad_input', detail: 'A reason is at most 280 characters.' }, 400);
    const s = await syncRoom(depsOf(c), body);
    return c.json(publicShow(s, c.env, Date.now()));
  } catch (err) {
    const f = fail(err);
    return c.json(f.body, f.status as 400);
  }
});

// ── faucet ──
api.post('/api/faucet', async (c) => {
  const deps = depsOf(c);
  const { wallet } = (await c.req.json<{ wallet?: string }>().catch(() => ({}))) as { wallet?: string };
  try {
    address(String(wallet));
  } catch {
    return c.json({ error: 'bad_input', detail: 'wallet must be a Solana address' }, 400);
  }
  if (c.env.CLUSTER !== 'devnet') return c.json({ error: 'devnet_only' }, 403);
  if (!(await allow(deps.store, `faucetip:${clientIp((n) => c.req.header(n))}`, 5))) return c.json({ error: 'limit', detail: 'Five faucet uses a day per connection.' }, 429);
  if (!(await deps.store.claimKey(`faucet:${wallet}:${today()}`, '1', 86_400))) return c.json({ error: 'limit', detail: 'Once a day per wallet. Come back tomorrow.' }, 429);
  try {
    const { signature, usdc } = await faucet(c.env, String(wallet));
    return c.json({ signature, tokens: 100, sol: 0.02, usdc });
  } catch (err) {
    console.error('faucet', err);
    await deps.store.putKey(`faucet:${wallet}:${today()}`, '', 1);
    return c.json({ error: 'faucet_failed', detail: 'The faucet could not send. Try again in a minute.' }, 502);
  }
});

// ── sign-in ──
api.post('/api/auth/challenge', async (c) => {
  const { wallet } = (await c.req.json<{ wallet?: string }>().catch(() => ({}))) as { wallet?: string };
  try {
    return c.json(await challenge(depsOf(c).store, String(wallet)));
  } catch {
    return c.json({ error: 'bad_input', detail: 'wallet must be a Solana address' }, 400);
  }
});

api.post('/api/auth/verify', async (c) => {
  const { wallet, signature } = (await c.req.json<{ wallet?: string; signature?: string }>().catch(() => ({}))) as { wallet?: string; signature?: string };
  const token = await verify(c.env, depsOf(c).store, String(wallet), String(signature ?? '')).catch(() => null);
  return token ? c.json({ token }) : c.json({ error: 'bad_signature', detail: 'Sign the latest challenge with this wallet.' }, 401);
});

/**
 * ElevenLabs work (design previews, a clone) only for a wallet that can pay the voice's USDC fee: the fee is taken
 * on-chain when the voice is kept, and without this check a wallet with no USDC could use our credits for free.
 * An RPC failure lets the request through (the on-chain fee still gates using the voice in a show).
 */
async function canPayVoice(env: Parameters<typeof usdcBalance>[0], wallet: string, fee: bigint) {
  return (await usdcBalance(env, wallet).catch(() => fee)) >= fee;
}

// ── characters (look.ts): colour, hat, stage name, free house voice ──

/** The choices, with a short spoken preview of each house voice (made once through the gateway, then cached). */
api.get('/api/look', async (c) => {
  const deps = depsOf(c);
  const voices = await Promise.all(
    HOUSE_VOICES.map(async (v) => {
      const key = `voice-preview:${v.id}`;
      let url = await deps.store.getKey(key).catch(() => null);
      if (!url) {
        try {
          const a = await deps.voices.speak(PREVIEW_LINE, null, 'pro', v.voiceId);
          url = a.url ?? (a.bytes ? await deps.store.putAudio(`previews/${v.id}.mp3`, a.bytes, a.contentType) : null);
          if (url) await deps.store.putKey(key, url, 30 * 24 * 3600);
        } catch {
          url = null;
        }
      }
      return { id: v.id, name: v.name, vibe: v.vibe, preview: url };
    }),
  );
  return c.json({ colors: COLORS, hats: HATS, premiumHats: PREMIUM_HATS, skins: SKINS, eyes: EYES, effects: EFFECTS, shop: SHOP.map((x, itemId) => ({ ...x, itemId })), voices });
});

/** Public: the stage and other players see your character. */
api.get('/api/profile/:wallet', async (c) => {
  const wallet = c.req.param('wallet');
  try {
    address(wallet);
  } catch {
    return c.json({ error: 'bad_wallet' }, 400);
  }
  return c.json(await getLook(depsOf(c).store, wallet));
});

/** Public: which shop items a wallet owns (read from its on-chain Item records). */
api.get('/api/shop/:wallet', async (c) => {
  const wallet = c.req.param('wallet');
  try {
    address(wallet);
  } catch {
    return c.json({ error: 'bad_wallet' }, 400);
  }
  const owned = await ownedItems(c.env, wallet, SHOP.length).catch(() => null);
  if (!owned) return c.json({ error: 'rpc' }, 502);
  return c.json({ owned: [...owned].sort((a, b) => a - b) });
});

/** Save your character: needs the wallet sign-in (one signed message, no fee). */
api.post('/api/profile', async (c) => {
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in', detail: 'Sign in with your wallet first.' }, 401);
  const deps = depsOf(c);
  if (!(await allow(deps.store, `profile:${wallet}`, 50))) return c.json({ error: 'limit', detail: 'Too many saves today.' }, 429);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const wanted = cleanLook(body, (await getLook(deps.store, wallet)) ?? undefined);
  // Shop items only when the wallet's on-chain record exists; an RPC failure keeps only the free choices.
  const owned = await ownedItems(c.env, wallet, SHOP.length).catch(() => new Set<number>());
  const look = wearOnlyOwned(wanted, owned);
  await putLook(deps.store, wallet, look);
  return c.json(look);
});

// ── paid promotion (promos.ts): boost a room, or run an ad on every stage; paid on-chain with buy_promo ──
api.get('/api/promos', async (c) => c.json({ ads: await shownAds(depsOf(c)), fees: { boost: Number(PROMO_BOOST_FEE) / 1e6, ad: Number(PROMO_AD_FEE) / 1e6 }, hours: { boost: BOOST_MS / 3.6e6, ad: AD_MS / 3.6e6 }, adShows: AD_SHOWS }));
// The owner takes their sponsor listing down (no refund).
api.post('/api/promos/:id/remove', async (c) => {
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  try {
    return c.json({ removed: await removeAd(depsOf(c), wallet, c.req.param('id')) });
  } catch (err) {
    if (err instanceof PromoError) return c.json({ error: err.code, detail: err.detail }, err.status as 400);
    throw err;
  }
});
api.get('/api/promos/:id', async (c) => {
  const d = await sponsorDetail(depsOf(c), c.req.param('id'));
  return d ? c.json(d) : c.json({ error: 'not_found' }, 404);
});
api.post('/api/promos', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const b = (await c.req.json().catch(() => ({}))) as { kind?: string; promoId?: string; room?: string; ad?: string; text?: string; name?: string; link?: string; about?: string };
  if (!/^[0-9a-f]{32}$/.test(b.promoId ?? '')) return c.json({ error: 'bad_input', detail: 'promoId is 16 bytes in hex' }, 400);
  try {
    if (b.kind === 'boost' && b.ad) return c.json({ ad: b.ad, featuredUntil: await applyAdBoost(deps, wallet, b.promoId!, String(b.ad)) }, 201);
    if (b.kind === 'boost') {
      address(String(b.room));
      return c.json({ room: b.room, featuredUntil: await applyBoost(deps, wallet, b.promoId!, b.room!) }, 201);
    }
    // A top-up: the same 2 USDC payment adds shows to one of your listings (no new text).
    if (b.kind === 'ad' && b.ad) return c.json(await topUpAd(deps, wallet, b.promoId!, String(b.ad)), 201);
    if (b.kind === 'ad') {
      const text = String(b.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (text.length < 4) return c.json({ error: 'bad_input', detail: 'Write the ad (4 to 80 characters).' }, 400);
      const link = cleanLink(b.link);
      if (b.link && !link) return c.json({ error: 'bad_input', detail: 'The link must be a plain https:// address.' }, 400);
      const about = String(b.about ?? '').replace(/\s+/g, ' ').trim().slice(0, 400);
      // Sponsors get their own check: advertising is the point; harmful content is not.
      const ok = await checkText(deps, 'ad', `${text}${link ? ` (${new URL(link).hostname})` : ''}${about ? ` ${about}` : ''}`).then((r) => r.ok).catch(() => false);
      if (!ok) return c.json({ error: 'not_allowed', detail: 'That ad did not pass the content check. Your payment is kept: edit the text and send it again.' }, 422);
      const by = String(b.name ?? '').replace(/[^\p{L}\p{N} ._'-]/gu, '').slice(0, 24) || `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;
      return c.json(await applyAd(deps, wallet, b.promoId!, text, by, link, about || undefined), 201);
    }
    return c.json({ error: 'bad_input', detail: 'kind is boost or ad' }, 400);
  } catch (err) {
    if (err instanceof PromoError) return c.json({ error: err.code, detail: err.detail }, err.status as 400);
    throw err;
  }
});

// ── rap beats: the studio's, the shared library, your own; new ones paid on-chain (buy_beat) ──
api.get('/api/beats', async (c) => {
  const wallet = c.req.query('wallet') ?? null;
  return c.json({ ...(await beatChoices(depsOf(c), wallet)), fee: Number(BEAT_FEE) / 1e6 });
});
api.post('/api/beats', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const b = (await c.req.json().catch(() => ({}))) as { beatId?: string; prompt?: string; title?: string; share?: boolean };
  if (!/^[0-9a-f]{32}$/.test(b.beatId ?? '')) return c.json({ error: 'bad_input', detail: 'beatId is 16 bytes in hex' }, 400);
  const prompt = String(b.prompt ?? '').trim().slice(0, 200);
  if (prompt.length < 4) return c.json({ error: 'bad_input', detail: 'Describe the beat in a few words.' }, 400);
  const ok = await checkText(deps, 'reason', prompt).then((r) => r.ok).catch(() => true);
  if (!ok) return c.json({ error: 'not_allowed', detail: 'That description did not pass the content check.' }, 422);
  const idBytes = Uint8Array.from(b.beatId!.match(/../g)!.map((h) => parseInt(h, 16)));
  if (!(await ownsBeat(c.env, wallet, idBytes).catch(() => false))) return c.json({ error: 'not_paid', detail: 'Pay for the beat first (0.50 USDC on Solana).' }, 402);
  const made = await makeBeat(deps, wallet, b.beatId!, prompt, String(b.title ?? '').replace(/[^\p{L}\p{N} ._'!-]/gu, '').slice(0, 30), Boolean(b.share));
  if (!made) return c.json({ error: 'beat_failed', detail: 'The music studio could not make it right now. Try again in a minute (you will not pay twice).' }, 502);
  return c.json(made, 201);
});
api.post('/api/beats/:id/share', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const { share } = (await c.req.json().catch(() => ({}))) as { share?: boolean };
  const b = await shareBeat(deps, wallet, c.req.param('id'), share !== false);
  return b ? c.json(b) : c.json({ error: 'not_yours' }, 404);
});

// ── voices (ElevenLabs Create Voices) ──
const SAMPLE =
  "Good evening and welcome to Mimbar. Tonight I will make my case, answer every question, and leave the final word to you, the audience.";

// A short sample of a player's own voice (ElevenLabs), for "Hear it" in the app: made once per voice and cached, so a
// repeat costs nothing. Public by wallet (no sign-in prompt just to listen); only paid voices are spoken.
api.get('/api/voices/sample', async (c) => {
  const deps = depsOf(c);
  const wallet = c.req.query('wallet') ?? '';
  try {
    address(wallet);
  } catch {
    return c.json({ error: 'bad_input' }, 400);
  }
  const v = await deps.store.getVoice(wallet).catch(() => null);
  if (!v) return c.json({ error: 'not_found' }, 404);
  const onChain = await readVoiceHash(c.env, wallet).catch(() => null);
  if (!onChain || hex(onChain) !== hex(await sha256(v.voiceId))) return c.json({ error: 'not_found' }, 404);
  const key = `voice-sample:${hex(await sha256(v.voiceId))}`;
  let url = await deps.store.getKey(key).catch(() => null);
  if (!url) {
    const a = await deps.voices.speak(PREVIEW_LINE, v.voiceId, 'pro').catch(() => null);
    url = a?.url ?? (a?.bytes ? await deps.store.putAudio(`previews/own-${key.slice(-16)}.mp3`, a.bytes, a.contentType) : null);
    if (!url) return c.json({ error: 'voice_failed' }, 502);
    await deps.store.putKey(key, url, 30 * 24 * 3600);
  }
  return c.json({ url, name: v.name, kind: v.kind });
});

api.get('/api/voices/me', async (c) => {
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const v = await depsOf(c).store.getVoice(wallet);
  return c.json(v ? { kind: v.kind, name: v.name, description: v.description, voiceHash: hex(await sha256(v.voiceId)) } : null);
});

api.post('/api/voices/design', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  if (!deps.voices.direct) return c.json({ error: 'voices_off', detail: 'Voice design is not switched on yet.' }, 503);
  if (!(await canPayVoice(c.env, wallet, VOICE_FEE_DESIGNED))) return c.json({ error: 'needs_usdc', detail: 'Designing a voice costs 0.50 USDC, paid when you keep it. Add USDC first.' }, 402);
  const { description } = (await c.req.json<{ description?: string }>().catch(() => ({}))) as { description?: string };
  const d = String(description ?? '').trim();
  if (d.length < 12 || d.length > 400) return c.json({ error: 'bad_input', detail: 'Describe the voice in 12 to 400 characters.' }, 400);
  if (!(await allow(deps.store, `design:${wallet}`, 10))) return c.json({ error: 'limit', detail: 'Ten voice designs a day.' }, 429);
  try {
    const previews = await deps.voices.design(d, SAMPLE);
    await deps.store.putKey(PLAN_KEY, '', 1).catch(() => undefined); // it works again (plan upgraded): voices back on
    return c.json({ previews, sample: SAMPLE });
  } catch (err) {
    console.error('design', String((err as Error)?.message ?? err));
    if (await planBlocked(deps.store, err)) return c.json(PLAN_OFF, 503);
    return c.json({ error: 'design_failed', detail: 'ElevenLabs could not design that voice. Try another description.' }, 502);
  }
});

api.post('/api/voices/save', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const b = (await c.req.json<{ generatedVoiceId?: string; name?: string; description?: string }>().catch(() => ({}))) as {
    generatedVoiceId?: string;
    name?: string;
    description?: string;
  };
  if (!b.generatedVoiceId) return c.json({ error: 'bad_input', detail: 'generatedVoiceId is required' }, 400);
  const name = String(b.name ?? 'Mimbar voice').slice(0, 40);
  try {
    const voiceId = await deps.voices.saveDesigned(b.generatedVoiceId, `mimbar-${wallet.slice(0, 6)}-${name}`, String(b.description ?? '').slice(0, 400));
    await replaceVoice(deps, wallet, { voiceId, kind: 'designed', name, description: String(b.description ?? '').slice(0, 400) });
    return c.json({ kind: 'designed', name, voiceHash: hex(await sha256(voiceId)) }, 201);
  } catch (err) {
    console.error('save', String((err as Error)?.message ?? err));
    return c.json({ error: 'save_failed', detail: 'Could not save the voice. Try again.' }, 502);
  }
});

/** Step 1 of a clone: a sentence with a fresh code the player must read aloud. */
api.post('/api/voices/consent', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const code = String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000));
  await deps.store.putKey(`consent:${wallet}`, code, 900);
  return c.json({
    code,
    sentence: `I am recording my own voice and I agree that Mimbar may clone it for my debate agent. My code is ${code.split('').join(' ')}.`,
    after: 'Then keep talking about anything for at least 30 seconds, in your normal voice.',
  });
});

/**
 * Step 2: the recording. It must contain the code (checked by ElevenLabs speech-to-text) before anything is cloned.
 * The recording itself is never stored: it goes to ElevenLabs once and is dropped with the request.
 */
api.post('/api/voices/clone', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  if (!deps.voices.direct) return c.json({ error: 'voices_off', detail: 'Voice cloning is not switched on yet.' }, 503);
  if (!(await canPayVoice(c.env, wallet, VOICE_FEE_CLONE))) return c.json({ error: 'needs_usdc', detail: 'Cloning a voice costs 1 USDC, paid when you keep it. Add USDC first.' }, 402);
  const code = await deps.store.getKey(`consent:${wallet}`);
  if (!code) return c.json({ error: 'no_consent', detail: 'Ask for a consent code first; it is valid for 15 minutes.' }, 400);
  if (!(await allow(deps.store, `clone:${wallet}`, 3))) return c.json({ error: 'limit', detail: 'Three clone attempts a day.' }, 429);
  const form = await c.req.formData().catch(() => null);
  const file = form?.get('audio');
  if (!(file instanceof File) || file.size < 20_000 || file.size > 12_000_000) return c.json({ error: 'bad_audio', detail: 'Send 30 to 120 seconds of audio.' }, 400);
  const name = String(form?.get('name') ?? 'My voice').slice(0, 40);
  try {
    const heard = await deps.voices.transcribe(file, file.name || 'consent.m4a');
    if (!digitsOf(heard).includes(code)) {
      return c.json({ error: 'consent_not_heard', detail: `We did not hear your code ${code} in the recording. Read the sentence again, clearly.` }, 422);
    }
    const voiceId = await deps.voices.clone(`mimbar-${wallet.slice(0, 6)}-${name}`, file, file.name || 'voice.m4a');
    await deps.store.putKey(`consent:${wallet}`, '', 1);
    await replaceVoice(deps, wallet, { voiceId, kind: 'clone', name, description: 'Cloned from the owner\'s own recording, with spoken consent' });
    return c.json({ kind: 'clone', name, voiceHash: hex(await sha256(voiceId)) }, 201);
  } catch (err) {
    console.error('clone', String((err as Error)?.message ?? err));
    if (await planBlocked(deps.store, err)) return c.json(PLAN_OFF, 503);
    return c.json({ error: 'clone_failed', detail: 'ElevenLabs could not clone this recording. Try a quieter room.' }, 502);
  }
});

/** Deletes the voice at ElevenLabs and here. The on-chain record is closed by the app (close_voice). */
api.delete('/api/voices', async (c) => {
  const deps = depsOf(c);
  const wallet = await walletOf(c.env, c.req.header('authorization'));
  if (!wallet) return c.json({ error: 'sign_in' }, 401);
  const v = await deps.store.getVoice(wallet);
  if (v) {
    await deps.voices.remove(v.voiceId).catch((err) => console.error('voice delete', err));
    await deps.store.deleteVoice(wallet);
  }
  return c.json({ deleted: Boolean(v) });
});

async function replaceVoice(deps: ReturnType<typeof depsOf>, wallet: string, v: { voiceId: string; kind: 'clone' | 'designed'; name: string; description: string }) {
  const old = await deps.store.getVoice(wallet);
  await deps.store.putVoice({ wallet, ...v, createdAt: Date.now() });
  if (old && old.voiceId !== v.voiceId) await deps.voices.remove(old.voiceId).catch(() => undefined);
}

// Speech audio kept in memory (local development without Supabase).
api.get('/media/*', (c) => {
  const a = MemoryStore.audio(c.req.path.slice('/media/'.length));
  return a ? new Response(a.bytes, { headers: { 'content-type': a.type, 'cache-control': 'public, max-age=3600' } }) : c.notFound();
});
