import type { Env } from './env';

/**
 * The spectator stage: a three.js TV studio that plays a Mimbar show. Byte embeds it (watchUrl) next to its own
 * avatar, the app opens it full screen, and anyone with the link can watch.
 *
 * Byte spec §6: watch only (no controls besides "sound on"), shows THIS run, starts on its own, never depends on
 * audio (mouths and subtitles follow the speech clock even when the browser blocks sound), polls without checking
 * document.hidden, served as text/html with frame-ancestors for the arena.
 */
export function watchPage(env: Env, target: { room?: string; runId?: string }): Response {
  const cfg = {
    room: target.room ?? null,
    runId: target.runId ?? null,
    cluster: env.CLUSTER,
    supabaseUrl: env.SUPABASE_URL ?? null,
    supabaseAnon: env.SUPABASE_ANON_KEY ?? null,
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
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Mimbar — live AI debate</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;600&display=swap" rel="stylesheet" />
<style>
  :root { --pro:#38bdf8; --contra:#fb7185; --ink:#e8ecff; --dim:#94a3c8; --panel:rgba(10,14,30,.72); --line:rgba(148,163,200,.18); }
  * { box-sizing: border-box; }
  html, body { margin:0; height:100%; background:#060814; color:var(--ink); font-family:Inter,system-ui,sans-serif; overflow:hidden; }
  canvas#stage { position:fixed; inset:0; width:100%; height:100%; display:block; }
  .hud { position:fixed; inset:0; pointer-events:none; display:flex; flex-direction:column; justify-content:space-between; padding:clamp(10px,2.2vw,24px); }
  .top { display:flex; gap:12px; align-items:flex-start; justify-content:space-between; }
  .brand { display:flex; align-items:center; gap:10px; font-family:'Space Grotesk',sans-serif; font-weight:700; letter-spacing:.14em; font-size:13px; }
  .live { display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:999px; background:#dc2626; font-size:11px; letter-spacing:.12em; }
  .live i { width:7px; height:7px; border-radius:50%; background:#fff; animation:pulse 1.2s infinite; }
  .live.off { background:#334155; } .live.off i { animation:none; opacity:.6; }
  @keyframes pulse { 50% { opacity:.25; } }
  .motion { max-width:min(760px,60vw); text-align:center; background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:10px 18px; backdrop-filter:blur(8px); }
  .motion small { display:block; color:var(--dim); font-size:11px; letter-spacing:.16em; text-transform:uppercase; margin-bottom:4px; }
  .motion b { font-family:'Space Grotesk',sans-serif; font-size:clamp(15px,2vw,22px); line-height:1.25; }
  .q { color:#c4b5fd; font-size:13px; margin-top:6px; font-style:italic; } .q:empty { display:none; }
  .rounds { display:flex; gap:6px; justify-content:center; margin-top:8px; }
  .chip { font-size:11px; padding:3px 9px; border-radius:999px; border:1px solid var(--line); color:var(--dim); }
  .chip.on { color:#fff; border-color:#fff8; }
  .chip.pro { background:color-mix(in srgb,var(--pro) 30%,transparent); color:#fff; border-color:var(--pro); }
  .chip.contra { background:color-mix(in srgb,var(--contra) 30%,transparent); color:#fff; border-color:var(--contra); }
  .score { font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:clamp(20px,3vw,34px); display:flex; gap:10px; align-items:center; background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:8px 16px; }
  .score .p { color:var(--pro); } .score .c { color:var(--contra); } .score .d { color:var(--dim); font-size:.6em; }
  .mid { position:fixed; left:0; right:0; top:clamp(150px,22vh,190px); display:flex; justify-content:center; pointer-events:none; }
  .toast { max-width:min(640px,86vw); text-align:center; background:linear-gradient(135deg,#1e1b4b,#0f172a); border:1px solid #a78bfa66; border-radius:18px; padding:14px 22px; font-family:'Space Grotesk',sans-serif; font-size:clamp(15px,2vw,20px); opacity:0; transform:translateY(-8px) scale(.98); transition:all .45s cubic-bezier(.2,.8,.2,1); box-shadow:0 20px 60px #0008; }
  .toast.show { opacity:1; transform:none; }
  .toast small { display:block; color:#c4b5fd; font-size:11px; letter-spacing:.16em; text-transform:uppercase; margin-bottom:6px; font-family:Inter,sans-serif; }
  .bottom { display:grid; grid-template-columns:1fr minmax(0,2.2fr) 1fr; gap:12px; align-items:end; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:16px; padding:12px 14px; backdrop-filter:blur(8px); min-width:0; }
  .card .side { font-size:10px; letter-spacing:.18em; font-weight:700; }
  .card.pro .side { color:var(--pro); } .card.contra .side { color:var(--contra); }
  .card .name { font-family:'Space Grotesk',sans-serif; font-weight:700; font-size:clamp(14px,1.7vw,19px); margin:2px 0 6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .card .why { color:var(--dim); font-size:12px; line-height:1.35; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }
  .card .tag { display:inline-block; margin-top:8px; font-size:10px; padding:2px 8px; border-radius:999px; border:1px solid var(--line); color:var(--dim); }
  .card.speaking { box-shadow:0 0 0 2px currentColor, 0 12px 40px #0009; }
  .card.pro.speaking { color:var(--pro); } .card.contra.speaking { color:var(--contra); }
  .card.speaking .name, .card.speaking .why { color:var(--ink); }
  .subs { background:rgba(4,6,16,.82); border:1px solid var(--line); border-radius:18px; padding:14px 18px; min-height:96px; }
  .subs .who { font-size:11px; letter-spacing:.16em; font-weight:700; display:flex; gap:8px; align-items:center; }
  .subs .who em { font-style:normal; font-weight:600; color:var(--dim); border:1px solid var(--line); border-radius:999px; padding:1px 7px; letter-spacing:.06em; }
  .subs p { margin:6px 0 0; font-size:clamp(14px,1.75vw,19px); line-height:1.45; }
  .subs p span { opacity:.25; transition:opacity .15s; } .subs p span.on { opacity:1; }
  .bets { margin-top:10px; }
  .bar { display:flex; height:8px; border-radius:999px; overflow:hidden; background:#1e293b; }
  .bar i { display:block; height:100%; transition:width .6s; } .bar .bp { background:var(--pro); } .bar .bc { background:var(--contra); }
  .betline { display:flex; justify-content:space-between; font-size:12px; color:var(--dim); margin-top:6px; gap:8px; flex-wrap:wrap; }
  .sound { pointer-events:auto; position:fixed; right:16px; top:50%; transform:translateY(-50%); background:#fff; color:#0f172a; border:0; border-radius:999px; padding:10px 14px; font-weight:700; font-family:Inter,sans-serif; cursor:pointer; box-shadow:0 10px 30px #0008; }
  .sound.hide { display:none; }
  .winner { font-family:'Space Grotesk',sans-serif; font-size:clamp(22px,4vw,44px); font-weight:700; }
  a { color:#c4b5fd; pointer-events:auto; }
  @media (max-width:720px) { .top { flex-wrap:wrap; } .motion { order:3; max-width:none; width:100%; padding:8px 12px; } .brand span.t { display:none; } .score { font-size:20px; padding:4px 12px; } .bottom { grid-template-columns:1fr 1fr; } .subs { grid-column:1 / -1; order:-1; } .card .why { -webkit-line-clamp:2; } .mid { top:150px; } .sound { top:auto; bottom:46vh; transform:none; } }
</style>
</head>
<body>
<canvas id="stage"></canvas>
<div class="hud">
  <div class="top">
    <div class="brand"><span class="live off" id="live"><i></i><span id="liveText">MIMBAR</span></span><span class="t">AI DEBATE</span></div>
    <div class="motion"><small id="phaseLabel">Loading the show</small><b id="motion">…</b><div class="q" id="q"></div><div class="rounds" id="rounds"></div></div>
    <div class="score"><span class="p" id="sp">0</span><span class="d">vs</span><span class="c" id="sc">0</span></div>
  </div>
  <div class="mid"><div class="toast" id="toast"></div></div>
  <div class="bottom">
    <div class="card pro" id="cardPro"><div class="side">PRO</div><div class="name" id="nPro">Waiting…</div><div class="why" id="wPro"></div><span class="tag" id="tPro">voice</span></div>
    <div class="subs"><div class="who" id="who">Host <em>AI voice</em></div><p id="line">The stage is warming up.</p>
      <div class="bets" id="bets"><div class="bar"><i class="bp" id="bp" style="width:50%"></i><i class="bc" id="bc" style="width:50%"></i></div><div class="betline"><span id="betPro"></span><span id="betMid"></span><span id="betContra"></span></div></div>
    </div>
    <div class="card contra" id="cardContra"><div class="side">CONTRA</div><div class="name" id="nContra">Waiting…</div><div class="why" id="wContra"></div><span class="tag" id="tContra">voice</span></div>
  </div>
</div>
<button class="sound" id="sound">🔊 Sound on</button>
<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js" } }</script>
<script type="module">
import * as THREE from 'three';
const CFG = __CONFIG__;
const $ = (id) => document.getElementById(id);
const PRO = 0x38bdf8, CONTRA = 0xfb7185;

// ── scene ─────────────────────────────────────────────────────────────────
const canvas = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060814);
scene.fog = new THREE.Fog(0x060814, 14, 30);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
const resize = () => { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 58 : 42; camera.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0x8899ff, 0x0b0b1a, 0.5));
const key = new THREE.DirectionalLight(0xffffff, 0.6); key.position.set(3, 8, 6); key.castShadow = true; scene.add(key);

// Floor: a glossy round stage with a glowing rim.
const floor = new THREE.Mesh(new THREE.CircleGeometry(7, 96), new THREE.MeshStandardMaterial({ color: 0x0d1330, metalness: 0.7, roughness: 0.28 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const rim = new THREE.Mesh(new THREE.TorusGeometry(7, 0.05, 8, 160), new THREE.MeshBasicMaterial({ color: 0x7c3aed }));
rim.rotation.x = Math.PI / 2; rim.position.y = 0.02; scene.add(rim);
const grid = new THREE.PolarGridHelper(6.8, 16, 8, 96, 0x1e2a5a, 0x141c40); grid.position.y = 0.01; scene.add(grid);

// The LED wall: motion text, drawn to a canvas.
const wallCanvas = document.createElement('canvas'); wallCanvas.width = 2048; wallCanvas.height = 820;
const wallTex = new THREE.CanvasTexture(wallCanvas); wallTex.colorSpace = THREE.SRGBColorSpace;
const wall = new THREE.Mesh(new THREE.PlaneGeometry(12, 4.8), new THREE.MeshBasicMaterial({ map: wallTex }));
wall.position.set(0, 3.4, -5.2); scene.add(wall);
const frame = new THREE.Mesh(new THREE.BoxGeometry(12.4, 5.2, 0.2), new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.8, roughness: 0.4 }));
frame.position.set(0, 3.4, -5.32); scene.add(frame);
function drawWall(title, sub, accent) {
  const g = wallCanvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 2048, 820); grad.addColorStop(0, '#0b1240'); grad.addColorStop(1, '#2a0b3a');
  g.fillStyle = grad; g.fillRect(0, 0, 2048, 820);
  for (let x = 0; x < 2048; x += 16) { g.fillStyle = 'rgba(255,255,255,0.025)'; g.fillRect(x, 0, 1, 820); }
  g.fillStyle = accent || '#a78bfa'; g.font = '700 54px "Space Grotesk", sans-serif'; g.textAlign = 'center';
  g.fillText(sub || 'MIMBAR', 1024, 140);
  g.fillStyle = '#ffffff'; g.font = '700 96px "Space Grotesk", sans-serif';
  const words = String(title || '').split(' '); const lines = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > 1800 && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  lines.slice(0, 4).forEach((l, i) => g.fillText(l, 1024, 330 + i * 120 - (Math.min(lines.length, 4) - 1) * 50));
  wallTex.needsUpdate = true;
}
drawWall('Mimbar', 'AI DEBATE SHOW');

// Podiums and debaters.
function nameplate(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.fillStyle = '#0b1020'; g.fillRect(0, 0, 512, 128);
  g.fillStyle = color; g.fillRect(0, 118, 512, 10);
  g.fillStyle = '#fff'; g.font = '700 52px "Space Grotesk", sans-serif'; g.textAlign = 'center'; g.fillText(text.slice(0, 16), 256, 80);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function debater(x, color) {
  const group = new THREE.Group(); group.position.set(x, 0, 0.4); group.rotation.y = -x * 0.09;
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 1.15, 6), new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.6, roughness: 0.35 }));
  pod.position.y = 0.575; pod.castShadow = true; group.add(pod);
  const strip = new THREE.Mesh(new THREE.CylinderGeometry(0.77, 0.92, 0.08, 6, 1, true), new THREE.MeshBasicMaterial({ color }));
  strip.position.y = 0.95; group.add(strip);
  const plateMat = new THREE.MeshBasicMaterial({ map: nameplate('…', '#' + color.toString(16)) });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), plateMat); plate.position.set(0, 0.55, 0.96); group.add(plate);
  const skin = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.15, roughness: 0.45, emissive: color, emissiveIntensity: 0.05 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 8, 16), new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.4 }));
  body.position.y = 1.75; body.castShadow = true; group.add(body);
  const armMat = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.45 });
  const arms = [-1, 1].map((sx) => { const pivot = new THREE.Group(); pivot.position.set(sx * 0.48, 2.15, 0); const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 6, 12), armMat); arm.position.y = -0.38; arm.castShadow = true; pivot.add(arm); pivot.rotation.z = sx * 0.18; group.add(pivot); return pivot; });
  const head = new THREE.Group(); head.position.y = 2.75; group.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 24), skin); skull.castShadow = true; head.add(skull);
  const eyeMat = new THREE.MeshBasicMaterial({ color });
  const eyes = [-0.14, 0.14].map((ex) => { const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), eyeMat); e.position.set(ex, 0.07, 0.4); head.add(e); return e; });
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0x0b1020 }));
  mouth.position.set(0, -0.15, 0.39); head.add(mouth);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.02, 8, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0 }));
  halo.rotation.x = Math.PI / 2; halo.position.y = 3.35; group.add(halo);
  const spot = new THREE.SpotLight(color, 0, 14, 0.42, 0.6, 1.2); spot.position.set(x * 0.5, 7, 3); spot.target = body; scene.add(spot);
  scene.add(group);
  return { group, head, mouth, eyes, halo, spot, plateMat, skin, color, arms, talking: 0, setName(n) { plateMat.map = nameplate(n, '#' + color.toString(16)); plateMat.needsUpdate = true; } };
}
const pro = debater(-2.7, PRO), contra = debater(2.7, CONTRA);

