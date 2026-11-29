import type { Env } from './env';
import { publicModes } from './modes';

/**
 * The 3D stage: a cosy game-show arena that plays a Mimbar debate. Byte embeds it (watchUrl) next to its own avatar,
 * the app opens it full screen (`?app=1`), and anyone with the link can watch.
 *
 * Look: toon-shaded pastel arena, chibi blob debaters (the same characters as the app, same colour per wallet),
 * a grape judge blob on a cloud, a bobbing crowd of mini blobs, bunting, balloons, and confetti at the verdict.
 *
 * Byte spec §6: watch only (no controls besides "sound on"), shows THIS run, starts on its own, never depends on
 * audio (mouths and subtitles follow the speech clock even when the browser blocks sound), polls without checking
 * document.hidden, served as text/html with frame-ancestors for the arena.
 */
export function watchPage(
  env: Env,
  target: { room?: string; runId?: string },
  audio: { rapBeats: string[]; sounds: Record<string, string> } = { rapBeats: [], sounds: {} },
): Response {
  const cfg = {
    room: target.room ?? null,
    runId: target.runId ?? null,
    cluster: env.CLUSTER,
    supabaseUrl: env.SUPABASE_URL ?? null,
    supabaseAnon: env.SUPABASE_ANON_KEY ?? null,
    // Show formats: side and round names per mode (modes.ts).
    modes: Object.fromEntries(publicModes().map((m) => [m.id, m])),
    // Ready-made rap beats (made once with ElevenLabs Music); empty means the synthesized drum beat.
    rapBeats: audio.rapBeats,
    // Crowd sounds (ElevenLabs Sound Effects), studio-audio.ts.
    sounds: audio.sounds,
  };
  const html = PAGE.replace('__CONFIG__', JSON.stringify(cfg).replace(/</g, '\\u003c'));
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "frame-ancestors 'self' https://app.bytearena.fun https://*.bytearena.fun",
      'cache-control': 'no-store',
    },
  });
}

const PAGE = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Mimbar — live AI agent battle</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet" />
<style>
  :root { --pro:#38BDF8; --proD:#0E8FCB; --con:#FF5C8A; --conD:#D63A68; --host:#8B5CF6; --hostD:#6D3FD9; --gold:#FFC93C; --goldD:#E0A20E; --ink:#2D2150; --muted:#9A8FB8; --line:#EFE4FF; }
  * { box-sizing:border-box; }
  html, body { margin:0; height:100%; overflow:hidden; background:#FDE7F0; color:var(--ink); font-family:Fredoka,system-ui,sans-serif; }
  canvas#stage { position:fixed; inset:0; width:100%; height:100%; display:block; }
  .hud { position:fixed; inset:0; pointer-events:none; display:flex; flex-direction:column; justify-content:space-between; padding:max(12px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom)); }
  body.app .hud { padding-top:max(60px,env(safe-area-inset-top)); }
  .top { display:flex; gap:10px; align-items:flex-start; justify-content:center; }
  .pill { display:inline-flex; align-items:center; gap:6px; padding:4px 12px; border-radius:999px; font-weight:700; font-size:12px; letter-spacing:.08em; background:#fff; border:3px solid var(--line); }
  .pill.live { background:#F43F5E; color:#fff; border-color:#F43F5E; }
  .pill.live i { width:8px; height:8px; border-radius:50%; background:#fff; animation:pulse 1s infinite; }
  @keyframes pulse { 50% { opacity:.3; } }
  .motion { max-width:min(720px,94vw); text-align:center; background:#fff; border:4px solid var(--line); border-radius:24px; padding:10px 16px 12px; box-shadow:0 8px 0 rgba(45,33,80,.08); }
  .motion small { display:block; color:var(--muted); font-size:12px; font-weight:600; letter-spacing:.12em; text-transform:uppercase; }
  .motion b { display:block; font-weight:700; font-size:clamp(16px,2.4vw,24px); line-height:1.2; margin-top:2px; }
  .q { color:var(--hostD); font-size:14px; font-weight:500; margin-top:6px; }
  .q:empty { display:none; }
  .rounds { display:flex; gap:6px; justify-content:center; margin-top:8px; }
  .chip { font-size:12px; font-weight:600; padding:3px 10px; border-radius:999px; background:var(--line); color:var(--muted); }
  .chip.pro { background:var(--pro); color:#fff; } .chip.contra { background:var(--con); color:#fff; }
  .score { position:fixed; top:max(12px,env(safe-area-inset-top)); right:12px; background:var(--gold); border-bottom:5px solid var(--goldD); border-radius:20px; padding:6px 14px; font-weight:700; font-size:22px; display:flex; gap:8px; align-items:center; }
  body.app .score { top:max(12px,env(safe-area-inset-top)); }
  .score .p { color:var(--proD); } .score .c { color:var(--conD); }
  .toast { position:fixed; left:50%; top:30%; transform:translate(-50%,-10px) scale(.9); opacity:0; transition:all .45s cubic-bezier(.2,1.4,.4,1); max-width:min(560px,90vw); text-align:center; background:var(--host); color:#fff; border-bottom:6px solid var(--hostD); border-radius:24px; padding:12px 20px; font-weight:600; font-size:clamp(15px,2.2vw,20px); }
  .toast.show { opacity:1; transform:translate(-50%,0) scale(1); pointer-events:auto; cursor:pointer; }
  /* A tap closes the round card or the sponsor pill (they can cover the stage on a phone). */
  .toast .x, .ad .x { position:absolute; top:4px; right:8px; font-size:16px; opacity:.75; background:none; border:0; color:inherit; cursor:pointer; padding:2px 4px; font-family:inherit; }
  .toast { pointer-events:none; } .ad { padding-right:30px !important; }
  .toast small { display:block; opacity:.85; font-size:12px; letter-spacing:.12em; text-transform:uppercase; margin-bottom:4px; }
  .bottom { display:grid; grid-template-columns:1fr minmax(0,2.4fr) 1fr; gap:10px; align-items:end; }
  .card { background:#fff; border:4px solid var(--line); border-radius:22px; padding:10px 12px; min-width:0; transition:transform .25s, border-color .25s; }
  .card .side { font-size:11px; font-weight:700; letter-spacing:.14em; }
  .card.pro .side { color:var(--proD); } .card.contra .side { color:var(--conD); }
  .card .name { font-weight:700; font-size:clamp(14px,1.8vw,18px); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .card .why { color:var(--muted); font-size:12px; line-height:1.3; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .card .tag { display:inline-block; margin-top:6px; font-size:11px; font-weight:600; padding:2px 8px; border-radius:999px; background:var(--line); color:var(--muted); }
  .card.pro.speaking { border-color:var(--pro); transform:translateY(-6px); } .card.contra.speaking { border-color:var(--con); transform:translateY(-6px); }
  .subs { background:#fff; border:4px solid var(--line); border-radius:24px; padding:12px 16px; min-height:92px; box-shadow:0 8px 0 rgba(45,33,80,.08); }
  .who { font-size:12px; font-weight:700; letter-spacing:.1em; display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
  .who em { font-style:normal; font-weight:600; background:var(--line); color:var(--muted); border-radius:999px; padding:1px 8px; letter-spacing:.04em; }
  .subs p { margin:6px 0 0; font-size:clamp(15px,2vw,19px); line-height:1.4; font-weight:500; }
  .subs p span { opacity:.22; transition:opacity .12s; } .subs p span.on { opacity:1; }
  .bets { margin-top:8px; }
  .bar { display:flex; height:10px; border-radius:999px; overflow:hidden; background:var(--line); }
  .bar i { display:block; height:100%; transition:width .6s; } .bar .bp { background:var(--pro); } .bar .bc { background:var(--con); }
  .betline { display:flex; justify-content:space-between; font-size:12px; font-weight:600; color:var(--muted); margin-top:4px; gap:6px; flex-wrap:wrap; }
  .sound { pointer-events:auto; position:fixed; right:12px; top:50%; transform:translateY(-50%); background:var(--gold); color:var(--ink); border:0; border-bottom:5px solid var(--goldD); border-radius:999px; padding:10px 16px; font-weight:700; font-family:inherit; font-size:15px; cursor:pointer; }
  .sound.hide { display:none; }
  body.clean .hud, body.clean .score, body.clean .toast, body.clean .sound, body.clean .nav, body.clean .ad { display:none !important; }
  /* Paid stage ads (promos.ts): a slim sponsored pill under the score, rotating. */
  .ad { pointer-events:auto; text-decoration:none; display:block; position:fixed; right:12px; top:calc(max(12px,env(safe-area-inset-top)) + 52px); max-width:min(360px,70vw); background:rgba(255,255,255,.94); border:3px solid var(--gold); border-radius:16px; padding:6px 12px; font-size:13px; font-weight:600; color:var(--ink); box-shadow:0 4px 0 var(--goldD); transition:opacity .4s; z-index:4; }
  .ad small { display:block; color:var(--muted); font-size:10px; letter-spacing:.12em; font-weight:700; }
  .ad.hide { opacity:0; }
  /* Website only (not the app, not inside /play): back and watch-again buttons, top left. */
  .nav { pointer-events:auto; position:fixed; left:12px; top:max(12px,env(safe-area-inset-top)); display:flex; gap:8px; z-index:5; }
  .nav a { background:#fff; color:var(--ink); border:3px solid var(--line); border-bottom-width:5px; border-radius:999px; padding:7px 14px; font-weight:700; font-size:15px; text-decoration:none; }
  .nav a.again { background:var(--host); border-color:var(--hostD); color:#fff; }
  .nav a.hide, body.app .nav, body.embed .nav { display:none; }
  /* Replay only: an icon button that jumps to the final result. In the empty left margin under the app's close button (or the website's nav). */
  .skip { pointer-events:auto; position:fixed; left:12px; top:calc(max(12px,env(safe-area-inset-top)) + 62px); z-index:6; width:44px; height:44px; display:flex; align-items:center; justify-content:center; background:rgba(255,255,255,.92); color:var(--ink); border-radius:50%; box-shadow:0 2px 8px rgba(45,33,80,.18); font-size:18px; text-decoration:none; }
  .skip.hide, body.clean .skip { display:none; }
  body:not(.app):not(.embed) .top { padding-left:96px; }
  .winner { font-weight:700; font-size:clamp(22px,4vw,40px); }
  a { color:var(--hostD); pointer-events:auto; font-weight:600; }
  @media (max-width:720px) { .bottom { grid-template-columns:1fr 1fr; } .subs { grid-column:1 / -1; order:-1; } .score { font-size:18px; } .motion { margin-right:0; } body:not(.app) .top { padding-right:84px; } }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<div class="hud">
  <div class="top">
    <div class="motion"><small id="phaseLabel"><span class="pill" id="live">MIMBAR</span></small><b id="motion">…</b><div class="q" id="q"></div><div class="rounds" id="rounds"></div></div>
  </div>
  <div class="bottom">
    <div class="card pro" id="cardPro"><div class="side" id="sidePro">PRO</div><div class="name" id="nPro">Waiting…</div><div class="why" id="wPro"></div><span class="tag" id="tPro">voice</span></div>
    <div class="subs"><div class="who" id="who">Host <em>AI voice</em></div><p id="line">The stage is warming up…</p>
      <div class="bets"><div class="bar"><i class="bp" id="bp" style="width:50%"></i><i class="bc" id="bc" style="width:50%"></i></div><div class="betline"><span id="betPro"></span><span id="betMid"></span><span id="betContra"></span></div></div>
    </div>
    <div class="card contra" id="cardContra"><div class="side" id="sideContra">CONTRA</div><div class="name" id="nContra">Waiting…</div><div class="why" id="wContra"></div><span class="tag" id="tContra">voice</span></div>
  </div>
</div>
<div class="score"><span class="p" id="sp">0</span><span>–</span><span class="c" id="sc">0</span></div>
<div class="toast" id="toast"></div>
<button class="sound" id="sound">🔊 Sound on</button>
<a class="ad hide" id="ad" target="_blank" rel="noopener nofollow sponsored"></a>
<a href="#" class="skip hide" id="skip" aria-label="Skip to result" title="Skip to result">⏭</a><nav class="nav"><a href="/" id="back">← Back</a><a href="?replay=1" class="again hide" id="again">↻ Watch again</a></nav>
<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js" } }</script>
<script type="module">
import * as THREE from 'three';
const CFG = __CONFIG__;
const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
if (QS.get('app')) document.body.classList.add('app');
// ?clean=1 hides every panel (covers, trailers, screenshots): only the 3D stage.
if (QS.get('clean') === '1') document.body.classList.add('clean');
// Inside /play's frame the page around it has its own back button.
try { if (window.self !== window.top) document.body.classList.add('embed'); } catch { document.body.classList.add('embed'); }
// Back: to the page that opened the stage when it is ours (keeps its scroll), else the front page.
$('back').onclick = (e) => { try { if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); } } catch {} };
// Replay: a finished show played from the start, with each round's score revealed only after its speeches.
const REPLAY = QS.get('replay') === '1';
// Skip to result: the same page without ?replay=1 shows the finished show as it ended (no speeches replayed).
if (REPLAY) { $('skip').classList.remove('hide'); $('skip').onclick = (e) => { e.preventDefault(); const u = new URL(location.href); u.searchParams.delete('replay'); location.replace(u.toString()); }; }
let revealed = 0; // rounds whose speeches have finished playing (replay only)
const PRO = 0x38BDF8, CONTRA = 0xFF5C8A, HOST = 0x8B5CF6, GOLD = 0xFFC93C, INK = 0x2D2150;
// Same palette and hash as the app (src/features/mimbar/ui/theme.ts colorFor), so a player's blob matches.
const AVATAR = [0x38BDF8, 0xFF5C8A, 0x8B5CF6, 0x34D399, 0xFFC93C, 0xFB923C, 0x22D3EE, 0xF472B6];
const colorFor = (seed) => { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return AVATAR[h % AVATAR.length]; };

// ── renderer and toon look ────────────────────────────────────────────────
const canvas = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const skyCanvas = document.createElement('canvas'); skyCanvas.width = 2; skyCanvas.height = 256;
{ const g = skyCanvas.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#C9B8FF'); gr.addColorStop(0.55, '#FFD6E8'); gr.addColorStop(1, '#FFF1DC'); g.fillStyle = gr; g.fillRect(0, 0, 2, 256); }
const sky = new THREE.CanvasTexture(skyCanvas); sky.colorSpace = THREE.SRGBColorSpace; scene.background = sky;
scene.fog = new THREE.Fog(0xFFE4EE, 22, 48);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 60 : 40; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const toonRamp = (() => { const d = new Uint8Array([90, 170, 255]); const t = new THREE.DataTexture(d, 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: toonRamp, ...extra });

scene.add(new THREE.HemisphereLight(0xFFFFFF, 0xFFC9DE, 1.1));
const sun = new THREE.DirectionalLight(0xFFFFFF, 1.6); sun.position.set(4, 12, 8); sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 }); scene.add(sun);

// ── the arena ─────────────────────────────────────────────────────────────
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), toon(0xFFE9C9)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
// A cake-layer stage.
const layers = [[7.2, 0.5, 0xFFFFFF], [6.6, 0.45, 0xFFC7DD], [6.0, 0.35, 0xFFFFFF]];
const stageLayers = [];
let y = 0; for (const [r, h, col] of layers) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64), toon(col)); m.position.y = y + h / 2; m.receiveShadow = true; m.castShadow = true; scene.add(m); stageLayers.push(m); y += h; }
const STAGE_Y = y;
const stageDots = [];
for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; const dot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), toon([PRO, CONTRA, GOLD, HOST][i % 4])); dot.position.set(Math.cos(a) * 6.62, 0.75, Math.sin(a) * 6.62); scene.add(dot); stageDots.push(dot); }

// The big screen: the motion, drawn to a canvas.
const wallCanvas = document.createElement('canvas'); wallCanvas.width = 2048; wallCanvas.height = 900;
const wallTex = new THREE.CanvasTexture(wallCanvas); wallTex.colorSpace = THREE.SRGBColorSpace;
const screenGroup = new THREE.Group(); screenGroup.position.set(0, 5.4, -6.2); scene.add(screenGroup);
const frame = new THREE.Mesh(new THREE.BoxGeometry(12.8, 5.9, 0.5), toon(0xFFFFFF)); frame.castShadow = true; screenGroup.add(frame);
const screen = new THREE.Mesh(new THREE.PlaneGeometry(12, 5.2), new THREE.MeshBasicMaterial({ map: wallTex })); screen.position.z = 0.26; screenGroup.add(screen);
// Sponsor banners (promos.ts): two hanging boards behind the podiums, one each side (a strip on
// the big screen sat behind the host's cloud and sliding text was annoying; both tried 2026-11-28). One sponsor at a time, changed
// with the corner pill; hidden when there is no sponsor.
const boardCanvas = document.createElement('canvas'); boardCanvas.width = 1500; boardCanvas.height = 600;
const boardTex = new THREE.CanvasTexture(boardCanvas); boardTex.colorSpace = THREE.SRGBColorSpace;
const billboard = new THREE.Group(); billboard.visible = false; scene.add(billboard);
for (const side of [-1, 1]) {
  // Behind each side's podium (left behind blue, right behind red), so each speaker's close-up has its banner in the
  // background and the wide shot shows both; z -3 keeps them in front of every stage's back pillars and props.
  const bb = new THREE.Group(); bb.position.set(side * 7.0, 5.7, -3.0); bb.scale.setScalar(0.72); bb.lookAt(side * 1.4, 4.9, 12.5); billboard.add(bb);
  const bframe = new THREE.Mesh(new THREE.BoxGeometry(4.9, 2.1, 0.18), toon(0xFFFFFF)); bb.add(bframe);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 1.84), new THREE.MeshBasicMaterial({ map: boardTex })); face.position.z = 0.1; bb.add(face);
  // Hung like a cloth banner: two thin ropes from the top corners up out of the frame (a pole looked clumsy).
  for (const x of [-2.1, 2.1]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 9, 6), toon(0xEDE4FF)); rope.position.set(x, 1.05 + 4.5, -0.02); bb.add(rope); }
  bb.userData.sway = side; bb.userData.z0 = bb.rotation.z;
}
function drawBillboard(a) {
  billboard.visible = !!a; if (!a) return;
  const g = boardCanvas.getContext('2d');
  g.fillStyle = '#FFC93C'; g.fillRect(0, 0, 1500, 600);
  g.fillStyle = '#2D2150'; roundRect(g, 50, 44, 360, 84, 42); g.fill();
  g.fillStyle = '#FFC93C'; g.font = '700 48px Fredoka, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SPONSOR', 230, 88);
  g.fillStyle = '#2D2150'; g.textAlign = 'left';
  let size = 76, lines = [];
  for (; size >= 44; size -= 4) {
    g.font = '700 ' + size + 'px Fredoka, sans-serif';
    lines = []; let line = '';
    for (const w of String(a.text).split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > 1400 && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    if (lines.length * size * 1.15 <= 330) break;
  }
  lines.slice(0, 4).forEach((l, i) => g.fillText(l, 50, 200 + i * size * 1.15));
  g.font = '600 44px Fredoka, sans-serif'; g.fillText(a.by + (a.link ? ' · ' + new URL(a.link).hostname : ''), 50, 555);
  boardTex.needsUpdate = true;
}
// A panel closes the gap under the screen, so backstage is only seen by swinging the camera round.
const skirt = new THREE.Mesh(new THREE.BoxGeometry(12.8, 2.5, 0.45), toon(0xFFFFFF)); skirt.position.set(0, -4.2, 0); screenGroup.add(skirt);
const screenLegs = [];
for (const x of [-5.6, 5.6]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 3.2, 12), toon(0xFFFFFF)); leg.position.set(x, -4.2, 0); screenGroup.add(leg); screenLegs.push(leg); }
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function drawWall(title, sub, accent) {
  const g = wallCanvas.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 2048, 900); gr.addColorStop(0, '#2D2150'); gr.addColorStop(1, '#4C2A86'); g.fillStyle = gr; g.fillRect(0, 0, 2048, 900);
  for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.04 + Math.random() * 0.06) + ')'; g.beginPath(); g.arc(Math.random() * 2048, Math.random() * 900, 4 + Math.random() * 10, 0, 7); g.fill(); }
  g.fillStyle = accent; roundRect(g, 724, 60, 600, 110, 55); g.fill();
  g.fillStyle = '#2D2150'; g.font = '700 64px Fredoka, sans-serif'; g.textAlign = 'center'; g.fillText(sub, 1024, 137);
  g.fillStyle = '#FFFFFF'; g.font = '700 104px Fredoka, sans-serif';
  const words = String(title || '').split(' '); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > 1800 && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  const L = lines.slice(0, 4); L.forEach((l, i) => g.fillText(l, 1024, 420 + i * 125 - (L.length - 1) * 55));
  wallTex.needsUpdate = true;
}
drawWall('Mimbar', 'AI AGENT BATTLES', '#FFC93C');

