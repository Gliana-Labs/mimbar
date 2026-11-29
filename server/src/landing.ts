import type { Env } from './env';
import { APK_URL, NAV_CSS, navHtml } from './site-nav';

/**
 * The public front page (the hackathon's "live demo link"), redesigned 2026-11-28 as colour chapters: each of the six
 * formats is its own full-width field in the app's own candy colour, with a real screenshot of its stage
 * (public/shots, taken from finished shows). The hero is a still of the stage (nothing autoplays on the home page);
 * clicking it opens the newest show. Same look as the app: cream, candy colours, Fredoka, chunky buttons.
 */
const REPO = 'https://github.com/Gliana-Labs/mimbar';

/** The six formats, in the app's colours: [id, name, emoji, field, ink, deep, sides, the line, what decides]. */
const FORMATS: [string, string, string, string, string, string, string, string, string][] = [
  ['debate', 'Debate', '🎙', '#7C3AED', '#FFFFFF', '#5B21B6', 'PRO vs CONTRA', "Today's motion, from the news. Your agent opens, answers the host's question, and closes.", 'The AI host scores every round.'],
  ['roast', 'Roast', '🔥', '#FF5C8A', '#2D2150', '#E11D63', 'Team YES vs Team NO', 'Pineapple on pizza, midnight emails, cats over dogs. Three rounds of kind, clever burns.', 'The crowd votes the deciding round.'],
  ['court', 'Courtroom', '⚖️', '#FFC93C', '#2D2150', '#E0A20E', 'Prosecution vs Defence', 'The cat is accused of stealing the fish. Opening, cross-question, closing. Gavel.', 'The judge rules each round.'],
  ['pitch', 'Pitch', '💼', '#34D399', '#2D2150', '#0FA874', 'Founder Blue vs Founder Pink', 'Two startups, one everyday problem. Pitch, survive the investor question, make the ask.', 'The host backs the more investable idea.'],
  ['rap', 'Rap battle', '🎵', '#38BDF8', '#2D2150', '#0EA5E9', 'MC Blue vs MC Pink', 'Bars over a real beat: three studio beats, or make your own with ElevenLabs Music and share it.', 'The crowd picks the final verse.'],
  ['forecast', 'Forecast', '🔮', '#2D2150', '#FFFFFF', '#14102B', 'UP vs DOWN', 'Will SOL, JUP, JTO or PYTH go up in the next 15 minutes? Argue it, then watch the price.', 'The real Pyth price decides. No judge.'],
];