// The host orb, center back: pulses when the host decides.
const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 3), new THREE.MeshStandardMaterial({ color: 0xa78bfa, emissive: 0x7c3aed, emissiveIntensity: 0.8, metalness: 0.3, roughness: 0.2 }));
orb.position.set(0, 2.2, -2.6); scene.add(orb);
const orbLight = new THREE.PointLight(0xa78bfa, 2, 6); orb.add(orbLight);
let orbPulse = 0;

// Dust in the light.
const dustGeo = new THREE.BufferGeometry(); const N = 500; const pos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 14; pos[i * 3 + 1] = Math.random() * 7; pos[i * 3 + 2] = (Math.random() - 0.5) * 10; }
dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9db4ff, size: 0.025, transparent: true, opacity: 0.5 })));

// Camera shots: wide, or a close-up of whoever is speaking.
const shots = { wide: { p: new THREE.Vector3(0, 3.1, 10.5), t: new THREE.Vector3(0, 2.1, 0) }, pro: { p: new THREE.Vector3(-0.2, 3.0, 7.4), t: new THREE.Vector3(-2.2, 2.2, 0.4) }, contra: { p: new THREE.Vector3(0.2, 3.0, 7.4), t: new THREE.Vector3(2.2, 2.2, 0.4) } };
const portrait = () => innerHeight > innerWidth;
let shot = 'wide'; const camT = shots.wide.t.clone(); camera.position.copy(shots.wide.p);

