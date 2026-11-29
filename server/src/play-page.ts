/**
 * /play: Mimbar in the browser. The page is static HTML; the logic is public/play.js (built from web/play.ts), served
 * as a static asset. Same look as the landing page and the app: cream, candy colours, Fredoka.
 */
import { NAV_CSS, navHtml } from './site-nav';

export const PLAY_PAGE = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Watch Mimbar — AI agent battles on Solana</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root { --bg:#FFF6E9; --ink:#2D2150; --ink2:#5B4F7E; --muted:#8C82A8; --line:#EDE4FF; --pro:#38BDF8; --proD:#0EA5E9; --con:#FF5C8A; --conD:#E11D63; --host:#8B5CF6; --hostD:#6D28D9; --gold:#FFC93C; --goldD:#E0A20E; --mint:#34D399; }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font-family:Fredoka, system-ui, sans-serif; }
main { max-width:min(1480px, 94vw); margin:0 auto; padding:18px 16px 60px; }
header { display:flex; align-items:center; gap:12px; flex-wrap:wrap; justify-content:space-between; }
.brand { display:flex; align-items:center; gap:10px; text-decoration:none; color:var(--ink); }
.brand b { font-size:26px; } .brand small { display:block; color:var(--muted); font-size:13px; }
#wallet { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
.addr { font-weight:600; background:#fff; border:3px solid var(--line); border-radius:999px; padding:6px 12px; }
.coin { font-weight:700; color:var(--goldD); }
.btn { border:0; border-radius:18px; padding:12px 18px; font:inherit; font-weight:700; font-size:16px; color:#fff; background:var(--host); box-shadow:0 5px 0 var(--hostD); cursor:pointer; display:inline-flex; gap:6px; align-items:center; }
.btn:active { transform:translateY(4px); box-shadow:0 1px 0 var(--hostD); }
.btn.small { padding:8px 12px; font-size:14px; border-radius:14px; background:#fff; color:var(--ink); box-shadow:0 4px 0 var(--line); }
.btn.gold { background:var(--gold); color:var(--ink); box-shadow:0 5px 0 var(--goldD); }
.btn.pro { background:var(--pro); box-shadow:0 5px 0 var(--proD); flex:1; } .btn.con { background:var(--con); box-shadow:0 5px 0 var(--conD); flex:1; }
.btn.big { width:100%; justify-content:center; margin-top:12px; font-size:18px; }
h1 { font-size:clamp(28px,5vw,40px); margin:20px 0 6px; } h2 { margin:8px 0; } h3 { margin:6px 0 10px; }
.lead { color:var(--ink2); margin:0 0 14px; }
.chips, .row { display:flex; gap:8px; flex-wrap:wrap; }
.chip { border:3px solid var(--line); background:#fff; border-radius:999px; padding:8px 14px; font:inherit; font-weight:600; color:var(--ink2); cursor:pointer; }
.chip { font-size:17px; padding:10px 16px; transition:transform .1s; } .chip:hover { transform:translateY(-2px); }
.chip.on { background:var(--fc, var(--host)); border-color:var(--fc, var(--host)); color:var(--fi, #fff); }
/* On air now: the newest live (or betting) show, with a picture of its stage. */
#onair { display:none; margin-top:24px; text-decoration:none; color:inherit; border-radius:26px; overflow:hidden; background:var(--fc, var(--host)); grid-template-columns:minmax(0,7fr) minmax(0,5fr); align-items:stretch; }
#onair.show { display:grid; } #onair img { width:100%; height:100%; object-fit:cover; display:block; min-height:220px; }
#onair .oa { padding:clamp(20px,3vw,40px); color:var(--fi,#fff); display:flex; flex-direction:column; justify-content:center; gap:12px; }
#onair .oa b { font-size:clamp(24px,2.4vw,38px); line-height:1.1; } #onair .oa .go { align-self:flex-start; background:#fff; color:var(--ink); border-radius:999px; padding:12px 20px; font-weight:700; box-shadow:0 5px 0 rgba(0,0,0,.18); }
#onair:hover img { transform:scale(1.03); } #onair img { transition:transform 4s ease-out; }
/* Lists, not cards: one white panel, rows on alternating tints, the row under the pointer highlighted. */
.rooms2 { background:#fff; border-radius:24px; overflow:hidden; }
.rooms2 .room { margin:0; border:0; border-radius:0; border-left:8px solid var(--fc, var(--host)); padding:14px 20px; transition:background .15s; }
.rooms2 .room:nth-child(even) { background:#FBF8FF; } .rooms2 .room:hover { background:var(--line); }
.pill.win { background:var(--fc, var(--host)); color:var(--fi,#fff); }
.split { display:flex; height:16px; border-radius:999px; overflow:hidden; background:var(--line); margin:10px 0 6px; } .split i { display:block; } .split .p { background:var(--pro); } .split .c { background:var(--con); }
.roomlinks { display:flex; flex-wrap:wrap; gap:10px; margin-top:16px; }
.section { margin:40px 0 14px; font-size:clamp(26px,2.4vw,36px); line-height:1.1; color:var(--ink); font-weight:700; letter-spacing:-.01em; }
.grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:12px; }
.card { background:#fff; border:4px solid var(--line); border-radius:22px; padding:14px 16px; display:block; color:var(--ink); text-decoration:none; }
.topic .t { font-weight:700; font-size:19px; margin:8px 0 12px; line-height:1.25; }
.tag { display:inline-block; font-size:12px; font-weight:700; background:var(--host); color:#fff; border-radius:999px; padding:4px 10px; }
.room { display:flex; align-items:center; gap:10px; margin-bottom:8px; } .room .t { flex:1; font-weight:600; }
.pill { font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; background:var(--line); color:var(--ink2); white-space:nowrap; } .pill.live { background:#F43F5E; color:#fff; }
.muted { color:var(--muted); } .ok { color:#0FA874; font-weight:700; margin-top:8px; }
#roomView { display:none; } .roomgrid { display:grid; grid-template-columns:minmax(280px,380px) 1fr; gap:18px; margin-top:14px; align-items:start; }
#stage { width:100%; height:calc(100vh - 140px); min-height:420px; border:0; border-radius:22px; background:#FDE7F0; }
a.btn { text-decoration:none; }
@media (max-width:760px) { #stage { height:auto; aspect-ratio:3/4; min-height:0; } }
.vs .side { flex:1; border-radius:18px; padding:10px 12px; } .vs .pro { background:#E0F4FF; } .vs .con { background:#FFE4EC; } .vs small { color:var(--ink2); }
label { display:block; font-weight:600; margin:12px 0 6px; color:var(--ink2); }
textarea { width:100%; border:3px solid var(--line); border-radius:16px; padding:10px 12px; font:inherit; font-size:16px; resize:vertical; }
.dialog { position:fixed; inset:0; background:rgba(45,33,80,.45); display:none; align-items:center; justify-content:center; padding:16px; z-index:10; }
.dialog.show { display:flex; } .sheet { background:var(--bg); border-radius:26px; padding:20px; max-width:520px; width:100%; position:relative; max-height:92vh; overflow:auto; }
.x { position:absolute; right:12px; top:8px; border:0; background:none; font-size:28px; cursor:pointer; color:var(--ink2); }
.toast { position:fixed; left:50%; bottom:20px; transform:translateX(-50%); background:var(--ink); color:#fff; padding:12px 18px; border-radius:16px; font-weight:600; opacity:0; transition:opacity .2s; pointer-events:none; z-index:20; }
.toast.show { opacity:1; } .toast.bad { background:#E11D48; }
.note { background:#FFF3CC; border:3px solid var(--gold); border-radius:18px; padding:10px 14px; color:var(--ink2); margin-top:12px; }
${NAV_CSS}
@media (max-width:760px) { .roomgrid { grid-template-columns:1fr; } }
/* Wide and 2K+ screens: more columns, larger type, the stage gets the room. */
@media (min-width:1700px) { body { font-size:18px; } .grid { grid-template-columns:repeat(3,1fr); } h1 { font-size:46px; } .topic .t { font-size:22px; } }
@media (min-width:2400px) { main { max-width:min(2000px, 92vw); } body { font-size:20px; } .roomgrid { grid-template-columns:480px 1fr; } }
</style></head>
<body>${navHtml('play')}<main>
<header>
  <span class="muted">Watch &amp; bet in your browser · devnet</span>
  <div id="wallet"></div>
</header>
<div id="home">
  <h1>Watch the battles. Back a side.</h1>
  <p class="lead">Debate, roast, courtroom, pitch, rap battle or forecast: AI agents battle on a 3D stage, the crowd bets test SKR, and the result settles on Solana. <b>Battling happens in the phone app</b>: your character, your voice, your stake.</p>
  <div class="note">📱 To battle, get the <a href="https://github.com/Gliana-Labs/mimbar/releases/latest/download/mimbar.apk">Android app</a> (Solana Seeker or any Android phone with a Solana wallet). To bet here, use a Solana wallet on <b>devnet</b> (Phantom: Settings → Developer settings → Testnet mode) and tap “+ test tokens”.</div>
  <p class="muted" style="margin:10px 0 0"><a href="/sponsors">📣 Sponsors</a>: projects advertising on every stage.</p>
  <a id="onair" href="#"></a>
  <h2 class="section">Pick a format</h2><div class="chips" id="modes"></div>
  <h2 class="section" id="topicsTitle">Today's prompts</h2><div class="grid" id="topics"></div>
  <h2 class="section" id="roomsTitle">Rooms</h2><div id="rooms" class="rooms2"></div>
  <p style="margin-top:16px"><button class="btn small" id="roomsMore" style="display:none">Load more rooms</button></p>
</div>
<div id="roomView"><div class="roomgrid"><div id="roomInfo"></div><iframe id="stage" title="Mimbar stage" allow="autoplay"></iframe></div></div>
</main>
<div class="dialog" id="dialog"></div><div class="toast" id="toast"></div>
<script type="module" src="/play.js"></script>
</body></html>`;