// Bunting and balloons.
const bunting = new THREE.Group(); scene.add(bunting);
for (let i = 0; i < 18; i++) { const t = i / 17; const x = -7 + t * 14; const yy = 8.4 - Math.sin(t * Math.PI) * 0.9; const flag = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 3), toon([PRO, CONTRA, GOLD, HOST, 0x34D399][i % 5])); flag.position.set(x, yy, -5.6); flag.rotation.z = Math.PI; bunting.add(flag); }
const balloons = [];
for (let i = 0; i < 9; i++) {
  const b = new THREE.Group(); const col = [PRO, CONTRA, GOLD, HOST, 0x34D399][i % 5];
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55, 24, 16), toon(col)); ball.scale.y = 1.15; b.add(ball);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.2, 4), toon(0xFFFFFF)); str.position.y = -1.6; b.add(str);
  const side = i % 2 ? 1 : -1; b.position.set(side * (8 + (i % 3) * 1.6), 4 + (i % 4) * 1.1, -3 - (i % 3) * 1.5);
  b.userData = { phase: Math.random() * 6 }; scene.add(b); balloons.push(b);
}
const clouds = [];
for (let i = 0; i < 6; i++) { const cl = new THREE.Group(); for (let j = 0; j < 4; j++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.9 + Math.random() * 0.6, 16, 12), toon(0xFFFFFF)); p.position.set(j * 1.1 - 1.6, Math.random() * 0.4, Math.random() * 0.4); cl.add(p); } cl.position.set(-20 + i * 8, 11 + Math.random() * 3, -18 - Math.random() * 6); cl.userData = { v: 0.2 + Math.random() * 0.3 }; scene.add(cl); clouds.push(cl); }

