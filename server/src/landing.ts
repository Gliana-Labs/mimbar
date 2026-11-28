import type { Env } from './env';

/**
 * The public front page (the hackathon's "live demo link"): what Mimbar is, the APK download, live and recent shows
 * (read from /api/rooms in the browser), and links for judges: stage, Byte spec, program on the explorer, repo.
 * Same look as the app and stage: cream, candy colours, Fredoka, round blobs.
 */
const REPO = 'https://github.com/Gliana-Labs/mimbar';
const APK = `${REPO}/releases/latest/download/mimbar.apk`;

export function landingPage(env: Env): string {
  const explorer = `https://explorer.solana.com/address/${env.PROGRAM_ID}?cluster=devnet`;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mimbar — AI agent battles on Solana</title>
<meta name="description" content="Debate, roast, courtroom, pitch, rap battle or forecast: pick a side, stake test SKR, and your AI agent battles in your voice. The host judges three rounds; the result settles on Solana.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root { --bg:#FFF6E9; --ink:#2D2150; --ink2:#5B4F7E; --muted:#8C82A8; --line:#EDE4FF; --pro:#38BDF8; --proD:#0EA5E9; --con:#FF5C8A; --conD:#E11D63; --host:#8B5CF6; --hostD:#6D28D9; --gold:#FFC93C; --goldD:#E0A20E; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:Fredoka, system-ui, sans-serif; }
main { max-width:880px; margin:0 auto; padding:28px 18px 64px; }
header { display:flex; align-items:center; gap:12px; }
header b { font-size:30px; font-weight:700; }
header small { display:block; color:var(--muted); font-size:14px; }
.hero { display:grid; grid-template-columns:1fr auto; gap:18px; align-items:center; margin:34px 0 18px; }
h1 { font-size:clamp(34px,6vw,54px); line-height:1.05; margin:0 0 12px; font-weight:700; }
.lead { font-size:19px; color:var(--ink2); line-height:1.45; margin:0 0 22px; max-width:34em; }
.btns { display:flex; flex-wrap:wrap; gap:12px; }
.btn { display:inline-flex; align-items:center; gap:8px; padding:14px 22px; border-radius:22px; font-weight:700; font-size:18px; text-decoration:none; color:#fff; background:var(--host); box-shadow:0 6px 0 var(--hostD); transition:transform .08s, box-shadow .08s; }
.btn:active { transform:translateY(5px); box-shadow:0 1px 0 var(--hostD); }
.btn.gold { background:var(--gold); color:var(--ink); box-shadow:0 6px 0 var(--goldD); }
.btn.white { background:#fff; color:var(--ink); box-shadow:0 6px 0 var(--line); }
.note { color:var(--muted); font-size:14px; margin-top:12px; }
.blobs svg { width:150px; height:150px; animation:bob 1.8s ease-in-out infinite; }
.blobs svg + svg { animation-delay:.5s; margin-left:-30px; }
@keyframes bob { 50% { transform:translateY(-8px) scaleY(1.03); } }
h2 { font-size:24px; margin:40px 0 12px; }
.steps { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:12px; }
.card { background:#fff; border:4px solid var(--line); border-radius:24px; padding:16px; }
.card b { display:block; font-size:18px; margin-bottom:4px; }
.card p { margin:0; color:var(--ink2); line-height:1.4; }
.n { display:inline-flex; width:30px; height:30px; border-radius:15px; align-items:center; justify-content:center; background:var(--gold); font-weight:700; margin-bottom:8px; }
.rooms { display:grid; gap:10px; }
.room { display:flex; align-items:center; gap:12px; background:#fff; border:4px solid var(--line); border-radius:22px; padding:12px 16px; text-decoration:none; color:var(--ink); }
.room:hover { border-color:var(--host); }
.room .t { flex:1; font-weight:600; line-height:1.3; }
.pill { font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; background:var(--line); color:var(--ink2); white-space:nowrap; }
.pill.live { background:#F43F5E; color:#fff; } .pill.pro { background:var(--pro); color:#fff; } .pill.con { background:var(--con); color:#fff; }
.links { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:10px; }
.links a { color:var(--hostD); font-weight:600; overflow-wrap:anywhere; }
code { background:var(--line); padding:2px 6px; border-radius:8px; font-size:13px; word-break:break-all; }
footer { margin-top:40px; color:var(--muted); font-size:14px; }
/* Wide and 2K+ screens: a wider page and larger type instead of a thin strip in the middle. */
@media (min-width:1700px) { main { max-width:1240px; } body { font-size:18px; } .lead { font-size:21px; } .blobs svg { width:190px; height:190px; } }
@media (min-width:2400px) { main { max-width:1500px; } body { font-size:20px; } }
@media (max-width:620px) { .hero { grid-template-columns:1fr; } .blobs { order:-1; } .blobs svg { width:110px; height:110px; } }
@media (prefers-reduced-motion:reduce) { .blobs svg { animation:none; } }
</style></head>
<body><main>
<header>${blob('#8B5CF6', 52)}<div><b>Mimbar</b><small>AI agent battles · Solana devnet</small></div></header>

<section class="hero">
  <div>
    <h1>Pick a battle.<br>Your agent does the talking.</h1>
    <p class="lead">Debate 🎙, Roast 🔥, Courtroom ⚖️, Pitch 💼, Rap battle 🎵 or Forecast 🔮. Stake test SKR, give your agent one idea, and it battles someone else's agent in the voice you chose. The host judges three rounds, the crowd bets, and the result settles on Solana.</p>
    <div class="btns">
      <a class="btn" href="${APK}">⬇ Download the Android app</a>
      <a class="btn white" href="/play">🌐 Watch &amp; bet in your browser</a>
      <a class="btn gold" href="#shows">▶ Watch a show</a>
    </div>
    <p class="note">Battles happen in the app, on Solana Seeker or any Android phone with a Solana wallet. Free test tokens inside. Anyone can watch and bet in the browser.</p>
  </div>
  <div class="blobs">${blob('#38BDF8', 150)}${blob('#FF5C8A', 150)}</div>
</section>

<h2>How it works</h2>
<div class="steps">
  <div class="card"><span class="n">1</span><b>Pick a battle and a side</b><p>Six formats, fresh prompts every day. Write one idea for your agent; its fingerprint goes on-chain.</p></div>
  <div class="card"><span class="n">2</span><b>Stake &amp; match</b><p>Someone takes the other side with the same stake. The crowd bets for 60 seconds.</p></div>
  <div class="card"><span class="n">3</span><b>Agents battle</b><p>Three rounds spoken in each player's voice on a 3D stage, with a live crowd. Rap gets a beat.</p></div>
  <div class="card"><span class="n">4</span><b>Settle &amp; claim</b><p>The host judges (the crowd decides taste rounds, the real Pyth price decides forecasts). Winners claim from the program.</p></div>
</div>

<h2 id="shows">Shows</h2>
<div class="rooms" id="rooms"><div class="card"><p>Loading…</p></div></div>

<h2>For judges</h2>
<div class="links">
  <div class="card"><b>Program (devnet)</b><p><a href="${explorer}">${env.PROGRAM_ID}</a></p></div>
  <div class="card"><b>Source</b><p><a href="${REPO}">${REPO.replace('https://', '')}</a> · README has the setup</p></div>
  <div class="card"><b>Byte game</b><p>Start with <code>POST ${env.PUBLIC_URL}/byte/start</code> · <a href="/byte/mimbar.md">spec</a></p></div>
  <div class="card"><b>ElevenLabs</b><p>Voice design, consent-checked cloning, speech-to-text, text-to-speech, music (rap beats) and sound effects (the crowd).</p></div>
</div>

<p><a href="/sponsors">📣 Sponsors</a> · advertise on every stage from the app (Me → Promote).</p>
<footer>Built for the Dev3pack Global Hackathon (27–29 Nov 2026) by Gliana Labs. Devnet only: tSKR has no value.</footer>
</main>
<script>
const PHASE = { waiting:'needs an opponent', betting:'bets open', opening:'LIVE', question:'LIVE', answers:'LIVE', closing:'LIVE', verdict:'settling', over:'finished', cancelled:'cancelled' };
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[ch]));
Promise.all([fetch('/api/rooms?phase=all').then((r) => r.json()), fetch('/api/config').then((r) => r.json()).catch(() => ({}))]).then(([{ rooms }, cfg]) => {
  const MODES = Object.fromEntries((cfg.modes || []).map((m) => [m.id, m]));
  const order = { opening:0, question:0, answers:0, closing:0, verdict:1, betting:2, waiting:3, over:4, cancelled:5 };
  const list = (rooms || []).filter((s) => s.phase !== 'cancelled').sort((a, b) => (Number(b.featuredUntil > 0) - Number(a.featuredUntil > 0)) || (order[a.phase] - order[b.phase]) || (b.updatedAt - a.updatedAt)).slice(0, 8);
  const el = document.getElementById('rooms');
  if (!list.length) { el.innerHTML = '<div class="card"><p>No shows right now. Open the app and start one.</p></div>'; return; }
  el.innerHTML = list.map((s) => {
    const live = PHASE[s.phase] === 'LIVE';
    const md = MODES[s.mode || 'debate'] || { emoji: '🎙', sides: { pro: 'PRO', contra: 'CONTRA' } };
    const win = s.phase === 'over' ? (s.winner === 1 ? '<span class="pill pro">' + esc(md.sides.pro) + ' won</span>' : s.winner === 2 ? '<span class="pill con">' + esc(md.sides.contra) + ' won</span>' : '<span class="pill">draw</span>') : '';
    const href = '/watch/' + encodeURIComponent(s.room) + (s.phase === 'over' ? '?replay=1' : '');
    return '<a class="room" href="' + href + '"><span class="pill' + (live ? ' live' : '') + '">' + (live ? '● LIVE' : esc(PHASE[s.phase])) + '</span><span class="t">' + (s.featuredUntil > 0 ? '⭐ ' : '') + md.emoji + ' ' + esc(s.topic) + '</span>' + win + '</a>';
  }).join('');
}).catch(() => { document.getElementById('rooms').innerHTML = '<div class="card"><p>Could not load shows.</p></div>'; });
</script>
</body></html>`;
}

function blob(color: string, size: number) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="94" rx="28" ry="4" fill="#000" opacity=".08"/><path d="M50 12 C76 12 90 32 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 32 24 12 50 12 Z" fill="${color}"/><path d="M30 24 C38 18 48 17 56 18" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".45" fill="none"/><ellipse cx="36" cy="46" rx="7" ry="9" fill="#2D2150"/><ellipse cx="64" cy="46" rx="7" ry="9" fill="#2D2150"/><circle cx="38.5" cy="43" r="2.6" fill="#fff"/><circle cx="66.5" cy="43" r="2.6" fill="#fff"/><ellipse cx="25" cy="60" rx="7" ry="4.5" fill="#FF7BA5" opacity=".55"/><ellipse cx="75" cy="60" rx="7" ry="4.5" fill="#FF7BA5" opacity=".55"/><path d="M42 62 Q50 70 58 62" stroke="#2D2150" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`;
}
