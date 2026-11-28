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
          const status = !a.owner ? '' : (a.quota ?? 0) > 0 ? ` · on air: ${a.quota} show${a.quota === 1 ? '' : 's'} left` : ' · listed';
          const star = (a.featuredUntil ?? 0) > Date.now() ? '⭐ FEATURED · ' : '';
          // The whole row is the link when the sponsor has one.
          const inner = `<small>${star}📣 ${esc(a.by)}${status}</small><p>${esc(a.text)}</p>${a.link ? `<u>${esc(host)} ↗</u>` : ''}`;
          return a.link
            ? `<a class="card${star ? ' star' : ''}" href="${esc(a.link)}" target="_blank" rel="noopener nofollow sponsored">${inner}</a>`
            : `<div class="card${star ? ' star' : ''}">${inner}</div>`;
        })
        .join('')
    : '<div class="card"><p>No sponsors right now. Yours could be the first.</p></div>';
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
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
.grid .card p { margin:0; }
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
<div class="note">Become a sponsor in the Mimbar app: <b>Me → Promote</b>. <b>${fee.toFixed(2)} USDC</b> on Solana lists you here forever and puts your banner on <b>10 shows</b>; top up anytime for 10 more. Boost to the top of this page for 0.50 USDC an hour. Sponsors pass a content check; links must be https.</div>
</main></body></html>`;
}