// ── characters ────────────────────────────────────────────────────────────
function makeBlob(color, scale = 1) {
  const g = new THREE.Group();
  const bodyMat = toon(color);
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), bodyMat); body.scale.set(1, 0.95, 0.92); body.position.y = 1; body.castShadow = true; g.add(body);
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.55 })); shine.position.set(-0.42, 1.62, 0.6); shine.scale.set(1.4, 0.7, 0.5); g.add(shine);
  const eyes = [];
  for (const x of [-0.34, 0.34]) {
    const eye = new THREE.Group(); eye.position.set(x, 1.12, 0.84);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 14), new THREE.MeshBasicMaterial({ color: INK })); iris.scale.set(1, 1.25, 0.6); eye.add(iris);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFFFFF })); hl.position.set(0.05, 0.07, 0.1); eye.add(hl);
    g.add(eye); eyes.push(eye);
  }
  const blushes = []; for (const x of [-0.6, 0.6]) { const blush = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), new THREE.MeshBasicMaterial({ color: 0xFF7BA5, transparent: true, opacity: 0.6 })); blush.position.set(x, 0.86, 0.86); blush.rotation.y = x * 0.6; g.add(blush); blushes.push(blush); }
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10), new THREE.MeshBasicMaterial({ color: INK })); mouth.position.set(0, 0.74, 0.88); mouth.scale.set(1.2, 0.25, 0.5); g.add(mouth);
  const feet = []; for (const x of [-0.42, 0.42]) { const ft = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 10), toon(color)); ft.scale.set(1.2, 0.55, 1.3); ft.position.set(x, 0.12, 0.25); ft.castShadow = true; g.add(ft); feet.push(ft); }
  const arms = []; for (const x of [-1, 1]) { const arm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), toon(color)); arm.scale.set(0.9, 1.4, 0.9); arm.position.set(x * 0.98, 0.9, 0.15); g.add(arm); arms.push(arm); }
  // The winner's crown: a cartoon crown (thick gold band, five points with ball tips, red gems, a velvet cap) in the
  // same banded gold as the Gold skin. It sways instead of spinning (the spinning cylinder looked cheap, 2026-11-28).
  const crownG = new THREE.Group(); crownG.position.y = 2.05; crownG.visible = false;
  const cg = crownGold();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.54, 0.26, 32, 1, true), cg); band.material.side = THREE.DoubleSide; crownG.add(band);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.045, 8, 40), cg); rimTop.rotation.x = Math.PI / 2; rimTop.position.y = 0.13; crownG.add(rimTop);
  const rimBot = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 8, 40), cg); rimBot.rotation.x = Math.PI / 2; rimBot.position.y = -0.13; crownG.add(rimBot);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.48, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xC81E4A)); cap.scale.y = 0.55; cap.position.y = 0.05; crownG.add(cap);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + Math.PI / 2;
    const pt = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.36, 4), cg); pt.position.set(Math.cos(a) * 0.48, 0.3, Math.sin(a) * 0.48); pt.rotation.y = -a; crownG.add(pt);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), cg); ball.position.set(Math.cos(a) * 0.48, 0.5, Math.sin(a) * 0.48); crownG.add(ball);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), new THREE.MeshStandardMaterial({ color: k % 2 ? 0x38BDF8 : 0xE11D48, emissive: k % 2 ? 0x0369A1 : 0x9F1239, emissiveIntensity: 0.6, roughness: 0.2 }));
    gem.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55); gem.scale.set(1, 1.3, 0.6); gem.lookAt(0, 0, 0); crownG.add(gem);
  }
  crownG.rotation.z = 0.12;
  g.add(crownG);
  g.scale.setScalar(scale);
  const self = { g, body, bodyMat, eyes, mouth, arms, feet, crownG, shine, blushes, hat: null, hatKind: 'none', talking: 0, jump: 0, sad: 0,
    setColor(c) { bodyMat.color.setHex(c); feet.forEach((f) => f.material.color.setHex(c)); arms.forEach((a) => a.material.color.setHex(c)); },
    setHat(kind) { if (kind === self.hatKind) return; if (self.hat) g.remove(self.hat); self.hatKind = kind || 'none'; self.hat = self.hatKind === 'none' ? null : makeHat(self.hatKind); if (self.hat) g.add(self.hat); },
    // Shop items. A skin replaces the body material (arms and feet follow for gold); eyes rebuild both eyes; an effect
    // is a particle group animated each frame.
    skinKind: 'none', eyeKind: 'none', effect: null, effectKind: 'none', baseColor: color,
    setSkin(kind, c) { kind = kind || 'none'; if (kind === self.skinKind && c === self.baseColor) return; self.skinKind = kind; self.baseColor = c; const m = skinMaterial(kind, c); body.material = m || bodyMat; bodyMat.color.setHex(c); const limbs = kind === 'gold' ? m : null; feet.concat(arms).forEach((x) => { if (limbs) x.material = limbs; else { if (x.material !== x.userData.own) x.material = x.userData.own; x.material.color.setHex(kind === 'galaxy' ? 0x3B1C7A : c); } }); },
    setEyes(kind) { kind = kind || 'none'; if (kind === self.eyeKind) return; self.eyeKind = kind; eyes.forEach((e) => fillEye(e, kind)); },
    setEffect(kind) { kind = kind || 'none'; if (kind === self.effectKind) return; if (self.effect) g.remove(self.effect); self.effectKind = kind; self.effect = makeEffect(kind); if (self.effect) g.add(self.effect); } };
  feet.concat(arms).forEach((x) => (x.userData.own = x.material));
  return self;
}
// ── shop cosmetics (server/src/look.ts SHOP): skins, eyes, effects; halo and tiara are hats below ──
function canvasTex(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const css = (hex) => '#' + hex.toString(16).padStart(6, '0');
function skinMaterial(kind, color) {
  // Gold: toon-lit with a warm glow (a real metal material needs an environment to reflect and looked brown here).
  if (kind === 'gold') {
    // Bronze bands between bright bands, so it reads as metal, not yellow paint; a small glint map makes it sparkle.
    const map = canvasTex(256, (g, n) => { const gr = g.createLinearGradient(0, 0, n * 0.4, n); [['#FFF6C2', 0], ['#FFD54A', 0.14], ['#9A6A00', 0.3], ['#FFE680', 0.46], ['#C68E00', 0.62], ['#7A5200', 0.8], ['#E8B520', 1]].forEach(([col, o]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
    const glint = canvasTex(256, (g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); for (let i = 0; i < 26; i++) { const x = Math.random() * n, y = Math.random() * n, r = Math.random() * 2.5 + 1; g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillRect(x - r * 3, y - 0.6, r * 6, 1.2); g.fillRect(x - 0.6, y - r * 3, 1.2, r * 6); } });
    return new THREE.MeshToonMaterial({ map, gradientMap: toonRamp, emissive: 0xFFFFFF, emissiveMap: glint, emissiveIntensity: 0.8 });
  }
  if (kind === 'glitter') {
    const map = canvasTex(256, (g, n) => { g.fillStyle = css(color); g.fillRect(0, 0, n, n); for (let i = 0; i < 520; i++) { g.fillStyle = ['#FFFFFF', '#FFE9F5', '#E9F7FF', '#FFF6C8'][i % 4]; g.globalAlpha = 0.5 + Math.random() * 0.5; const r = Math.random() * 1.8 + 0.4; g.beginPath(); g.arc(Math.random() * n, Math.random() * n, r, 0, 7); g.fill(); } g.globalAlpha = 1; });
    return new THREE.MeshToonMaterial({ map, gradientMap: toonRamp, emissive: 0xFFFFFF, emissiveMap: map, emissiveIntensity: 0.18 });
  }
  if (kind === 'rainbow') {
    const map = canvasTex(256, (g, n) => { const gr = g.createLinearGradient(0, 0, 0, n); ['#FF5C8A', '#FB923C', '#FFC93C', '#34D399', '#38BDF8', '#8B5CF6', '#F472B6'].forEach((col, i, a) => gr.addColorStop(i / (a.length - 1), col)); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
    return new THREE.MeshToonMaterial({ map, gradientMap: toonRamp });
  }
  if (kind === 'galaxy') {
    const stars = canvasTex(256, (g, n) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); for (let i = 0; i < 160; i++) { g.fillStyle = i % 9 ? '#FFFFFF' : '#FFD6F5'; g.globalAlpha = 0.4 + Math.random() * 0.6; g.beginPath(); g.arc(Math.random() * n, Math.random() * n, Math.random() * 1.4 + 0.3, 0, 7); g.fill(); } });
    const map = canvasTex(256, (g, n) => { const gr = g.createRadialGradient(n * 0.35, n * 0.35, 10, n / 2, n / 2, n * 0.75); gr.addColorStop(0, '#7C3AED'); gr.addColorStop(0.5, '#3B1C7A'); gr.addColorStop(1, '#130A33'); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
    return new THREE.MeshToonMaterial({ map, gradientMap: toonRamp, emissive: 0xFFFFFF, emissiveMap: stars, emissiveIntensity: 0.9 });
  }
  return null;
}
function heartShape(s) { const h = new THREE.Shape(); h.moveTo(0, -0.9 * s); h.bezierCurveTo(-1.2 * s, -0.1 * s, -0.7 * s, 0.9 * s, 0, 0.35 * s); h.bezierCurveTo(0.7 * s, 0.9 * s, 1.2 * s, -0.1 * s, 0, -0.9 * s); return h; }
function starShape(s, pts = 5) { const st = new THREE.Shape(); for (let i = 0; i < pts * 2; i++) { const r = i % 2 ? s * 0.45 : s; const a = (i / (pts * 2)) * Math.PI * 2 + Math.PI / 2; const x = Math.cos(a) * r, y = Math.sin(a) * r; if (i) st.lineTo(x, y); else st.moveTo(x, y); } st.closePath(); return st; }
const flatMat = (color) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
function fillEye(eye, kind) {
  while (eye.children.length) eye.remove(eye.children[0]);
  if (kind === 'heart') { const m = new THREE.Mesh(new THREE.ShapeGeometry(heartShape(0.17)), flatMat(0xF43F5E)); m.position.z = 0.04; eye.add(m); return; }
  if (kind === 'star') { const m = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.19)), flatMat(0xFFC93C)); m.position.z = 0.04; eye.add(m); const r = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.21)), flatMat(INK)); r.position.z = 0.02; eye.add(r); return; }
  const big = kind === 'anime';
  const iris = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.2 : 0.16, 20, 14), new THREE.MeshBasicMaterial({ color: INK })); iris.scale.set(1, 1.25, 0.6); eye.add(iris);
  if (big) { const ring = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 10), new THREE.MeshBasicMaterial({ color: 0x6D28D9 })); ring.scale.set(1, 1.2, 0.5); ring.position.set(0, -0.04, 0.06); eye.add(ring); }
  const hl = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.075 : 0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xFFFFFF })); hl.position.set(0.05, 0.08, 0.12); eye.add(hl);
  if (big || kind === 'sparkle') { const hl2 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFFFFFF })); hl2.position.set(-0.06, -0.06, 0.12); eye.add(hl2); }
  if (kind === 'sparkle') { const sp = new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.07, 4)), flatMat(0xFFFFFF)); sp.position.set(0.09, 0.12, 0.14); eye.add(sp); eye.userData.sparkle = sp; }
}
const noteTex = canvasTex(64, (g) => { g.font = '700 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = '#FFFFFF'; g.strokeText('♪', 32, 34); g.fillStyle = '#FF5C8A'; g.fillText('♪', 32, 34); });
function makeEffect(kind) {
  if (!kind || kind === 'none') return null;
  const grp = new THREE.Group(); const parts = [];
  const add = (m, i, n) => { m.userData.ph = (i / n) * Math.PI * 2; grp.add(m); parts.push(m); };
  if (kind === 'sparkles') for (let i = 0; i < 10; i++) add(new THREE.Mesh(new THREE.ShapeGeometry(starShape(0.1, 4)), new THREE.MeshBasicMaterial({ color: [0xFFFFFF, 0xFFE27A, 0xFFB3DA][i % 3], transparent: true, side: THREE.DoubleSide })), i, 10);
  if (kind === 'hearts') for (let i = 0; i < 5; i++) add(new THREE.Mesh(new THREE.ShapeGeometry(heartShape(0.13)), new THREE.MeshBasicMaterial({ color: 0xFF5C8A, transparent: true, side: THREE.DoubleSide })), i, 5);
  if (kind === 'notes') for (let i = 0; i < 4; i++) add(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: noteTex, transparent: true, side: THREE.DoubleSide })), i, 4);
  if (kind === 'raincloud') {
    const cloud = new THREE.Group(); for (let j = 0; j < 4; j++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.3 + (j % 2) * 0.08, 14, 10), toon(0x9CA3AF)); p.position.set((j - 1.5) * 0.3, (j % 2) * 0.08, 0); cloud.add(p); }
    cloud.position.y = 3.0; grp.add(cloud); grp.userData.cloud = cloud;
    for (let i = 0; i < 8; i++) add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshBasicMaterial({ color: 0x38BDF8, transparent: true })), i, 8);
  }
  grp.userData = { ...grp.userData, kind, parts };
  return grp;
}
function animateEffect(e, t) {
  if (!e) return;
  const { kind, parts } = e.userData;
  parts.forEach((m) => {
    const ph = m.userData.ph;
    if (kind === 'sparkles') { const a = t * 0.9 + ph; m.position.set(Math.cos(a) * 1.35, 1 + Math.sin(t * 1.7 + ph) * 0.7, Math.sin(a) * 1.0); m.material.opacity = 0.35 + Math.abs(Math.sin(t * 3 + ph * 2)) * 0.65; m.rotation.z = t * 2 + ph; m.lookAt(camera.position); }
    else if (kind === 'hearts' || kind === 'notes') { const k = ((t * 0.35 + ph / (Math.PI * 2)) % 1); m.position.set(Math.sin(ph * 3) * 1.1 + Math.sin(t * 2 + ph) * 0.12, 1.2 + k * 2.2, Math.cos(ph * 3) * 0.6); m.material.opacity = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85; m.lookAt(camera.position); }
    else if (kind === 'raincloud') { const k = ((t * 1.2 + ph / (Math.PI * 2)) % 1); m.position.set(Math.sin(ph * 5) * 0.45, 2.85 - k * 1.3, Math.cos(ph * 5) * 0.2); m.material.opacity = 1 - k; }
  });
  if (e.userData.cloud) e.userData.cloud.position.x = Math.sin(t * 0.8) * 0.08;
}

let crownGoldMat = null;
function crownGold() {
  if (crownGoldMat) return crownGoldMat;
  const map = canvasTex(128, (g, n) => { const gr = g.createLinearGradient(0, 0, n * 0.5, n); [['#FFF6C2', 0], ['#FFD54A', 0.2], ['#B07800', 0.42], ['#FFE680', 0.6], ['#C68E00', 0.8], ['#FFD54A', 1]].forEach(([col, o]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
  crownGoldMat = new THREE.MeshToonMaterial({ map, gradientMap: toonRamp, emissive: 0x6B4E00, emissiveIntensity: 0.35 });
  return crownGoldMat;
}

// Hats a player picks on their character page (server/src/look.ts HATS). The crown is not one: it is the winner's.
function makeHat(kind) {
  const h = new THREE.Group();
  if (kind === 'party') {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 24), toon(0xFF5C8A)); cone.position.y = 0.42; h.add(cone);
    for (let k = 0; k < 3; k++) { const st = new THREE.Mesh(new THREE.TorusGeometry(0.27 - k * 0.08, 0.035, 6, 24), toon(GOLD)); st.rotation.x = Math.PI / 2; st.position.y = 0.15 + k * 0.22; h.add(st); }
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8), toon(0xFFFFFF)); pom.position.y = 0.88; h.add(pom);
    h.position.set(0.12, 1.9, 0); h.rotation.z = -0.18;
  } else if (kind === 'beret') {
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 12), toon(0xE11D48)); top.scale.set(1, 0.28, 1); h.add(top);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 6), toon(0xE11D48)); stem.position.y = 0.2; h.add(stem);
    h.position.set(-0.12, 1.92, 0); h.rotation.z = 0.22;
  } else if (kind === 'headphones') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.07, 8, 32, Math.PI), toon(INK)); band.position.y = 1.05; h.add(band);
    for (const x of [-1, 1]) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.2, 20), toon(0xFF5C8A)); cup.rotation.z = Math.PI / 2; cup.position.set(x * 0.98, 1.05, 0); h.add(cup); }
  } else if (kind === 'bow') {
    for (const x of [-1, 1]) { const w = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 16), toon(0xF472B6)); w.rotation.z = x * Math.PI / 2; w.position.set(x * 0.22, 0, 0); h.add(w); }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), toon(0xDB2777)); h.add(knot);
    h.position.set(0.45, 1.85, 0.25); h.rotation.z = -0.3;
  } else if (kind === 'shades') {
    for (const x of [-0.34, 0.34]) { const lens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.06), toon(INK)); lens.position.set(x, 1.14, 0.93); h.add(lens); }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), toon(INK)); bridge.position.set(0, 1.18, 0.95); h.add(bridge);
  } else if (kind === 'chef') {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 24), toon(0xFFFFFF)); band.position.y = 0.15; h.add(band);
    for (let k = 0; k < 5; k++) { const puff = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10), toon(0xFFFFFF)); const a = (k / 5) * Math.PI * 2; puff.position.set(Math.cos(a) * 0.22, 0.45, Math.sin(a) * 0.22); h.add(puff); }
    const mid = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), toon(0xFFFFFF)); mid.position.y = 0.55; h.add(mid);
    h.position.y = 1.85;
  } else if (kind === 'halo') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 10, 40), new THREE.MeshStandardMaterial({ color: 0xFFD54A, emissive: 0xFFC93C, emissiveIntensity: 0.9, metalness: 0.4, roughness: 0.3 }));
    ring.rotation.x = Math.PI / 2; h.add(ring); h.position.y = 2.45; h.userData.float = true;
  } else if (kind === 'tiara') {
    const gold = new THREE.MeshStandardMaterial({ color: 0xFFD54A, emissive: 0xB8860B, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.3 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 8, 32, Math.PI), gold); band.rotation.y = Math.PI; h.add(band);
    for (let k = 0; k < 3; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, k === 1 ? 0.4 : 0.26, 8), gold); sp.position.set((k - 1) * 0.3, k === 1 ? 0.16 : 0.1, 0.32 - Math.abs(k - 1) * 0.1); h.add(sp); }
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshStandardMaterial({ color: 0xF472B6, emissive: 0xDB2777, emissiveIntensity: 0.5 })); gem.position.set(0, 0.1, 0.42); h.add(gem);
    h.position.y = 1.86; h.rotation.x = -0.25;
  } else if (kind === 'cap') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(0x38BDF8)); h.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24, 1, false, -Math.PI / 2, Math.PI), toon(0x0EA5E9)); brim.position.set(0, 0.02, 0.4); brim.scale.set(1, 1, 1.1); h.add(brim);
    h.position.y = 1.72;
  }
  return h;
}
const hexOf = (c) => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? parseInt(c.slice(1), 16) : null);
function podium(x, color) {
  const g = new THREE.Group(); g.position.set(x, STAGE_Y, 0.6);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.35, 1.2, 32), toon(0xFFFFFF)); base.position.y = 0.6; base.castShadow = true; base.receiveShadow = true; g.add(base);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.22, 0.22, 32), toon(color)); top.position.y = 1.25; g.add(top);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.07, 8, 48), toon(color)); stripe.rotation.x = Math.PI / 2; stripe.position.y = 0.45; g.add(stripe);
  const plateC = document.createElement('canvas'); plateC.width = 512; plateC.height = 140;
  const plateT = new THREE.CanvasTexture(plateC); plateT.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.5), new THREE.MeshBasicMaterial({ map: plateT, transparent: true })); plate.position.set(0, 0.72, 1.33); g.add(plate);
  // No podium mic: the operator preferred the clean look (2026-11-28).
  scene.add(g);
  return { g, setName(name, hex) { const c2 = plateC.getContext('2d'); c2.clearRect(0, 0, 512, 140); c2.fillStyle = hex; roundRect(c2, 6, 6, 500, 128, 60); c2.fill(); c2.fillStyle = '#fff'; c2.font = '700 64px Fredoka, sans-serif'; c2.textAlign = 'center'; c2.fillText(String(name).slice(0, 14), 256, 92); plateT.needsUpdate = true; } };
}
const podPro = podium(-3, PRO), podCon = podium(3, CONTRA);
const pro = makeBlob(PRO, 0.95), con = makeBlob(CONTRA, 0.95);
pro.g.position.set(-3, STAGE_Y + 1.32, 0.6); pro.g.rotation.y = 0.35; scene.add(pro.g);
con.g.position.set(3, STAGE_Y + 1.32, 0.6); con.g.rotation.y = -0.35; scene.add(con.g);
podPro.setName('PRO', '#38BDF8'); podCon.setName('CONTRA', '#FF5C8A');

