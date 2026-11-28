/**
 * Mimbar in the browser (/play): the core loop with a desktop or browser wallet (Phantom, Solflare, Backpack… through
 * Wallet Standard): free test tokens, pick a format and a prompt, open or join a room, bet, claim, watch on the 3D
 * stage. The phone app (Seeker, Mobile Wallet Adapter) keeps the rest: characters, the shop, voices.
 *
 * Same program and same server as the app: transactions are built with the Codama client (src/generated) and signed by
 * the wallet; the server only hears about them through /api/rooms/sync, which checks everything against the chain.
 * Bundled by web/build.mjs into public/play.js (served as a static asset).
 */
import { getWallets } from '@wallet-standard/app';
import type { Wallet, WalletAccount } from '@wallet-standard/base';
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getTransactionEncoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Instruction,
  type TransactionSigner,
} from '@solana/kit';
import {
  fetchMaybeBet,
  fetchMaybeRoom,
  findBetPda,
  findRoomPda,
  findVaultPda,
  getClaimBetInstructionAsync,
  getClaimStakeInstructionAsync,
  getPlaceBetInstructionAsync,
} from '../src/generated/index';

type Side = 'pro' | 'contra';
interface ModeInfo { id: string; name: string; emoji: string; noun: string; sides: Record<Side, string>; rounds: string[]; reasonHint: string }
interface Topic { id: string; text: string }
interface Debater { wallet: string; name: string; reason: string }
interface Show { room: string; featuredUntil?: number; boostAmount?: number; mode?: string; theme?: string; topic: string; phase: string; stake: string; mint: string; pro: Debater | null; contra: Debater | null; winner: number; pools: { pro: string; contra: string; bettors: number }; readyAt: number | null; updatedAt: number }

const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const CHAIN = 'solana:devnet';
const $ = (id: string) => document.getElementById(id)!;
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const tok = (b: string | number | bigint) => (Number(b) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
async function ataOf(owner: Address, mint: Address) {
  const enc = getAddressEncoder();
  return (await getProgramDerivedAddress({ programAddress: ATA_PROGRAM, seeds: [enc.encode(owner), enc.encode(TOKEN_PROGRAM), enc.encode(mint)] }))[0];
}

let cfg: { rpc: string; mint: string; modes: ModeInfo[]; betWindowSeconds: number };
let rpc: ReturnType<typeof createSolanaRpc>;
let wallet: Wallet | null = null;
let account: WalletAccount | null = null;
let mode = 'debate';
let topics: Record<string, Topic[]> = {};
const modeOf = (id?: string) => cfg.modes.find((m) => m.id === (id || 'debate')) ?? cfg.modes[0];

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!r.ok) throw new Error(j.detail || j.error || `HTTP ${r.status}`);
  return j as T;
}

function toast(text: string, ok = true) {
  const t = $('toast');
  t.textContent = text; t.className = 'toast show ' + (ok ? 'ok' : 'bad');
  clearTimeout((toast as unknown as { h?: number }).h);
  (toast as unknown as { h?: number }).h = window.setTimeout(() => (t.className = 'toast'), 5000);
}