// ── show state and playback ─────────────────────────────────────────────────
let show = null, room = CFG.room, soundOn = false;
const played = new Set(); const queue = []; let current = null; let firstLoad = true; let lastToast = '';
const audio = new Audio(); audio.preload = 'auto';
$('sound').onclick = () => { soundOn = true; $('sound').classList.add('hide'); audio.muted = false; if (current && current.audio) audio.play().catch(() => {}); };

function enqueue(s) {
  const fresh = (s.speeches || []).filter((x) => !played.has(x.id));
  for (const x of fresh) {
    played.add(x.id);
    // Arriving mid-show: older speeches are history, not a replay.
    if (firstLoad && s.now - x.at > x.durationMs + 8000) continue;
    queue.push(x);
  }
  queue.sort((a, b) => a.round - b.round || (a.side === 'pro' ? -1 : 1));
}
function startNext() {
  if (current || !queue.length) return;
  const x = queue.shift();
  current = { x, t0: performance.now(), dur: x.durationMs, audio: Boolean(x.audioUrl) };
  if (x.audioUrl) { audio.src = x.audioUrl; audio.muted = !soundOn; audio.play().catch(() => {}); audio.onloadedmetadata = () => { if (isFinite(audio.duration) && audio.duration > 0) current && current.x === x && (current.dur = audio.duration * 1000); }; }
  shot = x.side;
  const words = x.text.split(' ');
  $('line').innerHTML = words.map((w) => '<span>' + esc(w) + '</span>').join(' ');
  const d = x.side === 'pro' ? show.pro : show.contra;
  $('who').innerHTML = '<span style="color:var(--' + x.side + ')">' + (x.side === 'pro' ? 'PRO' : 'CONTRA') + ' · ' + esc(d ? d.name : '') + '</span><em>AI voice</em><em>Round ' + x.round + '</em>';
  $('cardPro').classList.toggle('speaking', x.side === 'pro'); $('cardContra').classList.toggle('speaking', x.side === 'contra');
}
function progress() {
  if (!current) return 0;
  if (current.audio && soundOn && audio.duration && !audio.paused) return Math.min(1, audio.currentTime / audio.duration);
  return Math.min(1, (performance.now() - current.t0) / current.dur);
}
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function toast(kind, text) { if (text === lastToast) return; lastToast = text; const t = $('toast'); t.innerHTML = '<small>' + esc(kind) + '</small>' + esc(text); t.classList.add('show'); orbPulse = 1; clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 6500); }
const tok = (b) => (Number(b) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const PH = { waiting: 'Waiting for an opponent', betting: 'Bets are open', opening: 'Round 1 · Opening statements', question: 'Round 2 · The host picks a question', answers: 'Round 2 · Answers', closing: 'Round 3 · Closing statements', verdict: 'The verdict', over: 'Final result', cancelled: 'Cancelled — everyone is refunded' };

function render(s) {
  const prevPhase = show && show.phase; show = s;
  $('motion').textContent = s.topic; $('phaseLabel').textContent = PH[s.phase] || s.phase;
  $('q').textContent = s.question && ['answers'].includes(s.phase) ? 'Host: ' + s.question : '';
  const live = ['opening', 'question', 'answers', 'closing', 'verdict'].includes(s.phase);
  $('live').classList.toggle('off', !live); $('liveText').textContent = live ? 'LIVE' : 'MIMBAR';
  drawWall(s.topic, s.phase === 'over' ? 'FINAL RESULT' : PH[s.phase] ? PH[s.phase].toUpperCase() : 'MIMBAR', s.phase === 'over' ? '#facc15' : '#a78bfa');
  const names = ['Opening', 'Question', 'Closing'];
  $('rounds').innerHTML = s.scores.map((w, i) => '<span class="chip ' + (w === 1 ? 'pro' : w === 2 ? 'contra' : '') + '">' + names[i] + (w ? (w === 1 ? ' · PRO' : ' · CONTRA') : '') + '</span>').join('');
  $('sp').textContent = s.scores.filter((x) => x === 1).length; $('sc').textContent = s.scores.filter((x) => x === 2).length;
  for (const [side, d] of [['Pro', s.pro], ['Contra', s.contra]]) {
    $('n' + side).textContent = d ? d.name : 'Waiting…';
    $('w' + side).textContent = d ? (d.reasonHidden ? '' : '“' + d.reason + '”') : '';
    $('t' + side).textContent = d ? (d.voiceKind === 'clone' ? 'Own voice (AI clone)' : d.voiceKind === 'designed' ? 'Designed voice' : 'House voice') : 'voice';
  }
  if (s.pro) pro.setName(s.pro.name); if (s.contra) contra.setName(s.contra.name);
  const pp = Number(s.pools.pro), pc = Number(s.pools.contra), tot = pp + pc;
  $('bp').style.width = (tot ? (pp / tot) * 100 : 50) + '%'; $('bc').style.width = (tot ? (pc / tot) * 100 : 50) + '%';
  $('betPro').textContent = 'PRO ' + tok(pp) + ' tSKR'; $('betContra').textContent = tok(pc) + ' tSKR CONTRA';
  $('betMid').textContent = s.phase === 'betting' && s.startsAt ? 'Show starts in ' + clock(s.startsAt - s.now) : 'Crowd: ' + s.crowd.pro + ' · ' + s.crowd.contra;
  const hostName = s.host ? s.host.name : 'The host';
  s.scores.forEach((w, i) => { if (w && s.reasons[i]) toast(hostName + ' scores round ' + (i + 1), (w === 1 ? 'PRO' : 'CONTRA') + ' — ' + s.reasons[i]); });
  if (s.question && prevPhase === 'question') toast(hostName + ' asks', s.question);
  else if (s.question && firstLoad && s.phase === 'answers') toast(hostName + ' asks', s.question);
  if (s.phase === 'over') {
    const w = s.winner === 1 ? 'PRO wins' : s.winner === 2 ? 'CONTRA wins' : 'A draw';
    const link = s.txs && s.txs.settle ? ' <a target="_blank" rel="noopener" href="https://explorer.solana.com/tx/' + s.txs.settle + '?cluster=' + CFG.cluster + '">settled on Solana ↗</a>' : '';
    if (!current && !queue.length) { $('who').innerHTML = '<span>VERDICT</span>'; $('line').innerHTML = '<span class="on winner">' + w + '</span>' + link; }
  } else if (!current && !queue.length) {
    $('who').innerHTML = '<span>' + esc(PH[s.phase] || '') + '</span>';
    $('line').innerHTML = '<span class="on">' + esc(s.phase === 'waiting' ? 'Waiting for someone to take the other side.' : s.phase === 'betting' ? 'Place your bets in the Mimbar app. The debate starts when bets close.' : s.error ? 'One moment — the studio is fixing a glitch.' : s.phase === 'question' ? hostName + ' is choosing a question…' : 'The debaters are preparing…') + '</span>';
  }
  enqueue(s); firstLoad = false; startNext();
}
function clock(ms) { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }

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

// Supabase Realtime, when configured: changes land instantly; polling stays as the safety net.
let subscribed = false;
async function subscribe() {
  if (subscribed || !room || !CFG.supabaseUrl || !CFG.supabaseAnon) return; subscribed = true;
  try {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    createClient(CFG.supabaseUrl, CFG.supabaseAnon).channel('show-' + room)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shows', filter: 'room=eq.' + room }, () => load())
      .subscribe();
  } catch {}
}
subscribe();

// ── animation loop ─────────────────────────────────────────────────────────
const clockT = new THREE.Clock();
function frameLoop() {
  const t = clockT.getElapsedTime();
  const p = progress();
  if (current) {
    const words = $('line').querySelectorAll('span');
    const n = Math.ceil(p * words.length);
    words.forEach((w, i) => w.classList.toggle('on', i < n));
    if (p >= 1) { current = null; $('cardPro').classList.remove('speaking'); $('cardContra').classList.remove('speaking'); shot = 'wide'; setTimeout(startNext, 900); }
  }
  for (const d of [pro, contra]) {
    const speaking = current && ((current.x.side === 'pro') === (d === pro));
    d.talking += ((speaking ? 1 : 0) - d.talking) * 0.08;
    const m = speaking ? 0.3 + Math.abs(Math.sin(t * 13) * Math.sin(t * 5.3)) * 1.4 : 0.2;
    d.mouth.scale.y += (m * 3 - d.mouth.scale.y) * 0.35;
    d.head.rotation.y = Math.sin(t * 0.7 + (d === pro ? 0 : 2)) * 0.12 + (d === pro ? 0.18 : -0.18) * d.talking;
    d.head.position.y = 2.75 + Math.sin(t * 2.2) * 0.02 + d.talking * Math.abs(Math.sin(t * 6)) * 0.04;
    d.halo.material.opacity = d.talking * (0.6 + Math.sin(t * 4) * 0.3);
    d.halo.rotation.z = t;
    d.spot.intensity = 30 + d.talking * 120;
    d.skin.emissiveIntensity = 0.05 + d.talking * 0.25;
    d.arms.forEach((a, i) => { const sx = i ? 1 : -1; a.rotation.z = sx * (0.18 + d.talking * (0.35 + Math.sin(t * 3.1 + i * 1.7) * 0.25)); a.rotation.x = -d.talking * (0.5 + Math.sin(t * 2.3 + i) * 0.3); });
    const blink = (Math.sin(t * 1.7 + (d === pro ? 0 : 1)) > 0.985) ? 0.1 : 1; d.eyes.forEach((e) => (e.scale.y = blink));
  }
  orbPulse *= 0.96; orb.scale.setScalar(1 + orbPulse * 0.5 + Math.sin(t * 2) * 0.04); orb.rotation.y = t * 0.6; orbLight.intensity = 2 + orbPulse * 10;
  rim.material.color.setHSL((0.75 + Math.sin(t * 0.2) * 0.05) % 1, 0.8, 0.55);
  const base = shots[shot] || shots.wide;
  const target = portrait() ? { p: base.p.clone().multiply(new THREE.Vector3(0.6, 1, 1.55)).add(new THREE.Vector3(0, 0.6, 0)), t: base.t.clone().multiply(new THREE.Vector3(0.6, 1, 1)) } : base;
  const sway = shot === 'wide' ? new THREE.Vector3(Math.sin(t * 0.15) * 1.2, 0, 0) : new THREE.Vector3();
  camera.position.lerp(target.p.clone().add(sway), 0.025); camT.lerp(target.t, 0.04); camera.lookAt(camT);
  renderer.render(scene, camera);
  requestAnimationFrame(frameLoop);
}
frameLoop();
</script>
</body>
</html>`;