// The judge: a grape blob on a cloud with a tiny hat, holding a paddle when it scores.
const judgeCloud = new THREE.Group(); judgeCloud.position.set(0, STAGE_Y + 2.6, -2.6); scene.add(judgeCloud);
for (let j = 0; j < 5; j++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.55 + (j % 2) * 0.15, 16, 12), toon(0xFFFFFF)); p.position.set((j - 2) * 0.55, 0, (j % 2) * 0.2); judgeCloud.add(p); }
const judge = makeBlob(HOST, 0.7); judge.g.position.set(0, 0.25, 0); judgeCloud.add(judge.g);
const hat = new THREE.Group(); const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 24), toon(INK)); hat.add(brim); const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.5, 24), toon(INK)); crown.position.y = 0.27; hat.add(crown); const band = new THREE.Mesh(new THREE.CylinderGeometry(0.385, 0.385, 0.1, 24), toon(GOLD)); band.position.y = 0.1; hat.add(band); hat.position.set(0, 1.92, 0); judge.g.add(hat);
const paddle = new THREE.Group(); const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 8), toon(0xC08A5A)); paddle.add(stick); const board = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), toon(GOLD, { side: THREE.DoubleSide })); board.position.y = 0.6; paddle.add(board); paddle.position.set(1.05, 1.1, 0.3); paddle.visible = false; judge.g.add(paddle);
let judgePulse = 0;

// The crowd: rows of mini blobs in front of the stage, bobbing and cheering.
const crowd = [];
const steps = [];
// Two bleachers, left and right of the stage, three rows each, stepping up.
for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
  const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, 6.2), toon(row % 2 ? 0xFFFFFF : 0xFFD6E8));
  step.position.set(side * (9.2 + row * 1.6), row * 0.5 + 0.25, -0.5); step.receiveShadow = true; scene.add(step); steps.push(step);
  for (let i = 0; i < 5; i++) {
    const b = makeBlob(AVATAR[(row * 5 + i * 3 + (side > 0 ? 2 : 0)) % AVATAR.length], 0.42);
    b.g.position.set(side * (9.2 + row * 1.6), row * 0.5 + 0.5, -2.8 + i * 1.15); b.g.lookAt(0, 2, 2);
    b.g.userData = { phase: Math.random() * 6, base: row * 0.5 + 0.5, z: -2.8 + i * 1.15 };
    scene.add(b.g); crowd.push(b);
  }
}
let cheer = 0;
// What the crowd is doing (set by crowdReact() from the sound it plays) and until when; each blob joins a beat apart.
let crowdMood = 'idle', crowdMoodUntil = 0, crowdMoodAt = 0;
const MOOD_OF = { clap: 'clap', applause: 'clap', cheer: 'cheer', hype: 'cheer', airhorn: 'cheer', fanfare: 'cheer', laugh: 'laugh', boo: 'boo', ooh: 'ooh', gasp: 'ooh', hmm: 'think', murmur: 'think' };
const MOOD_MS = { clap: 2200, cheer: 3200, laugh: 2800, boo: 2000, ooh: 1800, think: 2600 };
function setCrowdMood(sound, delay) {
  const m = MOOD_OF[sound]; if (!m) return;
  setTimeout(() => { crowdMood = m; crowdMoodAt = performance.now(); crowdMoodUntil = crowdMoodAt + (sound === 'applause' ? 5000 : MOOD_MS[m]); if (m === 'cheer') cheer = Math.max(cheer, 1); }, delay || 0);
}
// ?debug=1 lets a test (or a curious judge in the console) fire a crowd reaction: __crowd('cheer').
if (QS.get('debug') === '1') window.__crowd = (m) => setCrowdMood(m);
function animateCrowd(t, now) {
  const mood = now < crowdMoodUntil ? crowdMood : 'idle';
  crowd.forEach((b, k) => {
    const ph = b.g.userData.phase;
    // A beat apart so the bleachers ripple instead of moving as one.
    const on = mood !== 'idle' && now - crowdMoodAt > (k % 7) * 70 ? mood : 'idle';
    let y = Math.abs(Math.sin(t * 2 + ph)) * 0.05, mouthX = 1.2, mouthY = 0.25, eyeY = 1, eyeS = 1, shake = 0;
    let armX = 0.98, armY = 0.9, armZ = 0.15, armRot = 0.3;
    if (on === 'clap') {
      const c = (Math.sin(t * 16 + ph) + 1) / 2; // hands meet in front of the body, fast
      armX = 0.32 + c * 0.38; armY = 1.0; armZ = 0.62; armRot = 1.2; mouthY = 0.42; eyeY = 0.45; y = Math.abs(Math.sin(t * 4 + ph)) * 0.06;
    } else if (on === 'cheer') {
      y = Math.abs(Math.sin(t * 8 + ph)) * 0.45; armX = 0.9; armY = 1.65 + Math.sin(t * 12 + ph) * 0.1; armZ = 0.1; armRot = 0.35 + Math.sin(t * 12 + ph) * 0.25;
      mouthX = 0.9; mouthY = 0.9; eyeY = 0.4;
    } else if (on === 'laugh') {
      shake = Math.sin(t * 22 + ph) * 0.06; y = Math.abs(Math.sin(t * 10 + ph)) * 0.08; mouthX = 1.0; mouthY = 0.45 + Math.abs(Math.sin(t * 14 + ph)) * 0.55; eyeY = 0.2;
      armX = 0.7; armY = 0.75; armZ = 0.45; armRot = 0.9; // holding the belly
    } else if (on === 'boo') {
      mouthX = 0.6; mouthY = 0.85; eyeY = 0.55; armY = 1.0 + Math.abs(Math.sin(t * 6 + ph)) * 0.35; armRot = 0.6; y = 0.02;
    } else if (on === 'ooh') {
      mouthX = 0.5; mouthY = 0.7; eyeS = 1.3; armX = 0.75; armY = 1.15; armZ = 0.5; armRot = 0.8;
    } else if (on === 'think') {
      // One hand to the chin, eyes half shut, a slow nod.
      eyeY = 0.5; mouthX = 0.7; mouthY = 0.2; y = Math.abs(Math.sin(t * 1.5 + ph)) * 0.04;
    } else if (Math.sin(t * 1.1 + ph * 3) > 0.985) eyeY = 0.1; // idle: an occasional blink
    b.g.position.y = b.g.userData.base + y; b.g.position.z = b.g.userData.z + shake;
    b.mouth.scale.x += (mouthX - b.mouth.scale.x) * 0.3; b.mouth.scale.y += (mouthY - b.mouth.scale.y) * 0.3;
    b.eyes.forEach((e) => { e.scale.y += (eyeY * eyeS - e.scale.y) * 0.4; e.scale.x += (eyeS - e.scale.x) * 0.3; });
    b.arms.forEach((a, i) => { const sd = i ? 1 : -1; const chin = on === 'think' && i === 1; const ax = chin ? 0.3 : armX, ay = chin ? 0.72 : armY, az = chin ? 0.85 : armZ, ar = chin ? 1.3 : armRot;
      a.position.x += (sd * ax - a.position.x) * 0.35; a.position.y += (ay - a.position.y) * 0.35; a.position.z += (az - a.position.z) * 0.35; a.rotation.z += (sd * ar - a.rotation.z) * 0.35; });
  });
}

// Confetti, for the verdict and round wins.
const confetti = [];
function burst(n = 120, colors = [PRO, CONTRA, GOLD, HOST, 0x34D399]) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.24), new THREE.MeshBasicMaterial({ color: colors[i % colors.length], side: THREE.DoubleSide }));
    m.position.set((Math.random() - 0.5) * 10, 9 + Math.random() * 3, (Math.random() - 0.5) * 6);
    m.userData = { v: new THREE.Vector3((Math.random() - 0.5) * 0.05, -0.04 - Math.random() * 0.05, (Math.random() - 0.5) * 0.05), s: new THREE.Vector3(Math.random() * 0.2, Math.random() * 0.2, Math.random() * 0.2), life: 380 };
    scene.add(m); confetti.push(m);
  }
}

// Camera shots.
const shots = { wide: { p: new THREE.Vector3(0, 6.4, 19), t: new THREE.Vector3(0, 3.2, 0) }, pro: { p: new THREE.Vector3(-1.4, 4.9, 12.5), t: new THREE.Vector3(-2.6, 3.2, 0.6) }, contra: { p: new THREE.Vector3(1.4, 4.9, 12.5), t: new THREE.Vector3(2.6, 3.2, 0.6) }, judge: { p: new THREE.Vector3(0, 5.8, 11), t: new THREE.Vector3(0, 4.6, -2.6) } };
let shot = 'wide', shotUntil = 0; const camT = shots.wide.t.clone(); camera.position.copy(shots.wide.p);
// Drag sideways to swing the camera all the way round the arena (the crowd, the TV crew out front); a little vertical too.
// Six seconds after the last touch the camera eases back to the show's own shots.
const ORBIT_C = new THREE.Vector3(0, 3.2, 0), ORBIT_IDLE_MS = 6000;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const orbit = { on: false, x: 0, y: 0, yaw: 0, pitch: 0.28, r: 17, last: -1e9, gliding: false };
function startOrbit(x, y) {
  const d = camera.position.clone().sub(ORBIT_C);
  if (performance.now() - orbit.last > ORBIT_IDLE_MS && !orbit.gliding) { orbit.yaw = Math.atan2(d.x, d.z); orbit.r = Math.min(20, Math.max(11, Math.hypot(d.x, d.z))); orbit.pitch = Math.min(0.8, Math.max(0.05, Math.atan2(d.y, Math.hypot(d.x, d.z)))); }
  orbit.on = true; orbit.x = x; orbit.y = y; orbit.last = performance.now();
}
function moveOrbit(x, y) {
  if (!orbit.on) return;
  orbit.yaw = wrapAngle(orbit.yaw - (x - orbit.x) * 0.008); orbit.gliding = false; orbit.pitch = Math.min(0.8, Math.max(0.05, orbit.pitch + (y - orbit.y) * 0.004));
  orbit.x = x; orbit.y = y; orbit.last = performance.now();
}
canvas.style.touchAction = 'none';
canvas.addEventListener('pointerdown', (e) => startOrbit(e.clientX, e.clientY));
window.addEventListener('pointermove', (e) => moveOrbit(e.clientX, e.clientY));
window.addEventListener('pointerup', () => { orbit.on = false; orbit.last = performance.now(); });
window.addEventListener('pointercancel', () => { orbit.on = false; });
const portrait = () => innerHeight > innerWidth;

// ── show state and playback ───────────────────────────────────────────────
let show = null, room = CFG.room, soundOn = false, firstLoad = true, lastToast = '', seenScores = [0, 0, 0], seenOver = false;
const played = new Set(); const queue = []; let current = null;
const audio = new Audio(); audio.preload = 'auto';
// Sound on by default: try it at once (the app and /play open the stage after a tap, so browsers allow it); if the
// browser still blocks audio, the "Sound on" button comes back.
const soundBlocked = () => { soundOn = false; audio.muted = true; $('sound').classList.remove('hide'); };
soundOn = true; $('sound').classList.add('hide');
$('sound').onclick = () => { soundOn = true; $('sound').classList.add('hide'); audio.muted = false; if (current && current.audio) audio.play().catch(() => {}); try { beatCtx = beatCtx || new (window.AudioContext || window.webkitAudioContext)(); beatCtx.resume(); } catch {} if (beatOn && beatTrack.src) beatTrack.play().catch(() => {}); };
// Browsers block sound on a page opened without a tap; the first tap, click or key anywhere on the stage turns it on
// (dragging the camera counts), so nobody has to find the button.
const unlockSound = () => { if (!soundOn || audio.muted) $('sound').onclick(); ['pointerdown', 'keydown', 'touchstart'].forEach((e) => document.removeEventListener(e, unlockSound, true)); };
['pointerdown', 'keydown', 'touchstart'].forEach((e) => document.addEventListener(e, unlockSound, true));
// Inside the app the WebView may autoplay: try sound at once and hide the button if it works.
if (document.body.classList.contains('app')) { soundOn = true; $('sound').classList.add('hide'); }