// ── wallet ──
function solanaWallets() {
  return getWallets().get().filter((w) => w.chains.some((c) => c.startsWith('solana:')) && ('solana:signAndSendTransaction' in w.features || 'solana:signTransaction' in w.features));
}
function renderWalletButton() {
  const el = $('wallet');
  if (account) {
    el.innerHTML = `<span class="addr">${esc(account.address.slice(0, 4))}…${esc(account.address.slice(-4))}</span><span class="coin" id="bal">…</span><button class="btn small gold" id="faucet">+ test tokens</button>`;
    $('faucet').onclick = () => void faucet();
    void refreshBalance();
    return;
  }
  const ws = solanaWallets();
  el.innerHTML = ws.length
    ? ws.map((w, i) => `<button class="btn small" data-w="${i}"><img src="${esc(w.icon)}" alt="" width="18" height="18"> ${esc(w.name)}</button>`).join('')
    : '<span class="muted">Install a Solana wallet (Phantom, Solflare, Backpack) and switch it to <b>devnet</b>.</span>';
  el.querySelectorAll<HTMLButtonElement>('[data-w]').forEach((b) => (b.onclick = () => void connect(ws[Number(b.dataset.w)])));
}
async function connect(w: Wallet) {
  try {
    const feat = w.features['standard:connect'] as { connect: () => Promise<{ accounts: readonly WalletAccount[] }> };
    const { accounts } = await feat.connect();
    if (!accounts.length) throw new Error('No account shared');
    wallet = w; account = accounts[0];
    renderWalletButton(); await renderRooms();
  } catch (e) {
    toast(`Could not connect: ${(e as Error).message}`, false);
  }
}
async function refreshBalance() {
  if (!account) return;
  const r = await rpc.getTokenAccountBalance(await ataOf(address(account.address), address(cfg.mint))).send().catch(() => null);
  const el = document.getElementById('bal');
  if (el) el.textContent = `🪙 ${r ? Number(r.value.uiAmountString).toLocaleString() : 0} tSKR`;
}
async function faucet() {
  if (!account) return;
  try {
    const r = await api<{ tokens: number; usdc?: number }>('/api/faucet', { wallet: account.address });
    toast(`+${r.tokens} tSKR and a little devnet SOL on the way`);
    setTimeout(() => void refreshBalance(), 4000);
  } catch (e) {
    toast((e as Error).message, false);
  }
}

/** Builds the transaction with the wallet as fee payer, has the wallet sign and send it, and waits for confirmation. */
async function sendTx(build: (signer: TransactionSigner) => Promise<Instruction[]>): Promise<string> {
  if (!wallet || !account) throw new Error('Connect a wallet first');
  const signer = createNoopSigner(address(account.address));
  const ixs = await build(signer);
  const { value: bh } = await rpc.getLatestBlockhash().send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
  );
  const tx = compileTransaction(msg);
  const bytes = new Uint8Array(getTransactionEncoder().encode(tx));
  let sig: string;
  const sas = wallet.features['solana:signAndSendTransaction'] as { signAndSendTransaction?: (...i: { account: WalletAccount; transaction: Uint8Array; chain: string }[]) => Promise<{ signature: Uint8Array }[]> } | undefined;
  if (sas?.signAndSendTransaction) {
    const [out] = await sas.signAndSendTransaction({ account, transaction: bytes, chain: CHAIN });
    sig = getBase58Decoder().decode(out.signature);
  } else {
    const st = wallet.features['solana:signTransaction'] as { signTransaction: (...i: { account: WalletAccount; transaction: Uint8Array; chain: string }[]) => Promise<{ signedTransaction: Uint8Array }[]> };
    const [out] = await st.signTransaction({ account, transaction: bytes, chain: CHAIN });
    const b64 = btoa(String.fromCharCode(...out.signedTransaction)) as ReturnType<typeof getBase64EncodedWireTransaction>;
    sig = await rpc.sendTransaction(b64, { encoding: 'base64' }).send();
  }
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([sig as never]).send();
    const st = value[0];
    if (st?.err) throw new Error('The transaction failed on-chain');
    if (st && (st.confirmationStatus === 'confirmed' || st.confirmationStatus === 'finalized')) return sig;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Not confirmed yet: check the room again in a moment');
}

