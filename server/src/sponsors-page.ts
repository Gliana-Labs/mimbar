import type { Ad } from './promos';
import { NAV_CSS, navHtml } from './site-nav';

/**
 * /sponsors: who is advertising on Mimbar right now (paid stage ads, promos.ts), with their links. Links carry
 * rel="sponsored nofollow" and show their domain, so nobody mistakes an ad for Mimbar itself.
 */
const esc = (t: string) => t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function sponsorsPage(ads: Ad[], fee: number): string {
  const cards = ads.length
    ? ads
        .map((a) => {
          const host = a.link ? new URL(a.link).hostname : '';
          const star = (a.featuredUntil ?? 0) > Date.now() ? `⚡ ${((a.boost ?? 0) / 1e6).toFixed(2)} BOOST · ` : '';
          // Rank badge (by total paid) and the row opens the sponsor's detail page.
          const r = (a as Ad & { rank?: number }).rank ?? 0;
          const badge = r ? `<span class="coin c${Math.min(r, 4)}">${r}</span>` : '';
          const paid = a.paid ? ` · ${(a.paid / 1e6).toFixed(2)} USDC` : '';
          const inner = `<span class="rk">${badge}</span><small>${star}📣 ${esc(a.by)}${paid}</small><p>${esc(a.text)}</p>${a.link ? `<u>${esc(host)}</u>` : ''}`;
          return `<a class="card${star ? ' star' : ''}${r && r <= 3 ? ' top' : ''}" href="/sponsors/${encodeURIComponent(a.id)}">${inner}</a>`;
        })
        .join('')
    : '<div class="card"><p>No sponsors right now. Yours could be the first.</p></div>';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mimbar sponsors</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root { --bg:#FFF6E9; --ink:#2D2150; --ink2:#5B4F7E; --muted:#8C82A8; --line:#EDE4FF; --host:#8B5CF6; --hostD:#6D28D9; --gold:#FFC93C; --goldD:#E0A20E; }
* { box-sizing:border-box; } body { margin:0; background:var(--bg); color:var(--ink); font-family:Fredoka, system-ui, sans-serif; }
main { max-width:880px; margin:0 auto; padding:28px 16px 64px; } h1 { font-size:clamp(30px,6vw,46px); margin:10px 0 6px; }
.lead { color:var(--ink2); font-size:18px; } /* Lists, not cards: one white panel, rows on alternating tints, the row under the pointer highlighted. */
.grid { background:#fff; border-radius:24px; overflow:hidden; margin-top:18px; }
.grid .card { border:0; border-radius:0; display:grid; grid-template-columns:minmax(160px,240px) 1fr auto; gap:16px; align-items:baseline; padding:16px 22px; box-shadow:none; }
.grid .card:nth-child(even) { background:#FFFBEA; } .grid .card.star { background:#FFF3CC; }
.grid .card p { margin:0; } .grid .card { grid-template-columns:56px minmax(160px,240px) 1fr auto; } /* Rank coins, drawn (medal emoji look different everywhere): gold, silver, bronze, then lavender. */ .coin { display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; font-weight:700; font-size:19px; border-bottom:4px solid; } .coin.c1 { background:#FFC93C; border-color:#E0A20E; color:#5A3B00; } .coin.c2 { background:#E3E6EE; border-color:#B8BECC; color:#3D4357; } .coin.c3 { background:#F2B48A; border-color:#C77E4E; color:#4A2410; } .coin.c4 { background:#EDE4FF; border-color:#D6C8FF; color:#5B21B6; } .coin.big { width:58px; height:58px; font-size:26px; } .rankrow { display:flex; align-items:center; gap:12px; } .rankrow b { color:var(--ink2); }  .rk { text-align:center; } .grid .card.top { background:#FFF7DA; } .grid .card.star { border-left:8px solid var(--gold); }
@media (max-width:700px) { .rk { text-align:left; } }
@media (max-width:700px) { .grid .card { grid-template-columns:1fr; gap:4px; } }
.card.star { border-color:var(--gold); box-shadow:0 5px 0 var(--goldD); } .card { background:#fff; border:4px solid var(--line); border-radius:22px; padding:14px 16px; } .card small { color:var(--muted); font-weight:700; letter-spacing:.06em; }
.card p { font-size:18px; font-weight:600; margin:8px 0; } a.card { text-decoration:none; color:inherit; } a.card:hover { background:#FFF3CC; } .card u { color:var(--hostD); font-weight:700; }
.note { background:#FFF3CC; border:3px solid var(--gold); border-radius:18px; padding:12px 16px; color:var(--ink2); margin-top:24px; }
${NAV_CSS}
@media (min-width:1700px) { main { max-width:1240px; } body { font-size:18px; } }
</style></head><body>${navHtml('sponsors')}<main>
<h1>📣 Sponsors</h1>
<p class="lead">Projects and people backing Mimbar. Every sponsor stays listed here; sponsors with shows left also appear on the banners of the rooms going on air.</p>
<div class="grid">${cards}</div>
<div class="note">Become a sponsor in the Mimbar app: <b>Me → Promote</b>. <b>${fee.toFixed(2)} USDC</b> on Solana lists you here forever and puts your banner on <b>10 shows</b>; top up anytime for 10 more. The list is ranked by total spent: #1 is whoever spent the most. Climb with a boost of any amount (0.50 USDC or more); it adds to your total and puts your banner first on the next rooms for an hour. Sponsors pass a content check; links must be https.</div>
</main></body></html>`;
}

/** /sponsors/<id>: one sponsor: rank, message, link, what it paid, its show quota, and the rooms its banner was in. */
export function sponsorDetailPage(d: Ad & { rank: number; sponsors: number; roomsShown: { room: string; topic: string; mode: string; phase: string }[] }): string {
  const host = d.link ? new URL(d.link).hostname : '';
  const badge = d.rank ? `<span class="coin c${Math.min(d.rank, 4)} big">${d.rank}</span>` : '';
  const rooms = d.roomsShown.length
    ? d.roomsShown.map((r) => `<a class="card" href="/watch/${encodeURIComponent(r.room)}${r.phase === 'over' ? '?replay=1' : ''}"><p>${esc(r.topic)}</p><small>${esc(r.mode)} · ${esc(r.phase)}</small></a>`).join('')
    : '<div class="card"><p>No rooms yet: its banner goes up on the next rooms to go on air.</p></div>';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" href="/icon-192.png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.by)} · Mimbar sponsor</title>
<link href="https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root { --bg:#FFF6E9; --ink:#2D2150; --ink2:#5B4F7E; --muted:#8C82A8; --line:#EDE4FF; --host:#7C3AED; --hostD:#5B21B6; --gold:#FFC93C; --goldD:#E0A20E; }
* { box-sizing:border-box; } body { margin:0; background:var(--bg); color:var(--ink); font-family:Fredoka, system-ui, sans-serif; font-size:18px; }
main { max-width:880px; margin:0 auto; padding:24px 16px 64px; }
${NAV_CSS}
/* Rank coins, drawn (medal emoji look different everywhere): gold, silver, bronze, then lavender. */
.coin { display:inline-flex; align-items:center; justify-content:center; width:40px; height:40px; border-radius:50%; font-weight:700; font-size:19px; border-bottom:4px solid; }
.coin.c1 { background:#FFC93C; border-color:#E0A20E; color:#5A3B00; } .coin.c2 { background:#E3E6EE; border-color:#B8BECC; color:#3D4357; }
.coin.c3 { background:#F2B48A; border-color:#C77E4E; color:#4A2410; } .coin.c4 { background:#EDE4FF; border-color:#D6C8FF; color:#5B21B6; }
.coin.big { width:58px; height:58px; font-size:26px; } .rankrow { display:flex; align-items:center; gap:12px; } .rankrow b { color:var(--ink2); }
.rank { display:inline-block; background:var(--gold); border-radius:999px; padding:8px 18px; font-weight:700; font-size:20px; }
h1 { font-size:clamp(32px,6vw,52px); line-height:1.05; margin:16px 0 8px; } .msg { font-size:clamp(20px,2.4vw,26px); font-weight:600; margin:0 0 12px; } .about { color:var(--ink2); line-height:1.55; margin:0 0 20px; max-width:38em; }
.btn { display:inline-block; background:var(--host); color:#fff; text-decoration:none; font-weight:700; border-radius:999px; padding:13px 22px; box-shadow:0 5px 0 var(--hostD); }
.facts { display:flex; flex-wrap:wrap; gap:10px; margin:22px 0; } .facts span { background:#fff; border:3px solid var(--line); border-radius:16px; padding:8px 14px; font-weight:600; }
h2 { font-size:28px; margin:36px 0 12px; }
.list { background:#fff; border-radius:22px; overflow:hidden; } .list .card { display:block; padding:14px 18px; text-decoration:none; color:inherit; } .list .card:nth-child(even) { background:#FBF8FF; } .list .card:hover { background:var(--line); }
.list p { margin:0; font-weight:600; } .list small { color:var(--muted); }
.note { margin-top:28px; color:var(--ink2); } .note a { color:var(--hostD); font-weight:700; }
</style></head><body>${navHtml('sponsors')}<main>
${badge ? `<div class="rankrow">${badge}<b>of ${d.sponsors} sponsors</b></div>` : ''}
<h1>${esc(d.by)}</h1>
<p class="msg">${esc(d.text)}</p>
${d.about ? `<p class="about">${esc(d.about)}</p>` : ''}
${d.link ? `<a class="btn" href="${esc(d.link)}" target="_blank" rel="noopener nofollow sponsored">Visit ${esc(host)} ↗</a>` : ''}
<div class="facts">${d.paid ? `<span>💰 ${(d.paid / 1e6).toFixed(2)} USDC paid</span>` : ''}${d.shown ? `<span>🎬 on ${d.shown} show${d.shown === 1 ? '' : 's'} so far</span>` : ''}</div>
<h2>Rooms its banner was in</h2>
<div class="list">${rooms}</div>
<p class="note">The ranking is by total paid (listing, top-ups and boosts). Climb it from the app: <b>Me → Promote</b>. <a href="/sponsors">← All sponsors</a></p>
</main></body></html>`;
}