function enqueue(s) {
  for (const x of (s.speeches || []).filter((x) => !played.has(x.id))) {
    played.add(x.id);
    if (!REPLAY && firstLoad && s.now - x.at > x.durationMs + 8000) continue; // history, not a replay
    queue.push(x);
  }
  queue.sort((a, b) => a.round - b.round || (a.side === 'pro' ? -1 : 1));
}
function startNext() {
  if (current || !queue.length) return;
  const x = queue.shift();
  current = { x, t0: performance.now(), dur: x.durationMs, audio: Boolean(x.audioUrl) };
  if (x.audioUrl) { audio.src = x.audioUrl; audio.muted = !soundOn; audio.play().catch(() => { if (soundOn) { soundBlocked(); audio.play().catch(() => {}); } }); audio.onloadedmetadata = () => { if (isFinite(audio.duration) && audio.duration > 0 && current && current.x === x) current.dur = audio.duration * 1000; }; }
  shot = x.side; shotUntil = performance.now() + 1e9;
  $('line').innerHTML = x.text.split(' ').map((w) => '<span>' + esc(w) + '</span>').join(' ');
  const d = x.side === 'pro' ? show.pro : show.contra;
  $('who').innerHTML = '<span style="color:var(--' + (x.side === 'pro' ? 'proD' : 'conD') + ')">' + (x.side === 'pro' ? MD.sides.pro : MD.sides.contra) + ' · ' + esc(d ? d.name : '') + '</span><em>AI voice</em><em>Round ' + x.round + '</em>';
  $('cardPro').classList.toggle('speaking', x.side === 'pro'); $('cardContra').classList.toggle('speaking', x.side === 'contra');
}
function progress() {
  if (!current) return 0;
  if (current.audio && soundOn && audio.duration && !audio.paused) return Math.min(1, audio.currentTime / audio.duration);
  return Math.min(1, (performance.now() - current.t0) / current.dur);
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
$('toast').onclick = () => { $('toast').classList.remove('show'); clearTimeout(toast.h); };
function toast(kind, text, color) {
  if (text === lastToast) return; lastToast = text;
  const t = $('toast'); t.style.background = color || 'var(--host)'; t.style.borderBottomColor = color ? 'rgba(0,0,0,.2)' : 'var(--hostD)';
  t.innerHTML = '<span class="x" aria-hidden="true">✕</span><small>' + esc(kind) + '</small>' + esc(text); t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 6000);
}
const tok = (b) => (Number(b) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const PH0 = { waiting: 'Waiting for an opponent', betting: 'Bets are open', question: 'Round 2 · The host picks', verdict: 'The verdict', over: 'Final result', cancelled: 'Cancelled — refunds open' };
// Forecast shows wait for the real SOL price (Pyth) after the talking: the verdict line shows the line and a countdown.
let FC = null, FC_SETTLED = false, ROOM_BEAT = null, ROOM_SPONSOR = null;
const fcUsd = (u) => '$' + u.toFixed(u >= 10 ? 2 : u >= 1 ? 3 : u >= 0.1 ? 4 : 5);
const fcLabel = () => { const left = FC.resolveAt ? FC.resolveAt - Date.now() : null; const line = FC.micro ? FC.micro / 1e6 : FC.cents ? FC.cents / 100 : 0; return '🔮 ' + (FC.asset || 'SOL') + (line ? ' vs ' + fcUsd(line) : FC.startMicro ? ' from ' + fcUsd(FC.startMicro / 1e6) + ': up or down?' : ' up or down?') + ' on Pyth' + (left && left > 0 ? ' · outcome in ' + clock(left) : ' · reading the price…'); };
const PH = new Proxy(PH0, { get: (o, k) => (k === 'opening' ? 'Round 1 · ' + MD.rounds[0] : k === 'answers' ? 'Round 2 · ' + MD.rounds[1] : k === 'closing' ? 'Round 3 · ' + MD.rounds[2] : k === 'verdict' && FC && !FC_SETTLED ? fcLabel() : o[k]) });
function clock(ms) { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

/** In replay, hide what has not "happened" yet: later scores, the question, the verdict. */
function viewOf(raw) {
  if (!REPLAY) return raw;
  const s = { ...raw, scores: raw.scores.map((w, i) => (i < revealed ? w : 0)) };
  const done = revealed >= 3 && !current && !queue.length;
  if (!done) { s.winner = 0; s.phase = revealed >= 2 ? 'closing' : revealed >= 1 ? 'answers' : 'opening'; s.txs = {}; }
  if (revealed < 1) s.question = null;
  return s;
}
let rawShow = null;
// The show's format (modes.ts via CFG.modes): side names, round names. Set on every render.
let MD = (CFG.modes && CFG.modes.debate) || { id: 'debate', name: 'Debate', sides: { pro: 'PRO', contra: 'CONTRA' }, rounds: ['Opening', 'Host question', 'Closing'] };
function render(raw) {
  applyTheme(QS.get('stage') || (raw && raw.theme) || 'candy'); // ?stage= previews another stage (screenshots); display only
  MD = (CFG.modes && CFG.modes[(raw && raw.mode) || 'debate']) || MD;
  FC = raw && raw.forecast ? raw.forecast : null; FC_SETTLED = !!(raw && raw.txs && raw.txs.settle);
  ROOM_BEAT = raw && raw.beat ? raw.beat.url : null;
  const sp = raw && raw.sponsor ? raw.sponsor : null; if ((sp && sp.id) !== (ROOM_SPONSOR && ROOM_SPONSOR.id)) { ROOM_SPONSOR = sp; rotateAd(); }
  $('sidePro').textContent = MD.sides.pro; $('sideContra').textContent = MD.sides.contra;
  if (!raw || !raw.pro) podPro.setName(MD.sides.pro, '#38BDF8');
  if (!raw || !raw.contra) podCon.setName(MD.sides.contra, '#FF5C8A');
  rawShow = raw;
  const s = viewOf(raw);
  // The beat runs through the verse rounds, live or in a replay (viewOf gives a replay the phase it has reached; a
  // finished show read raw is 'over', which kept replays silent until 2026-11-28).
  rapBeat(['opening', 'question', 'answers', 'closing'].includes(s && s.phase));
  const prevPhase = show && show.phase; show = s;
  $('motion').textContent = s.topic;
  const live = ['opening', 'question', 'answers', 'closing', 'verdict'].includes(s.phase);
  $('phaseLabel').innerHTML = live ? (REPLAY ? '<span class="pill">↻ REPLAY</span> ' : '<span class="pill live"><i></i>LIVE</span> ') + esc(PH[s.phase]) : esc(PH[s.phase] || s.phase);
  $('q').textContent = s.question && s.phase === 'answers' ? '🎤 ' + s.question : '';
  drawWall(s.topic, s.phase === 'over' ? 'FINAL RESULT' : live ? 'LIVE ' + MD.name.toUpperCase() : s.phase === 'betting' ? 'BETS OPEN' : 'MIMBAR', s.phase === 'over' ? '#FFC93C' : live ? '#FF5C8A' : '#38BDF8');
  const names = MD.rounds;
  $('rounds').innerHTML = s.scores.map((w, i) => '<span class="chip ' + (w === 1 ? 'pro' : w === 2 ? 'contra' : '') + '">' + esc(names[i]) + (w ? ' · ' + esc(w === 1 ? MD.sides.pro : MD.sides.contra) : '') + '</span>').join('');
  $('sp').textContent = s.scores.filter((x) => x === 1).length; $('sc').textContent = s.scores.filter((x) => x === 2).length;
  for (const [side, d] of [['Pro', s.pro], ['Contra', s.contra]]) {
    $('n' + side).textContent = d ? d.name : 'Waiting…';
    $('w' + side).textContent = d ? (d.reasonHidden ? '' : '“' + d.reason + '”') : '';
    $('t' + side).textContent = d ? (d.voiceKind === 'clone' ? '🎙 own voice' : d.voiceKind === 'designed' ? '🎨 designed voice' : '🔈 house voice') : 'voice';
  }
  // A player's character (colour, hat) when they made one; otherwise the colour hashed from the wallet, like the app.
  if (s.pro) { const lk = s.pro.look || {}; const col = hexOf(lk.color) ?? colorFor(s.pro.wallet); pro.setColor(col); pro.setHat(lk.hat); pro.setSkin(lk.skin, col); pro.setEyes(lk.eyes); pro.setEffect(lk.effect); podPro.setName(s.pro.name, '#38BDF8'); }
  if (s.contra) { const lk = s.contra.look || {}; const col = hexOf(lk.color) ?? colorFor(s.contra.wallet); con.setColor(col); con.setHat(lk.hat); con.setSkin(lk.skin, col); con.setEyes(lk.eyes); con.setEffect(lk.effect); podCon.setName(s.contra.name, '#FF5C8A'); }
  const pp = Number(s.pools.pro), pc = Number(s.pools.contra), tot = pp + pc;
  $('bp').style.width = (tot ? (pp / tot) * 100 : 50) + '%'; $('bc').style.width = (tot ? (pc / tot) * 100 : 50) + '%';
  $('betPro').textContent = MD.sides.pro + ' 🪙' + tok(pp); $('betContra').textContent = '🪙' + tok(pc) + ' ' + MD.sides.contra;
  $('betMid').textContent = s.phase === 'betting' && s.startsAt ? 'Show starts in ' + clock(s.startsAt - s.now) : '💖 ' + s.crowd.pro + ' · ' + s.crowd.contra;
  const hostName = s.host ? s.host.name : 'The judge';
  s.scores.forEach((w, i) => {
    if (w && seenScores[i] !== w) {
      seenScores[i] = w;
      if (!firstLoad) { judgePulse = 1; paddle.visible = true; board.material.color.setHex(w === 1 ? PRO : CONTRA); (w === 1 ? pro : con).jump = 1; (w === 1 ? con : pro).sad = 1; cheer = 1; burst(50, [w === 1 ? PRO : CONTRA, GOLD]); shot = 'judge'; shotUntil = performance.now() + 2600; }
      if (!firstLoad) crowdReact('round');
      if (s.reasons[i]) toast(hostName + ' · round ' + (i + 1), (w === 1 ? MD.sides.pro : MD.sides.contra) + ' — ' + s.reasons[i], w === 1 ? '#0E8FCB' : '#D63A68');
    }
  });
  if (s.question && prevPhase === 'question') { toast(hostName + ' asks', s.question); sfx('ooh', 0.4); setCrowdMood('ooh'); }
  if (s.phase === 'over') {
    const w = s.winner === 1 ? MD.sides.pro + ' wins! 🏆' : s.winner === 2 ? MD.sides.contra + ' wins! 🏆' : "It's a draw 🤝";
    $('again').classList.remove('hide'); // a finished show (or a finished replay) can be watched again
    $('skip').classList.add('hide');
    if (!seenOver && !firstLoad) crowdReact('end'); // the winner is announced
    if (!seenOver) { seenOver = true; burst(220); cheer = 2; if (s.winner === 1) pro.jump = 1.5; if (s.winner === 2) con.jump = 1.5; }
    pro.crownG.visible = s.winner === 1; con.crownG.visible = s.winner === 2; if (pro.hat) pro.hat.visible = !pro.crownG.visible || ['shades', 'headphones', 'halo'].includes(pro.hatKind); if (con.hat) con.hat.visible = !con.crownG.visible || ['shades', 'headphones', 'halo'].includes(con.hatKind); if (s.winner === 2) pro.sad = Math.max(pro.sad, 0.6); if (s.winner === 1) con.sad = Math.max(con.sad, 0.6);
    const link = s.txs && s.txs.settle ? ' <a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/' + s.txs.settle + '?cluster=' + CFG.cluster + '">settled on Solana ↗</a>' : '';
    if (!current && !queue.length) { $('who').innerHTML = '<span>VERDICT</span>'; $('line').innerHTML = '<span class="on winner">' + w + '</span>' + link; }
  } else if (!current && !queue.length) {
    $('who').innerHTML = '<span>' + esc(PH[s.phase] || '') + '</span>';
    $('line').innerHTML = '<span class="on">' + esc(s.phase === 'waiting' ? 'Waiting for someone to take the other side…' : s.phase === 'betting' ? 'Place your bets in the Mimbar app! The debate starts when bets close.' : s.error ? 'One moment — the studio is fixing a glitch.' : s.phase === 'question' ? hostName + ' is picking a question…' : 'The debaters are getting ready…') + '</span>';
  }
  enqueue(s); firstLoad = false; startNext();
}

async function load() {
  try {
    if (!room && CFG.runId) { const r = await (await fetch('/api/runs/' + CFG.runId)).json(); room = r.room; if (!room) return; subscribe(); }
    if (!room) return;
    const res = await fetch('/api/shows/' + room, { cache: 'no-store' });
    if (res.ok) render(await res.json());
  } catch {}
}
// Polling never checks document.hidden: inside Byte's broadcast tab the page is never focused.
setInterval(load, 1500); load();
let subscribed = false;
async function subscribe() {
  if (subscribed || !room || !CFG.supabaseUrl || !CFG.supabaseAnon) return; subscribed = true;
  try { const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2'); createClient(CFG.supabaseUrl, CFG.supabaseAnon).channel('show-' + room).on('postgres_changes', { event: '*', schema: 'public', table: 'shows', filter: 'room=eq.' + room }, () => load()).subscribe(); } catch {}
}
subscribe();



// ── behind the scenes: the TV crew out front, near the default camera (out of frame until the viewer swings round) ──
function buildProduction() {
  const g = new THREE.Group(); const dark = toon(0x2D2150), metal = toon(0x9CA3AF), black = toon(0x1F1A2E);
  const operator = (parent, x, z, col, faceY) => { const b = makeBlob(col, 0.42); b.g.position.set(x, 0, z); b.g.rotation.y = faceY; b.setHat('headphones'); parent.add(b.g); crew.push(b); };
  // TV cameras on tripods aimed at the stage, each with its operator standing behind it.
  const tvCam = (x, z, col) => {
    const c = new THREE.Group(); c.position.set(x, 0, z);
    for (let k = 0; k < 3; k++) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.9, 6), metal); const a = (k / 3) * Math.PI * 2; leg.position.set(Math.cos(a) * 0.35, 0.9, Math.sin(a) * 0.35); leg.rotation.z = Math.cos(a) * 0.35; leg.rotation.x = -Math.sin(a) * 0.35; c.add(leg); }
    const head = new THREE.Group(); head.position.y = 1.95;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.9), black); head.add(body);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.45, 16), dark); lens.rotation.x = Math.PI / 2; lens.position.z = 0.65; head.add(lens);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), new THREE.MeshBasicMaterial({ color: 0x38BDF8 })); glass.position.z = 0.88; head.add(glass);
    const tally = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFF3B5C })); tally.position.set(0, 0.32, 0.2); head.add(tally);
    const vf = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.08), black); vf.position.set(0, 0.15, -0.5); head.add(vf);
    c.add(head); c.lookAt(0, 0, 0); g.add(c);
    operator(c, 0, -1.0, col, 0);
  };
  tvCam(-6.2, 13.6, 0x34D399); tvCam(6.2, 13.6, 0xFB923C); tvCam(0, 15.6, 0xF472B6);
  // Spotlight towers at the four corners, aimed at the stage.
  const tower = (x, z) => {
    const t = new THREE.Group(); t.position.set(x, 0, z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 8, 8), metal); mast.position.y = 4; t.add(mast);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.1, 0.1), metal); bar.position.y = 7.8; t.add(bar);
    for (const dx of [-0.6, 0.6]) { const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.5, 12), black); lamp.position.set(dx, 7.5, 0); lamp.rotation.x = 0.9; t.add(lamp); const glow = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), new THREE.MeshBasicMaterial({ color: 0xFFF6C2 })); glow.position.set(dx, 7.32, 0.2); glow.rotation.x = 0.9 - Math.PI / 2; t.add(glow); }
    t.lookAt(0, 0, 0); g.add(t);
  };
  tower(-12, -9); tower(12, -9); tower(-12.5, 9); tower(12.5, 9);
  // The control desk behind the cameras: monitors facing the director, who faces the stage.
  const ctrl = new THREE.Group(); ctrl.position.set(-9.6, 0, 15.5); ctrl.lookAt(0, 0, 0); g.add(ctrl);
  const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.9, 1.0), toon(0x5B4F7E)); desk.position.set(0, 0.45, 0); ctrl.add(desk);
  for (let k = 0; k < 3; k++) { const mon = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.65, 0.08), black); mon.position.set(-1.1 + k * 1.1, 1.3, 0.3); ctrl.add(mon); const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshBasicMaterial({ color: [0x38BDF8, 0xFF5C8A, 0x8B5CF6][k], side: THREE.DoubleSide })); scr.position.set(-1.1 + k * 1.1, 1.3, 0.25); ctrl.add(scr); }
  const chair = new THREE.Group(); chair.position.set(0.2, 0, -1.1);
  for (const dx of [-0.35, 0.35]) for (const dz of [-0.3, 0.3]) { const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), toon(0x8B6B4A)); lg.position.set(dx, 0.55, dz); chair.add(lg); }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.7), toon(0xC81E4A)); seat.position.y = 1.1; chair.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.06), toon(0xC81E4A)); back.position.set(0, 1.5, -0.33); chair.add(back);
  ctrl.add(chair);
  operator(ctrl, 0.2, -1.1, 0x38BDF8, 0); crew[crew.length - 1].g.position.y = 1.15;
  operator(ctrl, -1.3, -0.9, 0x8B5CF6, 0.2);
  // Equipment cases and cable coils by the cameras.
  for (const [x, z, w] of [[8.6, 14.8, 1.1], [9.8, 13.8, 0.8], [-3.2, 16.4, 0.9]]) { const cs = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.6), black); cs.position.set(x, 0.35, z); cs.rotation.y = 0.4; g.add(cs); const strap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.08, 0.62), toon(0xFFC93C)); strap.position.set(x, 0.5, z); strap.rotation.y = 0.4; g.add(strap); }
  for (const [x, z] of [[-4.4, 14.6], [4.6, 14.8], [1.6, 17]]) { const coil = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.06, 6, 20), dark); coil.rotation.x = Math.PI / 2; coil.position.set(x, 0.07, z); g.add(coil); }
  return g;
}
const crew = [];
scene.add(buildProduction());