// ── formats and prompts ──
// Battling (create, join) is phone-only since 2026-11-28, to make the app the place to battle; the web watches,
// bets and claims, and each prompt links to the app.
const APK = 'https://github.com/Gliana-Labs/mimbar/releases/latest/download/mimbar.apk';
// Each format in its own colour, as on the landing page and in the app: [field, ink].
const FCOL: Record<string, [string, string]> = { debate: ['#7C3AED', '#fff'], roast: ['#FF5C8A', '#2D2150'], court: ['#FFC93C', '#2D2150'], pitch: ['#34D399', '#2D2150'], rap: ['#38BDF8', '#2D2150'], forecast: ['#2D2150', '#fff'] };
const fstyle = (id?: string) => { const [f, i] = FCOL[id ?? 'debate'] ?? FCOL.debate; return `--fc:${f};--fi:${i}`; };
function renderModes() {
  $('modes').innerHTML = cfg.modes.map((m) => `<button class="chip ${m.id === mode ? 'on' : ''}" style="${fstyle(m.id)}" data-m="${m.id}">${m.emoji} ${esc(m.name)}</button>`).join('');
  $('modes').querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m!; renderModes(); renderTopics(); void renderRooms(); }));
}
function renderTopics() {
  const md = modeOf(mode);
  const list = topics[mode] ?? [];
  $('topicsTitle').textContent = `Today's ${md.noun}s`;
  $('topics').innerHTML = list.length
    ? list.map((t, i) => `<div class="card topic"><div class="tag">${i === 0 ? '⭐ HEADLINER' : esc(md.noun.toUpperCase()) + ' ' + (i + 1)}</div><div class="t">${esc(t.text)}</div><a class="btn small" href="${APK}">📱 Battle this in the app</a></div>`).join('')
    : '<div class="card muted">No prompts yet for this format today.</div>';
}

function friendly(e: unknown) {
  const m = (e as Error)?.message ?? String(e);
  if (/insufficient|0x1\b/i.test(m)) return 'Not enough tSKR or devnet SOL: tap "+ test tokens".';
  if (/reject|denied|cancel/i.test(m)) return 'You cancelled it in the wallet.';
  return m;
}

// ── rooms ──
// Rooms page by page (50 at a time, newest first); "Load more" fetches the next page and keeps what is loaded.
let roomsLoaded: Show[] = [], roomsNext: number | null = null;
async function loadRooms(more = false) {
  const page = await api<{ rooms: Show[]; next: number | null }>(`/api/rooms?phase=all${more && roomsNext ? `&before=${roomsNext}` : ''}`).catch(() => ({ rooms: [] as Show[], next: null }));
  roomsLoaded = more ? [...roomsLoaded, ...page.rooms.filter((r) => !roomsLoaded.some((x) => x.room === r.room))] : page.rooms;
  roomsNext = page.next;
}
async function renderRooms(more = false) {
  await loadRooms(more);
  const rooms = roomsLoaded;
  // On air now (any format): the newest live show, else one taking bets, with its format's stage picture.
  const live = ['opening', 'question', 'answers', 'closing'];
  const air = rooms.find((r) => live.includes(r.phase)) ?? rooms.find((r) => r.phase === 'betting');
  const oa = $('onair');
  if (air) {
    const amd = modeOf(air.mode), isLive = live.includes(air.phase);
    oa.setAttribute('style', fstyle(air.mode)); oa.setAttribute('href', `?room=${encodeURIComponent(air.room)}`); oa.className = 'show';
    oa.innerHTML = `<img src="/shots/${esc(air.mode ?? 'debate')}.jpg" width="1280" height="800" alt="The ${esc(amd.name)} stage"><div class="oa"><span class="pill ${isLive ? 'live' : ''}" style="align-self:flex-start">${isLive ? '● ON AIR NOW' : '⏳ BETS OPEN'}</span><b>${amd.emoji} ${esc(air.topic)}</b><span>${esc(amd.sides.pro)} vs ${esc(amd.sides.contra)}${air.phase === 'betting' ? ' · bet before the show starts' : ''}</span><span class="go">${isLive ? '▶ Watch it live' : '🎲 Watch and bet'}</span></div>`;
  } else oa.className = '';
  // The rooms of the format picked above; live shows first (the web is for watching and betting), then open bets.
  const order: Record<string, number> = { opening: 0, question: 0, answers: 0, closing: 0, betting: 1, verdict: 2, waiting: 3, over: 4, cancelled: 5 };
  const md0 = modeOf(mode);
  $('roomsTitle').textContent = `${md0.name} rooms`;
  const list = rooms.filter((r) => r.phase !== 'cancelled' && (r.mode ?? 'debate') === mode).sort((a, b) => Number((b.featuredUntil ?? 0) > 0) - Number((a.featuredUntil ?? 0) > 0) || order[a.phase] - order[b.phase] || b.updatedAt - a.updatedAt).slice(0, more ? undefined : 30);
  $('rooms').innerHTML = list.map((r) => {
    const md = modeOf(r.mode);
    const live = ['opening', 'question', 'answers', 'closing'].includes(r.phase);
    const label = r.phase === 'waiting' ? 'needs an opponent' : r.phase === 'betting' ? 'bets open' : live ? '● LIVE' : r.phase === 'over' ? (r.winner === 1 ? md.sides.pro + ' won' : r.winner === 2 ? md.sides.contra + ' won' : 'draw') : r.phase;
    return `<a class="card room" style="${fstyle(r.mode)}" href="?room=${esc(r.room)}"><span class="pill ${live ? 'live' : r.phase === 'over' && r.winner ? 'win' : ''}">${esc(label)}</span><span class="t">${(r.featuredUntil ?? 0) > 0 ? `<b style="color:#E0A20E">⚡ ${((r.boostAmount ?? 0) / 1e6).toFixed(2)}</b> ` : ''}${md.emoji} ${esc(r.topic)}</span><span class="muted">🪙 ${tok(r.stake)}</span></a>`;
  }).join('') || `<div class="card muted">No ${esc(md0.name.toLowerCase())} rooms right now. Pick another format above, or open one in the app.</div>`;
  $('roomsMore').style.display = roomsNext ? '' : 'none';
}