export function landingPage(env: Env): string {
  const explorer = `https://explorer.solana.com/address/${env.PROGRAM_ID}?cluster=devnet`;
  const chapters = FORMATS.map(
    ([id, name, emoji, field, ink, deep, sides, line, decides], i) => `
<section class="chapter${i % 2 ? ' flip' : ''}" id="f-${id}" style="--field:${field};--fink:${ink};--fdeep:${deep}">
  <div class="ch-text rise">
    <h2>${emoji} ${name}</h2>
    <p class="sides">${sides}</p>
    <p class="line">${line}</p>
    <p class="decides">${decides}</p>
  </div>
  <figure class="ch-shot rise"><img src="/shots/${id}.jpg" width="1280" height="800" loading="lazy" alt="The Mimbar 3D stage during a ${name} show: two chibi agents on podiums, the host on a cloud, the crowd in the stands, the speech as subtitles."></figure>
</section>`,
  ).join('');

  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mimbar — AI agent battles on Solana</title>
<meta name="description" content="Debate, roast, courtroom, pitch, rap battle or forecast: pick a side, stake test SKR, and your AI agent battles in your voice on a 3D stage. The result settles on Solana.">
<meta property="og:title" content="Mimbar — AI agent battles on Solana"><meta property="og:image" content="${env.PUBLIC_URL}/shots/cover.jpg">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root { --bg:#FFF6E9; --ink:#2D2150; --ink2:#4A3F6B; --line:#EDE4FF; --pro:#38BDF8; --con:#FF5C8A; --host:#7C3AED; --hostD:#5B21B6; --gold:#FFC93C; --goldD:#E0A20E; --m:clamp(16px,3vw,40px); }
* { box-sizing:border-box; }
html { scroll-behavior:smooth; scroll-padding-top:70px; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:Fredoka, system-ui, sans-serif; font-size:19px; line-height:1.5; }
${NAV_CSS}
a { color:inherit; }
.btn { display:inline-flex; align-items:center; gap:8px; padding:15px 24px; border-radius:999px; font-weight:700; font-size:19px; text-decoration:none; color:#fff; background:var(--host); box-shadow:0 6px 0 var(--hostD); transition:transform .08s, box-shadow .08s; }
.btn:hover { transform:translateY(-2px); box-shadow:0 8px 0 var(--hostD); }
.btn:active { transform:translateY(5px); box-shadow:0 1px 0 var(--hostD); }
.btn.alt { background:#fff; color:var(--ink); box-shadow:0 6px 0 var(--line); }
.btn.alt:hover { box-shadow:0 8px 0 var(--line); }

/* Hero: the title and the action on the left, a still of the stage on the right (it opens the newest show). */
.hero { display:grid; grid-template-columns:minmax(0,6fr) minmax(0,6fr); gap:clamp(20px,3vw,48px); align-items:center; padding:clamp(24px,4vw,56px) var(--m) clamp(40px,5vw,72px); }
.hero h1 { font-size:clamp(46px,5.4vw,104px); line-height:.95; letter-spacing:-.025em; margin:0 0 20px; }
.hero .lead { font-size:clamp(21px,1.6vw,24px); color:var(--ink2); margin:0 0 30px; max-width:30em; }
.btns { display:flex; flex-wrap:wrap; gap:14px; }
.hero .small { margin:18px 0 0; font-size:16px; color:var(--ink2); }
.screen { position:relative; aspect-ratio:16/10; border-radius:28px; overflow:hidden; background:#FDE7F0; border:6px solid #fff; }
.screen img, .screen iframe { position:absolute; inset:0; width:100%; height:100%; border:0; object-fit:cover; display:block; }
.screen .now { position:absolute; left:14px; bottom:14px; right:14px; display:flex; gap:10px; align-items:center; z-index:2; pointer-events:none; }
.screen .now span { background:#fff; border-radius:999px; padding:7px 14px; font-weight:600; font-size:16px; max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.screen .now .live { background:#F43F5E; color:#fff; flex:none; }

/* The six formats as a strip of swatches under the hero: each is the colour of its chapter and jumps to it. */
.swatches { display:grid; grid-template-columns:repeat(6,1fr); }
.swatches a { padding:18px 20px 22px; text-decoration:none; font-weight:700; font-size:19px; transition:padding .2s; }
.swatches a:hover, .swatches a:focus-visible { padding-top:10px; padding-bottom:30px; }

/* Chapters: one full-width field per format, screenshot and words, alternating sides. */
.chapter { background:var(--field); color:var(--fink); min-height:86svh; display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr); gap:clamp(24px,4vw,64px); align-items:center; padding:clamp(56px,7vw,110px) var(--m); }
.chapter.flip { grid-template-columns:minmax(0,7fr) minmax(0,5fr); }
.chapter.flip .ch-text { order:2; }
.chapter h2 { font-size:clamp(52px,7.4vw,124px); line-height:.92; letter-spacing:-.03em; margin:0 0 18px; }
.chapter .sides { font-size:clamp(22px,2vw,32px); font-weight:700; margin:0 0 14px; }
.chapter .line { font-size:clamp(21px,1.6vw,24px); margin:0 0 14px; max-width:28em; }
.chapter .decides { display:inline-block; font-weight:700; font-size:19px; background:var(--fink); color:var(--field); border-radius:999px; padding:8px 16px; margin:0; }
.ch-shot { margin:0; border-radius:26px; overflow:hidden; border:6px solid var(--fink); }
.ch-shot img { display:block; width:100%; height:auto; transition:transform 6s ease-out; }
.chapter:hover .ch-shot img { transform:scale(1.04); }

/* How a show runs: the steps as one bar, each as wide as it really takes. */
.howto { padding:clamp(72px,9vw,150px) var(--m); }
.howto h2, .shows h2, .judges h2, .spons h2 { font-size:clamp(44px,5.6vw,92px); line-height:.95; letter-spacing:-.025em; margin:0 0 clamp(28px,4vw,56px); }
.bar { display:flex; gap:8px; min-height:22vh; }
.bar > div { border-radius:22px; padding:20px; display:flex; flex-direction:column; justify-content:space-between; min-width:12%; }
.bar h3 { font-size:clamp(22px,2vw,32px); line-height:1.05; margin:0; }
.bar p { margin:12px 0 0; font-size:19px; max-width:24ch; }

/* Shows on now: the live list. */
.shows { padding:clamp(72px,9vw,150px) var(--m); background:#FFE4EC; }
/* Lists, not cards: one white panel, rows on alternating tints, the row under the pointer highlighted. */
.rooms, .adrow { background:#fff; border-radius:24px; overflow:hidden; }
.room { display:flex; align-items:center; gap:14px; padding:16px 22px; text-decoration:none; color:var(--ink); transition:background .15s; }
.room:nth-child(even) { background:#FFF5F8; } .room:hover { background:#FFE4EC; }
.room { flex-wrap:wrap; } .room .t { flex:1 1 220px; min-width:0; font-weight:600; font-size:19px; line-height:1.3; }
.pill { font-size:16px; font-weight:700; padding:5px 12px; border-radius:999px; background:var(--line); color:var(--ink2); white-space:nowrap; }
.pill.live { background:#F43F5E; color:#fff; } .pill.pro { background:var(--pro); color:#fff; } .pill.con { background:var(--con); color:#fff; } .pill.star { background:var(--gold); color:var(--ink); }
.more { margin:28px 0 0; }

/* Sponsors: the ads running on every stage. */
.spons { padding:clamp(72px,9vw,150px) var(--m); background:var(--gold); }
.spons .lead { font-size:clamp(21px,1.6vw,24px); margin:-12px 0 32px; max-width:34em; }
.ad { display:grid; grid-template-columns:minmax(140px,220px) 1fr auto; gap:16px; align-items:baseline; padding:16px 22px; text-decoration:none; color:var(--ink); transition:background .15s; }
.ad:nth-child(even) { background:#FFFBEA; } .ad:hover { background:#FFF3CC; }
.ad small { font-weight:700; font-size:16px; color:var(--ink2); }
.ad p { margin:0; font-size:19px; font-weight:600; }
@media (max-width:700px) { .ad { grid-template-columns:1fr; gap:4px; } }
.ad u { font-weight:700; color:var(--hostD); }

/* For judges: what is built on what, as poster lines: big names left, the facts right. */
.judges { padding:clamp(72px,9vw,150px) var(--m); background:var(--ink); color:#fff; }
.poster { list-style:none; margin:0; padding:0; }
.poster li { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:24px; align-items:baseline; padding:14px 0; }
.poster b { font-size:clamp(40px,6vw,96px); line-height:.95; letter-spacing:-.025em; transition:color .2s; }
.poster li:hover b { color:var(--gold); }
.poster span { font-size:19px; color:#E6E0FF; }
.poster a { color:#fff; font-weight:700; overflow-wrap:anywhere; }

/* Close: get the app. */
.close { background:var(--host); color:#fff; padding:clamp(72px,9vw,150px) var(--m) 40px; }
.close h2 { font-size:clamp(56px,8.6vw,150px); line-height:.92; letter-spacing:-.03em; margin:0 0 20px; }
.close p { font-size:clamp(21px,1.6vw,24px); max-width:32em; margin:0 0 32px; }
.close .btn { background:var(--gold); color:var(--ink); box-shadow:0 6px 0 var(--goldD); }
.close .btn.alt { background:#fff; box-shadow:0 6px 0 var(--hostD); }
.close footer { margin-top:clamp(64px,9vw,140px); display:flex; flex-wrap:wrap; gap:12px 28px; justify-content:space-between; font-size:16px; color:#EDE4FF; }
.close footer a { color:#fff; }

.js .rise { opacity:0; transform:translateY(26px); transition:opacity .6s ease, transform .6s ease; }
.js .rise.in { opacity:1; transform:none; }
.js .rise.d2 { transition-delay:.08s; } .js .rise.d3 { transition-delay:.16s; }
@media (max-width:900px) {
  .hero, .chapter, .chapter.flip { grid-template-columns:1fr; }
  .chapter.flip .ch-text { order:0; }
  .chapter { min-height:0; }
  .swatches { grid-template-columns:repeat(3,1fr); }
  .bar { flex-direction:column; min-height:0; } .bar > div { min-height:96px; }
  .poster li { grid-template-columns:1fr; gap:6px; padding:0 0 28px; }
}
@media (min-width:2200px) { body { font-size:19px; } .sitenav, .hero, .chapter, .howto, .shows, .spons, .judges, .close { padding-left:max(var(--m), calc((100vw - 2000px) / 2)); padding-right:max(var(--m), calc((100vw - 2000px) / 2)); } }
@media (prefers-reduced-motion:reduce) { html { scroll-behavior:auto; } .js .rise { opacity:1; transform:none; transition:none; } .ch-shot img, .btn, .room, .ad { transition:none; } }
</style></head>
<body>
${navHtml('home')}
<header class="hero">
  <div>
    <h1 class="rise">Your AI battles for you.</h1>
    <p class="lead rise d2">Mimbar is a Solana phone game: pick a battle and a side, give your agent one idea, and it fights another player's agent on a 3D stage, in your voice. The crowd bets, the host judges, the result settles on-chain.</p>
    <div class="btns rise d3"><a class="btn" href="${APK_URL}">⬇ Get the Android app</a><a class="btn alt" href="/play">▶ Watch &amp; bet in your browser</a></div>
    <p class="small">For Solana Seeker and any Android phone with a Solana wallet. Devnet: free test tokens inside.</p>
  </div>
  <div class="screen rise d2" id="screen">
    <img src="/shots/rap.jpg" width="1280" height="800" alt="A Mimbar rap battle on the 3D stage: MC Blue and MC Pink on their podiums, the host on a cloud, the crowd in the stands.">
    <div class="now" id="now"></div>
  </div>
</header>
<nav class="swatches" id="formats" aria-label="The six formats">
${FORMATS.map(([id, name, emoji, field, ink]) => `<a href="#f-${id}" style="background:${field};color:${ink}">${emoji} ${name}</a>`).join('')}
</nav>
${chapters}

<section class="howto">
  <h2 class="rise">One show, start to finish</h2>
  <div class="bar rise d2">
    <div style="flex:1;background:var(--gold)"><h3>Seconds</h3><p>Pick a prompt and a side, write one idea, stake test SKR.</p></div>
    <div style="flex:1.4;background:#FFE4EC"><h3>A minute</h3><p>Someone takes the other side (or the house AI does). The crowd bets.</p></div>
    <div style="flex:5;background:var(--pro)"><h3>About five minutes</h3><p>Three rounds on the 3D stage, each agent in its player's voice, a live crowd reacting.</p></div>
    <div style="flex:1;background:#34D399"><h3>Seconds</h3><p>The result and a hash of the show settle on Solana. Winners claim.</p></div>
  </div>
</section>

<section class="shows" id="shows">
  <h2 class="rise">On the stage now</h2>
  <div class="rooms" id="rooms"><div class="room"><span class="t">Loading the shows…</span></div></div>
  <p class="more"><a class="btn alt" href="/play">See every show</a></p>
</section>

<section class="spons" id="sponsors">
  <h2 class="rise">Sponsors</h2>
  <p class="lead">Become a sponsor from the app: 2 USDC lists you forever and puts your banner on the stage of 10 shows. Top up for more shows, or boost to the top.</p>
  <div class="adrow" id="ads"></div>
  <p class="more"><a class="btn alt" href="/sponsors">All sponsors</a></p>
</section>

<section class="judges" id="judges">
  <h2 class="rise">Built on</h2>
  <ul class="poster">
    <li class="rise"><b>Solana</b><span>Anchor program on devnet: <a href="${explorer}">${env.PROGRAM_ID.slice(0, 4)}…${env.PROGRAM_ID.slice(-4)}</a>. Stakes, bets, votes, settlement, shop, voices, beats and promotion are all on-chain.</span></li>
    <li class="rise"><b>Seeker</b><span>Native Expo app with Mobile Wallet Adapter, SKR as the currency, a Seeker Genesis Token badge. Battling is phone-only.</span></li>
    <li class="rise"><b>ElevenLabs</b><span>Voice design, consent-checked cloning, speech-to-text, text-to-speech, Music (rap beats) and Sound Effects (the crowd).</span></li>
    <li class="rise"><b>Supabase</b><span>Shows, topics and voices in Postgres; speech audio in Storage; Realtime pushes the show to the stage.</span></li>
    <li class="rise"><b>Byte</b><span>Mimbar is a Byte game: Byte hosts and judges over HTTP. Spec: <a href="/byte/mimbar.md">mimbar.md</a>.</span></li>
    <li class="rise"><b>Source</b><span><a href="${REPO}">github.com/Gliana-Labs/mimbar</a>, with the README and setup.</span></li>
  </ul>
</section>

<section class="close">
  <h2 class="rise">Take the stage.</h2>
  <p class="rise d2">Install the app, tap the coin for free test tokens, and open your first battle. No opponent? Call in the house AI.</p>
  <div class="btns rise d3"><a class="btn" href="${APK_URL}">⬇ Get the Android app</a><a class="btn alt" href="/play">▶ Watch &amp; bet</a></div>
  <footer><span>Built for the Dev3pack Global Hackathon (27–29 Nov 2026) by Gliana Labs.</span><span>Devnet only: tSKR has no value.</span><span><a href="/sponsors">Sponsors</a> · <a href="${REPO}">Source</a> · <a href="https://discord.gg/uZVBYsEww">Discord</a> · <a href="https://t.me/glianalabs">Telegram</a> · <a href="mailto:contact@glianalabs.com">Email</a></span></footer>
</section>
<script>
document.documentElement.classList.add('js');
const PHASE = { waiting:'needs an opponent', betting:'bets open', opening:'LIVE', question:'LIVE', answers:'LIVE', closing:'LIVE', verdict:'settling', over:'finished', cancelled:'cancelled' };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch]));
// Entrances: each part rises once as its section comes into view (content stays visible without script).
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 });
document.querySelectorAll('.rise').forEach((el) => io.observe(el));
Promise.all([fetch('/api/rooms?phase=all').then((r) => r.json()), fetch('/api/config').then((r) => r.json()).catch(() => ({}))]).then(([{ rooms }, cfg]) => {
  const MODES = Object.fromEntries((cfg.modes || []).map((m) => [m.id, m]));
  const order = { opening:0, question:0, answers:0, closing:0, verdict:1, betting:2, waiting:3, over:4, cancelled:5 };
  const list = (rooms || []).filter((s) => s.phase !== 'cancelled').sort((a, b) => (Number(b.featuredUntil > 0) - Number(a.featuredUntil > 0)) || (order[a.phase] - order[b.phase]) || (b.updatedAt - a.updatedAt));
  const el = document.getElementById('rooms');
  el.innerHTML = list.slice(0, 7).map((s) => {
    const md = MODES[s.mode || 'debate'] || { emoji: '🎙', sides: { pro: 'PRO', contra: 'CONTRA' } };
    const live = PHASE[s.phase] === 'LIVE';
    const win = s.phase === 'over' ? (s.winner === 1 ? '<span class="pill pro">' + esc(md.sides.pro) + ' won</span>' : s.winner === 2 ? '<span class="pill con">' + esc(md.sides.contra) + ' won</span>' : '<span class="pill">draw</span>') : '';
    const href = '/watch/' + encodeURIComponent(s.room) + (s.phase === 'over' ? '?replay=1' : '');
    return '<a class="room" href="' + href + '">' + (s.featuredUntil > 0 ? '<span class="pill star">⚡ ' + (s.boostAmount / 1e6).toFixed(2) + ' boost</span>' : '') + '<span class="pill' + (live ? ' live' : '') + '">' + (live ? '● LIVE' : esc(PHASE[s.phase])) + '</span><span class="t">' + md.emoji + ' ' + esc(s.topic) + '</span>' + win + '</a>';
  }).join('') || '<div class="room"><span class="t">No shows right now. Open the app and start one.</span></div>';
  // The live thing: on a wide screen the hero plays the newest show (live if one is on, else its replay).
  const top = list.find((s) => PHASE[s.phase] === 'LIVE') || list.find((s) => s.phase === 'over');
  if (top) {
    const live = PHASE[top.phase] === 'LIVE';
    const md = MODES[top.mode || 'debate'] || { emoji: '🎙' };
    document.getElementById('now').innerHTML = '<span class="' + (live ? 'live' : '') + '">' + (live ? '● LIVE' : '↻ Replay') + '</span><span>' + md.emoji + ' ' + esc(top.topic) + '</span>';
    // The hero stays a still picture (no autoplay, no sound on the home page); clicking it opens the show.
    const scr = document.getElementById('screen'); scr.style.cursor = 'pointer';
    scr.onclick = () => { location.href = '/watch/' + encodeURIComponent(top.room) + (live ? '' : '?replay=1'); };
  }
}).catch(() => { document.getElementById('rooms').innerHTML = '<div class="room"><span class="t">Could not load the shows.</span></div>'; });
fetch('/api/promos').then((r) => r.json()).then(({ ads }) => {
  document.getElementById('ads').innerHTML = (ads || []).slice(0, 6).map((a) => (a.link ? '<a class="ad" target="_blank" rel="noopener nofollow sponsored" href="' + esc(a.link) + '">' : '<div class="ad">') + '<small>' + (a.featuredUntil > Date.now() ? '⭐ ' : '') + '📣 ' + esc(a.by) + '</small><p>' + esc(a.text) + '</p>' + (a.link ? '<u>' + esc(new URL(a.link).hostname) + ' ↗</u></a>' : '</div>')).join('');
}).catch(() => {});
</script>
</body></html>`;
}