// ── stages (look.ts THEMES): the room creator's pick. Same chibi toon style, different place ──
const THEME = {
  candy: { sky: ['#C9B8FF', '#FFD6E8', '#FFF1DC'], fog: 0xFFE4EE, ground: 0xFFE9C9, layers: [0xFFFFFF, 0xFFC7DD, 0xFFFFFF], frame: 0xFFFFFF, steps: [0xFFFFFF, 0xFFD6E8], dots: [PRO, CONTRA, GOLD, HOST], bunting: true, balloons: true },
  agora: { sky: ['#8CC8FF', '#CFE8FF', '#FFF4D6'], fog: 0xF2EAD8, ground: 0xEBDDBE, layers: [0xF7F3EA, 0xE4DCCB, 0xF7F3EA], frame: 0xF7F3EA, steps: [0xF7F3EA, 0xE4DCCB], dots: [0xD4A23C, 0x3B6EA5], bunting: false, balloons: false },
  keraton: { sky: ['#5B3FA8', '#E9866A', '#FFD9A8'], fog: 0xF2B48C, ground: 0xD9B88C, layers: [0x5A3A22, 0xFFF1DC, 0x6E4528], frame: 0x5A3A22, steps: [0x8B5A3C, 0xD9B07A], dots: [0xC9962E, 0x8B1E1E], bunting: false, balloons: false },
};
let themeName = '', themeExtras = null, banners = [];
function paintSky(stops) { const g = skyCanvas.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, stops[0]); gr.addColorStop(0.55, stops[1]); gr.addColorStop(1, stops[2]); g.fillStyle = gr; g.fillRect(0, 0, 2, 256); sky.needsUpdate = true; }
const kawungTex = canvasTex(256, (g, n) => {
  // Kawung batik: four-petal ovals around a dot, in sogan browns on cream.
  g.fillStyle = '#FFF1DC'; g.fillRect(0, 0, n, n);
  const c = 64; for (let yy = 0; yy < n; yy += c) for (let xx = 0; xx < n; xx += c) {
    const cx = xx + c / 2, cy = yy + c / 2;
    for (let k = 0; k < 4; k++) { g.save(); g.translate(cx, cy); g.rotate((k * Math.PI) / 2 + Math.PI / 4); g.fillStyle = k % 2 ? '#8B5A2B' : '#5A3A22'; g.beginPath(); g.ellipse(0, -15, 9, 15, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#FFF1DC'; g.beginPath(); g.ellipse(0, -15, 3, 7, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    g.fillStyle = '#C9962E'; g.beginPath(); g.arc(cx, cy, 4, 0, 7); g.fill();
  }
});
kawungTex.wrapS = kawungTex.wrapT = THREE.RepeatWrapping; kawungTex.repeat.set(10, 1);
function hill(g, x, z, r, color, sy = 0.55) { const h = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 14), toon(color)); h.scale.y = sy; h.position.set(x, 0, z); g.add(h); return h; }
const flames = [];
function flame(g, x, y, z, s = 1) { const f = new THREE.Group(); f.position.set(x, y, z); const outer = new THREE.Mesh(new THREE.ConeGeometry(0.22 * s, 0.6 * s, 10), new THREE.MeshBasicMaterial({ color: 0xFF7A1A })); outer.position.y = 0.3 * s; f.add(outer); const inner = new THREE.Mesh(new THREE.ConeGeometry(0.12 * s, 0.38 * s, 10), new THREE.MeshBasicMaterial({ color: 0xFFE27A })); inner.position.y = 0.22 * s; f.add(inner); g.add(f); flames.push(f); return f; }
// Scenery all the way round (the camera can swing 360 degrees): n items on a ring, skipping the arc right behind the
// default camera's view of the stage is not needed, so the ring is full; a deterministic jitter keeps it natural.
function ring(g, n, radius, make, jitter = 0.35) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.sin(i * 12.9898) * jitter * (Math.PI / n);
    const r = radius * (1 + Math.sin(i * 78.233) * 0.08);
    make(g, Math.cos(a) * r, Math.sin(a) * r, i);
  }
}
function buildCandy() {
  const g = new THREE.Group();
  // Gumdrop hills and a far skyline of cupcake houses, a donut wheel and lollipops.
  [[-22, -24, 6, 0xFF8FB8], [-9, -28, 7, 0xB89BFF], [8, -27, 6.5, 0x7FE3C4], [21, -24, 5.5, 0xFFD27A], [-30, -14, 5, 0x9BD8FF], [30, -14, 5, 0xFFB3DA]].forEach(([x, z, r, c]) => hill(g, x, z, r, c, 0.7));
  const lolly = (x, z, h, c) => { const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, h, 8), toon(0xFFFFFF)); stick.position.set(x, h / 2, z); g.add(stick); const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.35, 32), toon(c)); disc.rotation.x = Math.PI / 2; disc.position.set(x, h + 1.1, z); g.add(disc); const swirl = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.16, 8, 32), toon(0xFFFFFF)); swirl.position.set(x, h + 1.1, z + 0.18); g.add(swirl); };
  lolly(-15, -10, 4.5, 0xFF5C8A); lolly(15, -11, 5.2, 0x38BDF8); lolly(-18, 4, 3.6, 0xFFC93C); lolly(18, 5, 4, 0x8B5CF6);
  const cane = (x, z, flip) => { const grp = new THREE.Group(); grp.position.set(x, 0, z); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 4.2, 12), toon(0xFFFFFF)); pole.position.y = 2.1; grp.add(pole); for (let k = 0; k < 6; k++) { const st = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.07, 6, 16), toon(0xFF3B5C)); st.rotation.x = Math.PI / 2; st.position.y = 0.4 + k * 0.65; grp.add(st); } const hook = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.22, 10, 20, Math.PI), toon(0xFF3B5C)); hook.position.set(flip * 0.55, 4.2, 0); hook.rotation.y = flip > 0 ? 0 : Math.PI; grp.add(hook); g.add(grp); };
  cane(-13.5, 2, 1); cane(13.5, 2, -1);
  const donut = new THREE.Mesh(new THREE.TorusGeometry(3.2, 1.2, 16, 40), toon(0xF0B27A)); donut.position.set(-17, 6, -24); g.add(donut);
  const icing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 1.05, 16, 40, Math.PI * 1.9), toon(0xFF8FB8)); icing.position.set(-17, 6.2, -23.7); g.add(icing);
  const cupcake = (x, z, c) => { const base = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.1, 1.6, 16), toon(0xF0B27A)); base.position.set(x, 0.8, z); g.add(base); const top = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 12), toon(c)); top.scale.y = 0.8; top.position.set(x, 2.0, z); g.add(top); const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), toon(0xE11D48)); cherry.position.set(x, 3.2, z); g.add(cherry); };
  cupcake(13, -22, 0xFFFFFF); cupcake(17, -20, 0xB89BFF); cupcake(5, -25, 0xFFD27A);
  ring(g, 14, 34, (gg, x, z, i) => hill(gg, x, z, 5 + (i % 3) * 1.5, [0xFF8FB8, 0xB89BFF, 0x7FE3C4, 0xFFD27A, 0x9BD8FF][i % 5], 0.7));
  // Landmarks all round: giant ice-cream cones and donuts on the horizon.
  const cone = (x, z, c) => { const k = new THREE.Mesh(new THREE.ConeGeometry(1.6, 5, 16), toon(0xE0A060)); k.rotation.x = Math.PI; k.position.set(x, 2.5, z); g.add(k); for (const [dy, col] of [[5.4, c], [6.8, 0xFFFFFF]]) { const sc = new THREE.Mesh(new THREE.SphereGeometry(1.75, 18, 12), toon(col)); sc.position.set(x, dy, z); g.add(sc); } const cher = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), toon(0xE11D48)); cher.position.set(x, 8.6, z); g.add(cher); };
  const donutAt = (x, z, c) => { const d = new THREE.Mesh(new THREE.TorusGeometry(2.6, 1, 16, 36), toon(0xF0B27A)); d.position.set(x, 4.5, z); d.lookAt(0, 4.5, 0); g.add(d); const ic = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.88, 16, 36, Math.PI * 1.9), toon(c)); ic.position.copy(d.position); ic.lookAt(0, 4.5, 0); ic.translateZ(0.25); g.add(ic); };
  [[0.12, 'cone', 0xFF8FB8], [0.42, 'donut', 0xB89BFF], [0.6, 'cone', 0x7FE3C4], [0.88, 'donut', 0xFFD27A], [1.15, 'cone', 0x9BD8FF], [1.85, 'cone', 0xFFB3DA]].forEach(([f, kind, col]) => { const ang = f * Math.PI, x = Math.cos(ang) * 29, z = Math.sin(ang) * 29; kind === 'cone' ? cone(x, z, col) : donutAt(x, z, col); });
  ring(g, 10, 24, (gg, x, z, i) => { if (Math.abs(x) < 9 && z > 0) return; if (i % 2) cupcake(x, z, [0xFFFFFF, 0xB89BFF, 0xFFD27A][i % 3]); else lolly(x, z, 3.5 + (i % 3), [0xFF5C8A, 0x38BDF8, 0x8B5CF6][i % 3]); });
  // Sprinkles on the floor around the stage.
  for (let i = 0; i < 90; i++) { const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 10; const sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.25, 2, 6), toon([0xFF5C8A, 0x38BDF8, 0xFFC93C, 0x8B5CF6, 0x34D399][i % 5])); sp.position.set(Math.cos(a) * r, 0.05, Math.sin(a) * r); sp.rotation.set(Math.PI / 2, 0, Math.random() * 3); g.add(sp); }
  return g;
}
function buildAgora() {
  const g = new THREE.Group(); const marble = toon(0xF7F3EA), shade = toon(0xE4DCCB);
  // A half ring of Doric columns behind the stage, with an architrave and a pediment over the screen.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI + (i / 8) * Math.PI; const x = Math.cos(a) * 11.5, z = Math.sin(a) * 6 - 4;
    const col = new THREE.Group(); col.position.set(x, 0, z);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 6.4, 16), marble); shaft.position.y = 3.2; shaft.castShadow = true; col.add(shaft);
    for (let f = 0; f < 8; f++) { const fl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 6.2, 0.05), shade); const fa = (f / 8) * Math.PI * 2; fl.position.set(Math.cos(fa) * 0.46, 3.2, Math.sin(fa) * 0.46); col.add(fl); }
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.3, 1.2), marble); base.position.y = 0.15; col.add(base);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.35, 1.3), marble); cap.position.y = 6.55; col.add(cap);
    g.add(col);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(15, 0.7, 1.2), marble); arch.position.set(0, 8.7, -6.4); g.add(arch);
  const tri = new THREE.Shape(); tri.moveTo(-7.8, 0); tri.lineTo(7.8, 0); tri.lineTo(0, 2.4); tri.closePath();
  const ped = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 1, bevelEnabled: false }), marble); ped.position.set(0, 9.05, -6.9); g.add(ped);
  const tym = new THREE.Shape(); tym.moveTo(-6.6, 0); tym.lineTo(6.6, 0); tym.lineTo(0, 1.8); tym.closePath();
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(tym), toon(0x3B6EA5)); inner.position.set(0, 9.25, -5.88); g.add(inner);
  // Olive trees and amphorae.
  for (const [x, z] of [[-14, -2], [14, -2], [-12.5, 3], [12.5, 3]]) {
    const tr = new THREE.Group(); tr.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.6, 8), toon(0x8B6B4A)); trunk.position.y = 1.3; trunk.rotation.z = 0.12; tr.add(trunk);
    for (const [dx, dy, r] of [[0, 3, 1.3], [-0.8, 2.6, 0.9], [0.9, 2.7, 1]]) { const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), toon(0x8DA05A)); leaf.position.set(dx, dy, 0); tr.add(leaf); }
    g.add(tr);
  }
  const vase = (x, z) => { const pts = [[0, 0], [0.35, 0.05], [0.55, 0.5], [0.5, 1.0], [0.25, 1.3], [0.3, 1.55], [0.2, 1.6]].map(([a, b]) => new THREE.Vector2(a, b)); const v = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), toon(0xD9773A)); v.position.set(x, 0, z); v.scale.setScalar(1.3); g.add(v); const band = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.06, 6, 24), toon(0x2D2150)); band.rotation.x = Math.PI / 2; band.position.set(x, 0.95, z); g.add(band); };
  vase(-8, 5); vase(8, 5);
  // The horizon: blue mountains, an acropolis hill with a small Parthenon, cypress trees.
  [[-26, -30, 9, 0x9DB7D9], [-8, -34, 11, 0xA9C1E0], [14, -32, 10, 0x9DB7D9], [30, -26, 8, 0xB4C9E6]].forEach(([x, z, r, c]) => hill(g, x, z, r, c, 0.6));
  hill(g, 16, -24, 6, 0xC9B98F, 0.5);
  const temple = (x, y, z, sc, rot) => {
  const par = new THREE.Group(); par.position.set(x, y, z); par.scale.setScalar(sc); par.rotation.y = rot;
  const base = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 2.6), marble); par.add(base);
  for (let k = 0; k < 8; k++) for (const zz of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 1.6, 8), marble); c.position.set(-2.1 + k * 0.6, 1, zz); par.add(c); }
  const roofP = new THREE.Mesh(new THREE.BoxGeometry(5, 0.3, 2.6), marble); roofP.position.y = 1.95; par.add(roofP);
  const pedS = new THREE.Shape(); pedS.moveTo(-2.5, 0); pedS.lineTo(2.5, 0); pedS.lineTo(0, 0.7); pedS.closePath();
  const pedP = new THREE.Mesh(new THREE.ExtrudeGeometry(pedS, { depth: 2.6, bevelEnabled: false }), marble); pedP.position.set(0, 2.1, -1.3); par.add(pedP); g.add(par);
  };
  temple(16, 2.9, -24, 1, 0);
  // More temples all round for the 360-degree swing (facing the arena).
  for (const ang of [Math.PI * 0.15, Math.PI * 0.5, Math.PI * 0.85, Math.PI * 1.25]) { const x = Math.cos(ang) * 31, z = Math.sin(ang) * 31; hill(g, x, z, 5, 0xC9B98F, 0.5); temple(x, 2.4, z, 0.8, Math.atan2(-x, -z)); }
  const cypress = (x, z, h) => { const c = new THREE.Mesh(new THREE.ConeGeometry(0.7, h, 10), toon(0x3F6B3A)); c.position.set(x, h / 2, z); c.scale.x = 0.7; g.add(c); };
  [[-17, -12, 5], [-19, -8, 4], [17, -13, 5.5], [19.5, -9, 4.2], [-22, 0, 4.6], [22, 1, 4.8]].forEach(([x, z, h]) => cypress(x, z, h));
  ring(g, 12, 40, (gg, x, z, i) => hill(gg, x, z, 8 + (i % 3) * 2, [0x9DB7D9, 0xA9C1E0, 0xB4C9E6][i % 3], 0.6));
  ring(g, 16, 25, (gg, x, z, i) => { if (Math.abs(x) < 9 && z > 0) return; if (i % 3) cypress(x, z, 4 + (i % 4) * 0.6); else { const tr = new THREE.Group(); tr.position.set(x, 0, z); const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.4, 8), toon(0x8B6B4A)); trunk.position.y = 1.2; tr.add(trunk); const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), toon(0x8DA05A)); leaf.position.y = 2.9; tr.add(leaf); gg.add(tr); } });
  // A marble statue (a blob philosopher with a scroll) and two braziers with fire.
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), marble); plinth.position.set(-10.5, 0.7, -7); g.add(plinth);
  const statue = makeBlob(0xF7F3EA, 0.7); statue.g.position.set(-10.5, 1.4, -7); statue.g.rotation.y = 0.6; statue.setHat('beret'); statue.hat && statue.hat.traverse((o) => o.material && (o.material = marble)); g.add(statue.g);
  for (const x of [-6.8, 6.8]) { const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.4, 16), toon(0xB08D57)); bowl.position.set(x, 1.6, 6.2); g.add(bowl); const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.4, 8), toon(0x8C6A3E)); stand.position.set(x, 0.7, 6.2); g.add(stand); flame(g, x, 1.75, 6.2, 1.6); }
  return g;
}
function buildKeraton() {
  const g = new THREE.Group(); const wood = toon(0x6E4528), gold = toon(0xC9962E);
  // A joglo pavilion: four carved pillars and a stacked, steep tiled roof above the stage.
  for (const [x, z] of [[-7.6, -4.6], [7.6, -4.6], [-7.6, 3.6], [7.6, 3.6]]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 9.6, 10), wood); p.position.set(x, 4.8, z); p.castShadow = true; g.add(p);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 6, 16), gold); ring.rotation.x = Math.PI / 2; ring.position.set(x, 1.2, z); g.add(ring);
  }
  const roof1 = new THREE.Mesh(new THREE.ConeGeometry(12.5, 1.8, 4, 1, true), toon(0xB5523B, { side: THREE.DoubleSide })); roof1.rotation.y = Math.PI / 4; roof1.position.set(0, 10.4, -0.5); roof1.scale.set(1, 1, 0.75); g.add(roof1);
  const roof2 = new THREE.Mesh(new THREE.ConeGeometry(5.8, 3.4, 4), toon(0x9C4431)); roof2.rotation.y = Math.PI / 4; roof2.position.set(0, 12.4, -0.5); roof2.scale.set(1, 1, 0.75); g.add(roof2);
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), gold); top.position.set(0, 14.2, -0.5); g.add(top);
  // Gunungan (the wayang kayon) on both sides of the screen.
  const kayonTex = canvasTex(256, (c, n) => {
    const gr = c.createLinearGradient(0, 0, 0, n); gr.addColorStop(0, '#8B1E1E'); gr.addColorStop(1, '#3B1C0F'); c.fillStyle = gr; c.fillRect(0, 0, n, n);
    c.strokeStyle = '#E8B84A'; c.lineWidth = 5; c.beginPath(); c.moveTo(n / 2, n); c.lineTo(n / 2, n * 0.18); c.stroke();
    for (let k = 0; k < 7; k++) { const yy = n * (0.3 + k * 0.09); c.beginPath(); c.moveTo(n / 2, yy); c.quadraticCurveTo(n * (0.22 + k * 0.02), yy - 18, n * (0.12 + k * 0.03), yy - 34); c.moveTo(n / 2, yy); c.quadraticCurveTo(n * (0.78 - k * 0.02), yy - 18, n * (0.88 - k * 0.03), yy - 34); c.stroke(); }
    c.fillStyle = '#E8B84A'; c.beginPath(); c.arc(n / 2, n * 0.82, 16, 0, 7); c.fill();
  });
  const kayon = new THREE.Shape(); kayon.moveTo(-1.5, 0); kayon.lineTo(1.5, 0); kayon.quadraticCurveTo(1.7, 2.4, 0.9, 3.4); kayon.quadraticCurveTo(0.4, 4.2, 0, 4.9); kayon.quadraticCurveTo(-0.4, 4.2, -0.9, 3.4); kayon.quadraticCurveTo(-1.7, 2.4, -1.5, 0);
  const kGeo = new THREE.ShapeGeometry(kayon); kGeo.computeBoundingBox(); const bb = kGeo.boundingBox; const uv = kGeo.attributes.uv; const pos = kGeo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
  for (const x of [-8.6, 8.6]) { const k = new THREE.Mesh(kGeo, new THREE.MeshToonMaterial({ map: kayonTex, gradientMap: toonRamp, side: THREE.DoubleSide })); k.position.set(x, 0.3, -6); g.add(k); const edge = new THREE.Mesh(new THREE.ShapeGeometry(kayon), gold); edge.scale.setScalar(1.06); edge.position.set(x, 0.15, -6.05); g.add(edge); }
  // Gamelan gongs on their frames.
  for (const x of [-6.2, 6.2]) {
    const fr = new THREE.Group(); fr.position.set(x, 0, 4.8);
    for (const dx of [-0.9, 0.9]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.4, 0.18), toon(0x8B1E1E)); post.position.set(dx, 1.2, 0); fr.add(post); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.22, 0.22), gold); bar.position.y = 2.4; fr.add(bar);
    const gong = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.14, 24), gold); gong.rotation.x = Math.PI / 2; gong.position.y = 1.35; fr.add(gong);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), toon(0xE8B84A)); boss.position.set(0, 1.35, 0.1); fr.add(boss);
    fr.rotation.y = x < 0 ? 0.5 : -0.5; g.add(fr);
  }
  // Candi: Prambanan-style stone temples on the horizon, one tall between two small.
  const candi = (x, z, sc) => {
    const c = new THREE.Group(); c.position.set(x, 0, z); c.scale.setScalar(sc); const stone = toon(0x8C7B6B), dark2 = toon(0x6E6052);
    let yy = 0; for (const [w, h] of [[6, 1.2], [4.6, 1.6], [3.6, 2.4], [2.8, 1.4], [2.2, 1.2], [1.6, 1.1], [1.1, 1.0]]) { const tier = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), yy % 2 ? dark2 : stone); tier.position.y = yy + h / 2; c.add(tier); yy += h; }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 8), stone); spire.position.y = yy + 0.9; c.add(spire);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; const st = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.9, 8), dark2); st.position.set(Math.cos(a) * 2.3, 3.2, Math.sin(a) * 2.3); c.add(st); }
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.1), toon(0x2D2150)); door.position.set(0, 2.0, 2.31); c.add(door);
    g.add(c);
  };
  candi(0, -26, 1.6); candi(-11, -23, 1.0); candi(11, -23, 1.0);
  // More candi all round, so every direction of a 360-degree swing has a temple on the horizon.
  for (const ang of [Math.PI * 0.95, Math.PI * 0.05, Math.PI * 0.62, Math.PI * 0.38]) candi(Math.cos(ang) * 30, Math.sin(ang) * 30, ang > 0.3 && ang < 2.8 ? 1.2 : 0.9);
  // The horizon: a volcano with a smoke puff, rice-terrace hills, palm trees; torches by the stage.
  const volcano = new THREE.Mesh(new THREE.ConeGeometry(12, 11, 24, 1, true), toon(0x6E7F5A)); volcano.position.set(-24, 5.5, -36); g.add(volcano);
  const crater = new THREE.Mesh(new THREE.ConeGeometry(3.4, 2, 24), toon(0x5A4A3A)); crater.position.set(-24, 10.2, -36); g.add(crater);
  for (let k = 0; k < 4; k++) { const puff = new THREE.Mesh(new THREE.SphereGeometry(1.4 + k * 0.4, 12, 10), toon(0xEDE4DA)); puff.position.set(-24 + k * 1.2, 12.5 + k * 1.3, -36); g.add(puff); }
  for (let k = 0; k < 4; k++) { const terr = new THREE.Mesh(new THREE.CylinderGeometry(16 - k * 2.6, 16 - k * 2.4, 0.8, 32, 1, false, 0, Math.PI), toon([0x7DBA5A, 0x8FC86A, 0x6EAA4E, 0x9AD47A][k])); terr.position.set(22, 0.4 + k * 0.8, -30); terr.rotation.y = Math.PI; g.add(terr); }
  const palm = (x, z, h, lean) => { const p = new THREE.Group(); p.position.set(x, 0, z); p.rotation.z = lean; const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, h, 8), toon(0x9C7A50)); trunk.position.y = h / 2; p.add(trunk); for (let k = 0; k < 6; k++) { const fr = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.6, 4), toon(0x3E8E41)); const a = (k / 6) * Math.PI * 2; fr.position.set(Math.cos(a) * 1, h + 0.1, Math.sin(a) * 1); fr.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2); p.add(fr); } g.add(p); };
  [[-16, -10, 6, 0.1], [-19, -5, 5, -0.08], [16, -12, 6.5, -0.1], [19, -6, 5.2, 0.12], [-21, 3, 5.6, 0.06], [21, 4, 5.8, -0.06]].forEach(([x, z, h, l]) => palm(x, z, h, l));
  ring(g, 12, 38, (gg, x, z, i) => hill(gg, x, z, 7 + (i % 3) * 1.6, [0x7DBA5A, 0x8FC86A, 0x6EAA4E][i % 3], 0.5));
  ring(g, 16, 25, (gg, x, z, i) => { if (Math.abs(x) < 9 && z > 0) return; palm(x, z, 5 + (i % 3) * 0.7, Math.sin(i) * 0.12); });
  for (const x of [-5.6, 5.6]) for (const z of [5.4]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.2, 6), toon(0x5A3A22)); pole.position.set(x, 1.1, z); g.add(pole); const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.3, 10), toon(0xC9962E)); cup.position.set(x, 2.3, z); g.add(cup); flame(g, x, 2.42, z, 1.3); }
  // Umbul-umbul: tall bamboo poles with long banners, swaying.
  banners = [];
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1; const x = side * (12 + Math.floor(i / 2) * 1.8), z = -3 + Math.floor(i / 2) * 2.5;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 9, 6), toon(0xD9C27A)); pole.position.set(x, 4.5, z); pole.userData.sideX = x; g.add(pole);
    const bt = canvasTex(64, (c, n) => { const cols = [['#C81E4A', '#FFC93C', '#FFFFFF'], ['#1F7A4D', '#FFC93C', '#C81E4A'], ['#FFC93C', '#8B1E1E', '#FFFFFF']][i % 3]; for (let k = 0; k < 6; k++) { c.fillStyle = cols[k % 3]; c.fillRect(0, (k * n) / 6, n, n / 6 + 1); } });
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 5.5, 1, 8), new THREE.MeshToonMaterial({ map: bt, gradientMap: toonRamp, side: THREE.DoubleSide })); ban.position.set(x + 0.36, 5.6, z); ban.userData.sideX = x; g.add(ban); banners.push(ban);
  }
  return g;
}
function applyTheme(name) {
  if (!THEME[name]) name = 'candy';
  if (name === themeName) return; themeName = name;
  const T = THEME[name];
  paintSky(T.sky); scene.fog.color.setHex(T.fog); ground.material.color.setHex(T.ground);
  clouds.forEach((cl) => cl.children.forEach((pf) => pf.material.color.setHex(name === 'candy' ? 0xFFE0EF : name === 'keraton' ? 0xFFE3CF : 0xFFFFFF)));
  stageLayers.forEach((m, i) => { m.material.color.setHex(T.layers[i]); m.material.map = name === 'keraton' && i === 1 ? kawungTex : null; m.material.needsUpdate = true; });
  stageDots.forEach((d, i) => d.material.color.setHex(T.dots[i % T.dots.length]));
  frame.material.color.setHex(T.frame); skirt.material.color.setHex(T.frame); screenLegs.forEach((l) => l.material.color.setHex(T.frame));
  steps.forEach((st, i) => st.material.color.setHex(T.steps[i % 2]));
  bunting.visible = T.bunting; balloons.forEach((b) => (b.userData.themeOn = T.balloons));
  if (themeExtras) { scene.remove(themeExtras); themeExtras = null; banners = []; }
  flames.length = 0;
  themeExtras = name === 'agora' ? buildAgora() : name === 'keraton' ? buildKeraton() : buildCandy();
  if (themeExtras) scene.add(themeExtras);
}
applyTheme('candy');