async function renderRoom(roomId: string) {
  $('home').style.display = 'none';
  $('roomView').style.display = 'block';
  const s = await api<Show>(`/api/shows/${roomId}`);
  const md = modeOf(s.mode);
  const me = account?.address;
  const mySide: Side | null = me ? (s.pro?.wallet === me ? 'pro' : s.contra?.wallet === me ? 'contra' : null) : null;
  const free: Side | null = !s.pro ? 'pro' : !s.contra ? 'contra' : null;
  const chainRoom = await fetchMaybeRoom(rpc, address(roomId)).catch(() => null);
  const myBet = me ? await fetchMaybeBet(rpc, (await findBetPda({ room: address(roomId), owner: address(me) }))[0]).catch(() => null) : null;
  const winSide: Side | null = s.winner === 1 ? 'pro' : s.winner === 2 ? 'contra' : null;
  const stakeClaimed = chainRoom?.exists && mySide ? (mySide === 'pro' ? chainRoom.data.proClaimed : chainRoom.data.contraClaimed) : false;
  // A free room (stake 0) has nothing to claim.
  const canClaimStake = Number(s.stake) > 0 && s.phase === 'over' && mySide && !stakeClaimed && (s.winner === 3 || winSide === mySide);
  const betData = myBet?.exists ? myBet.data : null;
  const canClaimBet = s.phase === 'over' && betData && !betData.claimed && (s.winner === 3 || betData.side === s.winner);
  $('roomInfo').innerHTML = `<div class="tag">${md.emoji} ${esc(md.name)} · stake 🪙 ${tok(s.stake)} each</div><h2>${esc(s.topic)}</h2>
    <div class="row vs"><div class="side pro"><b>${esc(md.sides.pro)}</b><div>${esc(s.pro?.name ?? 'Open seat')}</div><small>${esc(s.pro?.reason ?? '')}</small></div>
    <div class="side con"><b>${esc(md.sides.contra)}</b><div>${esc(s.contra?.name ?? 'Open seat')}</div><small>${esc(s.contra?.reason ?? '')}</small></div></div>
    <div class="split"><i class="p" style="flex:${Number(s.pools.pro) || 1}"></i><i class="c" style="flex:${Number(s.pools.contra) || 1}"></i></div>
    <div class="muted">Bets: ${esc(md.sides.pro)} 🪙 ${tok(s.pools.pro)} · ${esc(md.sides.contra)} 🪙 ${tok(s.pools.contra)} · ${s.pools.bettors} bettors</div>
    ${free && !mySide ? `<div class="card"><label>The ${esc(md.sides[free])} seat is open.</label><a class="btn" href="${APK}">📱 Take it in the app</a></div>` : ''}
    ${s.phase === 'betting' && !mySide ? `<div class="card"><label>Bet on a side (closes when the show starts)</label><div class="row">${[5, 10, 25].map((v) => `<button class="chip" data-b="${v}">🪙 ${v}</button>`).join('')}</div><div class="row"><button class="btn pro" data-bs="pro">${esc(md.sides.pro)}</button><button class="btn con" data-bs="contra">${esc(md.sides.contra)}</button></div></div>` : ''}
    ${canClaimStake ? '<button class="btn big gold" id="cs">Claim my stake</button>' : stakeClaimed ? '<div class="ok">✓ Stake claimed</div>' : ''}
    ${canClaimBet ? '<button class="btn big gold" id="cb">Claim my bet</button>' : betData?.claimed ? '<div class="ok">✓ Bet claimed</div>' : ''}
    <div class="muted" id="rmsg"></div>
    <div class="roomlinks"><a class="btn small" href="/play">← All rooms</a><a class="btn small" href="/watch/${esc(roomId)}${s.phase === 'over' ? '?replay=1' : ''}" target="_blank" rel="noopener">⛶ Full screen</a></div>`;
  $('stage').setAttribute('src', `/watch/${roomId}${s.phase === 'over' ? '?replay=1' : ''}`);
  const mint = address(s.mint), room = address(roomId), vault = async () => (await findVaultPda({ room }))[0];
  const act = async (label: string, build: (sg: TransactionSigner) => Promise<Instruction[]>, after?: () => Promise<unknown>) => {
    try { $('rmsg').textContent = `${label}: approve in your wallet…`; await sendTx(build); if (after) await after(); await api('/api/rooms/sync', { room: roomId }).catch(() => null); toast(`${label}: done ✓`); await renderRoom(roomId); }
    catch (e) { $('rmsg').textContent = friendly(e); }
  };
  let betAmt = 5;
  document.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((b) => (b.onclick = () => { document.querySelectorAll('[data-b]').forEach((x) => x.classList.remove('on')); b.classList.add('on'); betAmt = Number(b.dataset.b); }));
  document.querySelectorAll<HTMLButtonElement>('[data-bs]').forEach((b) => (b.onclick = () => void act('Bet', async (sg) => [await getPlaceBetInstructionAsync({ bettor: sg, room, vault: await vault(), bettorToken: await ataOf(sg.address, mint), side: b.dataset.bs === 'pro' ? 1 : 2, amount: BigInt(betAmt) * 1_000_000n })])));
  document.getElementById('cs')?.addEventListener('click', () => void act('Claim stake', async (sg) => [await getClaimStakeInstructionAsync({ owner: sg, room, vault: await vault(), ownerToken: await ataOf(sg.address, mint) })]));
  document.getElementById('cb')?.addEventListener('click', () => void act('Claim bet', async (sg) => [await getClaimBetInstructionAsync({ owner: sg, room, vault: await vault(), ownerToken: await ataOf(sg.address, mint) })]));
}

async function main() {
  cfg = await api('/api/config');
  rpc = createSolanaRpc(cfg.rpc);
  renderWalletButton();
  getWallets().on('register', renderWalletButton);
  const room = new URLSearchParams(location.search).get('room');
  if (room) return void renderRoom(room).catch((e) => toast(friendly(e), false));
  const t = await api<{ today: Topic[]; modes?: Record<string, Topic[]> }>('/api/topics');
  topics = { debate: t.today, ...(t.modes ?? {}) };
  renderModes(); renderTopics(); await renderRooms();
$('roomsMore').onclick = () => void renderRooms(true);
  // Refresh the list only while on the first page (a refresh would drop the pages loaded with Load more).
  setInterval(() => { if (roomsLoaded.length <= 50) void renderRooms(); }, 15000);
}
void main();
