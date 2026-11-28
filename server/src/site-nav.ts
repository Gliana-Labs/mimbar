/**
 * The website's one navigation bar, shared by the landing page, /play and /sponsors: the wordmark, four plain links
 * and the app download as the one action. Same look as the app: cream, Fredoka, the chunky candy button.
 */
export const APK_URL = 'https://github.com/Gliana-Labs/mimbar/releases/latest/download/mimbar.apk';

export const NAV_CSS = `
.sitenav { position:sticky; top:0; z-index:20; background:var(--bg, #FFF6E9); display:flex; align-items:center; gap:clamp(12px,2.4vw,32px); padding:12px clamp(16px,3vw,40px); }
.sitenav .wm { display:flex; align-items:center; gap:10px; text-decoration:none; color:#2D2150; font-weight:700; font-size:24px; margin-right:auto; }
.sitenav .links { display:flex; gap:clamp(12px,2vw,28px); }
.sitenav .links a { color:#2D2150; text-decoration:none; font-weight:600; font-size:16px; padding:6px 2px; white-space:nowrap; border-bottom:3px solid transparent; transition:border-color .2s, color .2s; }
.sitenav .links a:hover, .sitenav .links a:focus-visible, .sitenav .links a[aria-current="page"] { border-color:#FFC93C; }
.sitenav .get { background:#7C3AED; color:#fff; text-decoration:none; font-weight:700; font-size:16px; padding:10px 18px; border-radius:999px; box-shadow:0 5px 0 #5B21B6; transition:transform .08s, box-shadow .08s; white-space:nowrap; }
.sitenav .get:active { transform:translateY(4px); box-shadow:0 1px 0 #5B21B6; }
@media (max-width:820px) { .sitenav { flex-wrap:wrap; row-gap:6px; } .sitenav .links { order:3; width:100%; overflow-x:auto; gap:18px; } .sitenav .links a { font-size:16px; } }
`;

const LOGO = `<svg width="36" height="36" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 12 C76 12 90 32 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 32 24 12 50 12 Z" fill="#8B5CF6"/><ellipse cx="36" cy="46" rx="7" ry="9" fill="#2D2150"/><ellipse cx="64" cy="46" rx="7" ry="9" fill="#2D2150"/><circle cx="38.5" cy="43" r="2.6" fill="#fff"/><circle cx="66.5" cy="43" r="2.6" fill="#fff"/><path d="M42 62 Q50 70 58 62" stroke="#2D2150" stroke-width="4" stroke-linecap="round" fill="none"/></svg>`;

export function navHtml(active: 'home' | 'play' | 'sponsors'): string {
  const cur = (k: string) => (k === active ? ' aria-current="page"' : '');
  return `<nav class="sitenav" aria-label="Main"><a class="wm" href="/">${LOGO}Mimbar</a>
<div class="links"><a href="/#formats">Formats</a><a href="/play"${cur('play')}>Watch &amp; bet</a><a href="/sponsors"${cur('sponsors')}>Sponsors</a><a href="/#judges">For judges</a></div>
<a class="get" href="${APK_URL}">⬇ Get the app</a></nav>`;
}