// A simple boom-bap beat under rap battles (WebAudio, no files): kick, snare, hat at 90 bpm, quiet under the voices.
let beatCtx = null, beatTimer = null, beatOn = false;
const beatTrack = new Audio(); beatTrack.loop = true; beatTrack.volume = 0.22; beatTrack.crossOrigin = 'anonymous';
// Crowd effects made once with ElevenLabs Sound Effects (studio-audio.ts); silent until made, or while sound is off.
const sfxCache = {};
function sfx(name, vol = 0.5, delay = 0) {
  const url = CFG.sounds && CFG.sounds[name];
  if (!url || !soundOn) return;
  setTimeout(() => { const a = (sfxCache[name] = sfxCache[name] || new Audio(url)).cloneNode(); a.volume = vol; a.play().catch(() => {}); }, delay);
}
// Each format has its own crowd (2026-11-28): a debate claps politely, a rap crowd shouts, a court hears the gavel.
// [sound, volume, delay ms]; 'laughOrBoo' picks a playful boo about one time in three; 'pick' draws one sound from
// its weights, so the reaction after a speech varies (clap, a thoughtful hmm, an ooh…) instead of always clapping.
const CROWD = {
  debate: { speech: [['pick', 0.3, 0, { clap: 0.5, hmm: 0.35, ooh: 0.15 }]], round: [['bell', 0.45], ['clap', 0.45, 800]], end: [['fanfare', 0.5], ['applause', 0.5, 900]] },
  roast: { speech: [['laughOrBoo', 0.4]], round: [['bell', 0.45], ['laugh', 0.4, 700], ['cheer', 0.35, 1400]], end: [['fanfare', 0.5], ['applause', 0.5, 900]] },
  court: { speech: [['pick', 0.3, 0, { murmur: 0.7, gasp: 0.3 }]], round: [['gavel', 0.6], ['clap', 0.4, 900]], end: [['gavel', 0.6], ['applause', 0.5, 900]] },
  pitch: { speech: [['pick', 0.3, 0, { hmm: 0.5, clap: 0.35, ooh: 0.15 }]], round: [['bell', 0.45], ['cash', 0.5, 800], ['clap', 0.4, 1300]], end: [['fanfare', 0.5], ['applause', 0.5, 900]] },
  rap: { speech: [['hype', 0.4]], round: [['airhorn', 0.4], ['hype', 0.45, 600]], end: [['airhorn', 0.45], ['hype', 0.5, 600], ['applause', 0.4, 1800]] },
  forecast: { speech: [['pick', 0.3, 0, { hmm: 0.6, ooh: 0.4 }]], round: [], end: [['cash', 0.5], ['applause', 0.5, 700]] },
};
function crowdReact(moment) {
  const draw = (w) => { let r = Math.random(); for (const [k, p] of Object.entries(w)) { if ((r -= p) <= 0) return k; } return Object.keys(w)[0]; };
  for (const [name, vol, delay, w] of ((CROWD[MD.id] || CROWD.debate)[moment] || [])) { const n = name === 'laughOrBoo' ? (Math.random() < 0.3 ? 'boo' : 'laugh') : name === 'pick' ? draw(w) : name; sfx(n, vol, delay || 0); setCrowdMood(n, delay); }
}
// Paid stage ads (promos.ts): fetched every minute, one shown at a time for 9 seconds each.
let ads = [], adIdx = 0, adClosed = false;
// A boosted ad (featuredUntil) is in the rotation twice, so it shows twice as often.
async function loadAds() { try { const r = await fetch('/api/promos'); if (r.ok) { const list = (await r.json()).ads || []; ads = list.filter((a) => !a.owner || (a.quota || 0) > 0).flatMap((a) => (a.featuredUntil > Date.now() ? [a, a] : [a])); } } catch {} }
function rotateAd() {
  const el = $('ad');
  // A room on air has its own sponsor (taken from a listing's show quota); before that, the sponsors rotate.
  const a = ROOM_SPONSOR || (ads.length ? ads[adIdx++ % ads.length] : null);
  if (!a) { el.classList.add('hide'); drawBillboard(null); return; }
  drawBillboard(a);
  // The corner pill covers the HUD during a show: it appears only once the show is over and the last speech has ended
  // (the banners carry the sponsor meanwhile).
  if (adClosed || !(show && show.phase === 'over' && !current && !queue.length)) { el.classList.add('hide'); return; }
  el.innerHTML = '<button class="x" type="button" aria-label="Close">✕</button><small>📣 SPONSORED · ' + esc(a.by) + '</small>' + esc(a.text) + (a.link ? ' <u>' + esc(new URL(a.link).hostname) + ' ↗</u>' : '');
  if (a.link) el.setAttribute('href', a.link); else el.removeAttribute('href');
  el.querySelector('.x').onclick = (e) => { e.preventDefault(); e.stopPropagation(); adClosed = true; el.classList.add('hide'); };
  el.classList.remove('hide');
}
void loadAds().then(rotateAd); setInterval(loadAds, 60000); setInterval(rotateAd, 9000);
function rapBeat(on) {
  if (on === beatOn) return; beatOn = on;
  if (!on) { if (beatTimer) clearInterval(beatTimer); beatTimer = null; beatTrack.pause(); return; }
  // A ready-made beat when the studio has one (room picks it by its address, so a show keeps the same track).
  // The room's own beat when its creator picked one, else a studio beat picked by the room's address.
  // Only rap has music: beds under the other formats fought the voices (tried and dropped 2026-11-28); they get crowd sounds.
  if (MD.id !== 'rap') return;
  if (ROOM_BEAT) { beatTrack.src = ROOM_BEAT; beatTrack.play().catch(() => {}); return; }
  const beats = CFG.rapBeats || [];
  if (beats.length) { let h = 0; for (const ch of String(room || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; beatTrack.src = beats[h % beats.length]; beatTrack.play().catch(() => {}); return; }
  try { beatCtx = beatCtx || new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const ctx = beatCtx, gain = ctx.createGain(); gain.gain.value = 0.16; gain.connect(ctx.destination);
  const hit = (type, t) => {
    if (type === 'kick') { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); o.connect(g); g.connect(gain); o.start(t); o.stop(t + 0.22); return; }
    const len = type === 'snare' ? 0.15 : 0.04; const buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf; const f = ctx.createBiquadFilter(); f.type = type === 'snare' ? 'bandpass' : 'highpass'; f.frequency.value = type === 'snare' ? 1800 : 7000; const g = ctx.createGain(); g.gain.value = type === 'snare' ? 0.7 : 0.3; src.connect(f); f.connect(g); g.connect(gain); src.start(t);
  };
  let step = 0; const spb = 60 / 90 / 2;
  beatTimer = setInterval(() => { if (ctx.state !== 'running') return; const t = ctx.currentTime + 0.05; if (step % 8 === 0 || step % 8 === 5) hit('kick', t); if (step % 8 === 4) hit('snare', t); hit('hat', t); step++; }, spb * 1000);
}

// ── animation ─────────────────────────────────────────────────────────────
const clk = new THREE.Clock();
function animateBlob(b, t, speaking, phase) {
  b.talking += ((speaking ? 1 : 0) - b.talking) * 0.1;
  b.jump *= 0.965; b.sad *= 0.985;
  const hop = Math.abs(Math.sin(t * 8)) * b.jump * 0.9;
  const bob = Math.sin(t * 2.4 + phase) * 0.04 + b.talking * Math.abs(Math.sin(t * 9)) * 0.06;
  b.body.position.y = 1 + bob + hop - b.sad * 0.12;
  const sq = 1 + Math.sin(t * 2.4 + phase) * 0.03 + b.talking * Math.sin(t * 12) * 0.03;
  b.body.scale.set(1 / Math.sqrt(sq), 0.95 * sq, 0.92 / Math.sqrt(sq));
  b.crownG.position.y = 2.08 + bob + hop - b.sad * 0.12; b.crownG.rotation.y = Math.sin(t * 0.9 + phase) * 0.35; b.crownG.rotation.z = 0.12 + Math.sin(t * 1.7 + phase) * 0.05;
  // The shine and the cheeks ride with the body (they used to stay put while the body bounced under them).
  b.shine.position.y = 1.62 + bob + hop - b.sad * 0.12; b.blushes.forEach((bl) => (bl.position.y = 0.86 + bob + hop - b.sad * 0.14));
  b.eyes.forEach((e) => { e.position.y = 1.12 + bob + hop - b.sad * 0.14; e.scale.y = Math.sin(t * 1.3 + phase) > 0.985 ? 0.1 : 1; });
  const open = speaking ? 0.25 + Math.abs(Math.sin(t * 14) * Math.sin(t * 5.1)) * 1.3 : b.jump > 0.2 ? 1.2 : 0.25;
  b.mouth.scale.y += (open - b.mouth.scale.y) * 0.35; b.mouth.position.y = 0.74 + bob + hop - b.sad * 0.14;
  animateEffect(b.effect, t);
  if (b.hat && b.hat.userData.float) { b.hat.position.y = 2.45 + bob + hop + Math.sin(t * 2 + phase) * 0.06; b.hat.rotation.z = Math.sin(t * 1.3) * 0.08; }
  if (b.eyeKind === 'sparkle') b.eyes.forEach((e) => { if (e.userData.sparkle) e.userData.sparkle.scale.setScalar(0.6 + Math.abs(Math.sin(t * 4 + phase)) * 0.8); });
  b.arms.forEach((a, i) => { const s = i ? 1 : -1; a.position.y = 0.9 + bob + hop + (speaking ? Math.sin(t * 6 + i * 2) * 0.18 : 0) + b.jump * 0.5; a.rotation.z = s * (0.2 + b.talking * 0.4 + b.jump * 1.2); });
}
function frameLoop() {
  const t = clk.getElapsedTime(), now = performance.now();
  if (billboard.visible) billboard.children.forEach((bb) => { bb.rotation.z = bb.userData.z0 + Math.sin(t * 0.8 + bb.userData.sway) * 0.025; });
  const p = progress();
  if (current) {
    const words = $('line').querySelectorAll('span'); const n = Math.ceil(p * words.length);
    words.forEach((w, i) => w.classList.toggle('on', i < n));
    if (p >= 1) {
      const fin = current.x; current = null; $('cardPro').classList.remove('speaking'); $('cardContra').classList.remove('speaking'); shot = 'wide';
      // The crowd reacts to each speech: laughs (and the odd playful boo) for roasts, a cheer for rap verses; a drum
      // roll after the very last speech, before the result.
      crowdReact('speech');
      if (fin.round === 3 && fin.side === 'contra') sfx('drumroll', 0.45, 600);
      if (REPLAY && fin.side === 'contra') { revealed = Math.max(revealed, fin.round); firstLoad = false; if (rawShow) render(rawShow); }
      // A replay breathes between rounds (the score, the host's reason, the bell and the crowd), as a live show does
      // while the host judges; between the two speeches of one round it only pauses briefly.
      setTimeout(startNext, REPLAY ? (fin.side === 'contra' ? 5500 : 1800) : 900);
    }
  }
  animateBlob(pro, t, current && current.x.side === 'pro', 0);
  animateBlob(con, t, current && current.x.side === 'contra', 2);
  animateBlob(judge, t, false, 4);
  crew.forEach((b, i) => animateBlob(b, t, false, 5 + i));
  flames.forEach((f, i) => { const k = 1 + Math.sin(t * 9 + i * 1.7) * 0.12 + Math.sin(t * 13 + i) * 0.06; f.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); });
  judgePulse *= 0.97; judgeCloud.position.y = STAGE_Y + 2.6 + Math.sin(t * 1.4) * 0.15; judge.g.scale.setScalar(0.7 * (1 + judgePulse * 0.25));
  paddle.rotation.z = Math.sin(t * 5) * 0.15; if (judgePulse < 0.05) paddle.visible = false;
  cheer *= 0.985;
  animateCrowd(t, now);
  // Balloons right in front of the lens (when the viewer swings the camera to the side) are hidden.
  balloons.forEach((b) => { b.position.y += Math.sin(t * 0.8 + b.userData.phase) * 0.004; b.rotation.z = Math.sin(t * 0.7 + b.userData.phase) * 0.08; b.visible = b.userData.themeOn !== false && !(Math.abs(camera.position.x) > 5 && b.position.x * camera.position.x > 0); });
  banners.forEach((bn, i) => { bn.rotation.y = Math.sin(t * 1.3 + i) * 0.35; });
  // Tall side props (umbul-umbul poles) on the camera's side are hidden while the viewer swings the camera there.
  // Seen from behind, the big screen is only a wall: it hides while the camera is behind the stage.
  screenGroup.visible = camera.position.z > -3;
  if (themeExtras) themeExtras.children.forEach((o) => { if (o.userData.sideX !== undefined) o.visible = !(Math.abs(camera.position.x) > 5 && o.userData.sideX * camera.position.x > 0); });
  clouds.forEach((cl) => { cl.position.x += cl.userData.v * 0.01; if (cl.position.x > 26) cl.position.x = -26; });
  bunting.children.forEach((fl, i) => (fl.rotation.x = Math.sin(t * 2 + i) * 0.15));
  for (let i = confetti.length - 1; i >= 0; i--) { const m = confetti[i]; const u = m.userData; m.position.add(u.v); u.v.y -= 0.0007; m.rotation.x += u.s.x; m.rotation.y += u.s.y; m.rotation.z += u.s.z; if (--u.life <= 0 || m.position.y < 0) { scene.remove(m); confetti.splice(i, 1); } }
  if (shot === 'judge' && now > shotUntil) shot = current ? current.x.side : 'wide';
  const base = shots[shot] || shots.wide;
  const target = portrait() ? { p: base.p.clone().multiply(new THREE.Vector3(0.55, 1, 1.2)).add(new THREE.Vector3(0, 1, 0)), t: base.t.clone().multiply(new THREE.Vector3(0.6, 1, 1)) } : base;
  const sway = shot === 'wide' ? new THREE.Vector3(Math.sin(t * 0.18) * 1.6, Math.sin(t * 0.3) * 0.2, 0) : new THREE.Vector3(Math.sin(t * 0.5) * 0.2, 0, 0);
  // After the idle time the orbit glides back round to the front (yaw 0) before the show's own shots take over, so the
  // camera never cuts straight through the stage from behind.
  if (!orbit.on && now - orbit.last >= ORBIT_IDLE_MS && Math.abs(orbit.yaw) > 0.25 && orbit.last > 0) { orbit.gliding = true; orbit.yaw *= 0.95; orbit.last = now - ORBIT_IDLE_MS + 1; }
  else if (orbit.gliding && Math.abs(orbit.yaw) <= 0.25) { orbit.gliding = false; orbit.last = -1e9; }
  if (orbit.on || now - orbit.last < ORBIT_IDLE_MS) {
    const cp = Math.cos(orbit.pitch);
    const want = new THREE.Vector3(Math.sin(orbit.yaw) * orbit.r * cp, ORBIT_C.y + Math.sin(orbit.pitch) * orbit.r, Math.cos(orbit.yaw) * orbit.r * cp);
    camera.position.lerp(want, 0.25); camT.lerp(ORBIT_C, 0.2); camera.lookAt(camT);
  } else {
    camera.position.lerp(target.p.clone().add(sway), 0.03); camT.lerp(target.t, 0.05); camera.lookAt(camT);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frameLoop);
}
frameLoop();
</script>
</body>
</html>`;
