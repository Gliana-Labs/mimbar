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
  getCreateRoomInstructionAsync,
  getJoinRoomInstructionAsync,
  getPlaceBetInstructionAsync,
} from '../src/generated/index';

type Side = 'pro' | 'contra';
interface ModeInfo { id: string; name: string; emoji: string; noun: string; sides: Record<Side, string>; rounds: string[]; reasonHint: string }
interface Topic { id: string; text: string }
interface Debater { wallet: string; name: string; reason: string }
interface Show { room: string; mode?: string; theme?: string; topic: string; phase: string; stake: string; mint: string; pro: Debater | null; contra: Debater | null; winner: number; pools: { pro: string; contra: string; bettors: number }; readyAt: number | null; updatedAt: number }

const TOKEN_PROGRAM = address('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA_PROGRAM = address('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const CHAIN = 'solana:devnet';
const $ = (id: string) => document.getElementById(id)!;
const esc = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const tok = (b: string | number | bigint) => (Number(b) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });
const sha256 = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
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
function renderModes() {
  $('modes').innerHTML = cfg.modes.map((m) => `<button class="chip ${m.id === mode ? 'on' : ''}" data-m="${m.id}">${m.emoji} ${esc(m.name)}</button>`).join('');
  $('modes').querySelectorAll<HTMLButtonElement>('[data-m]').forEach((b) => (b.onclick = () => { mode = b.dataset.m!; renderModes(); renderTopics(); }));
}
function renderTopics() {
  const md = modeOf(mode);
  const list = topics[mode] ?? [];
  $('topicsTitle').textContent = `Today's ${md.noun}s`;
  $('topics').innerHTML = list.length
    ? list.map((t, i) => `<div class="card topic"><div class="tag">${i === 0 ? '⭐ HEADLINER' : esc(md.noun.toUpperCase()) + ' ' + (i + 1)}</div><div class="t">${esc(t.text)}</div><div class="row"><button class="btn pro" data-t="${i}" data-s="pro">${esc(md.sides.pro)}</button><button class="btn con" data-t="${i}" data-s="contra">${esc(md.sides.contra)}</button></div></div>`).join('')
    : '<div class="card muted">No prompts yet for this format today.</div>';
  $('topics').querySelectorAll<HTMLButtonElement>('[data-t]').forEach((b) => (b.onclick = () => openCreate(list[Number(b.dataset.t)], b.dataset.s as Side)));
}

// ── create ──
function openCreate(t: Topic, side: Side) {
  const md = modeOf(mode);
  $('dialog').innerHTML = `<div class="sheet"><button class="x" id="dx">×</button>
    <div class="tag">${md.emoji} ${esc(md.name)} · ${esc(md.sides[side])}</div><h3>${esc(t.text)}</h3>
    <label>${esc(md.reasonHint)}</label><textarea id="dr" maxlength="280" rows="3" placeholder="Your agent builds on this"></textarea>
    <label>Stake · the winner takes both</label><div class="row" id="dst">${[0, 10, 25, 50].map((v) => `<button class="chip ${v === 10 ? 'on' : ''}" data-v="${v}">${v ? '🪙 ' + v : 'Free'}</button>`).join('')}</div>
    <label>Stage</label><div class="row" id="dth">${[['candy', '🍭 Candy Studio'], ['agora', '🏛️ Greek Agora'], ['keraton', '🛕 Javanese Keraton']].map(([id, n], i) => `<button class="chip ${i === 0 ? 'on' : ''}" data-v="${id}">${n}</button>`).join('')}</div>
    <button class="btn big ${side === 'pro' ? 'pro' : 'con'}" id="dgo">Open the room</button><div class="muted" id="dmsg"></div></div>`;
  $('dialog').className = 'dialog show';
  let stake = 10, theme = 'candy';
  const pick = (box: string, set: (v: string) => void) => $(box).querySelectorAll<HTMLButtonElement>('.chip').forEach((b) => (b.onclick = () => { $(box).querySelectorAll('.chip').forEach((x) => x.classList.remove('on')); b.classList.add('on'); set(b.dataset.v!); }));
  pick('dst', (v) => (stake = Number(v))); pick('dth', (v) => (theme = v));
  $('dx').onclick = closeDialog;
  $('dgo').onclick = async () => {
    const reason = ($('dr') as HTMLTextAreaElement).value.trim();
    if (reason.length < 3) return void ($('dmsg').textContent = 'Write one idea for your agent first.');
    if (!account) return void ($('dmsg').textContent = 'Connect a wallet first (top of the page).');
    try {
      $('dmsg').textContent = 'Approve in your wallet…';
      const mint = address(cfg.mint);
      const roomId = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));
      let room = '' as Address;
      await sendTx(async (signer) => {
        const [r] = await findRoomPda({ creator: signer.address, roomId });
        room = r;
        return [await getCreateRoomInstructionAsync({ creator: signer, mint, room: r, vault: (await findVaultPda({ room: r }))[0], creatorToken: await ataOf(signer.address, mint), roomId, topicHash: await sha256(t.text), side: side === 'pro' ? 1 : 2, reasonHash: await sha256(reason), stake: BigInt(stake) * 1_000_000n })];
      });
      $('dmsg').textContent = 'Telling the studio…';
      await api('/api/rooms/sync', { room, topic: t.text, topicId: t.id, mode, theme });
      await api('/api/rooms/sync', { room, side, reason });
      closeDialog();
      location.search = `?room=${room}`;
    } catch (e) {
      $('dmsg').textContent = friendly(e);
    }
  };
}
const closeDialog = () => ($('dialog').className = 'dialog');
function friendly(e: unknown) {
  const m = (e as Error)?.message ?? String(e);
  if (/insufficient|0x1\b/i.test(m)) return 'Not enough tSKR or devnet SOL: tap "+ test tokens".';
  if (/reject|denied|cancel/i.test(m)) return 'You cancelled it in the wallet.';
  return m;
}

// ── rooms ──
async function renderRooms() {
  const { rooms } = await api<{ rooms: Show[] }>('/api/rooms?phase=all').catch(() => ({ rooms: [] as Show[] }));
  const order: Record<string, number> = { waiting: 0, betting: 1, opening: 2, question: 2, answers: 2, closing: 2, verdict: 3, over: 4, cancelled: 5 };
  const list = rooms.filter((r) => r.phase !== 'cancelled').sort((a, b) => order[a.phase] - order[b.phase] || b.updatedAt - a.updatedAt).slice(0, 14);
  $('rooms').innerHTML = list.map((r) => {
    const md = modeOf(r.mode);
    const live = ['opening', 'question', 'answers', 'closing'].includes(r.phase);
    const label = r.phase === 'waiting' ? 'needs an opponent' : r.phase === 'betting' ? 'bets open' : live ? '● LIVE' : r.phase === 'over' ? (r.winner === 1 ? md.sides.pro + ' won' : r.winner === 2 ? md.sides.contra + ' won' : 'draw') : r.phase;
    return `<a class="card room" href="?room=${esc(r.room)}"><span class="pill ${live ? 'live' : ''}">${esc(label)}</span><span class="t">${md.emoji} ${esc(r.topic)}</span><span class="muted">🪙 ${tok(r.stake)}</span></a>`;
  }).join('') || '<div class="card muted">No rooms yet.</div>';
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
  const canClaimStake = s.phase === 'over' && mySide && !stakeClaimed && (s.winner === 3 || winSide === mySide);
  const betData = myBet?.exists ? myBet.data : null;
  const canClaimBet = s.phase === 'over' && betData && !betData.claimed && (s.winner === 3 || betData.side === s.winner);
  $('roomInfo').innerHTML = `<div class="tag">${md.emoji} ${esc(md.name)} · stake 🪙 ${tok(s.stake)} each</div><h2>${esc(s.topic)}</h2>
    <div class="row vs"><div class="side pro"><b>${esc(md.sides.pro)}</b><div>${esc(s.pro?.name ?? 'Open seat')}</div><small>${esc(s.pro?.reason ?? '')}</small></div>
    <div class="side con"><b>${esc(md.sides.contra)}</b><div>${esc(s.contra?.name ?? 'Open seat')}</div><small>${esc(s.contra?.reason ?? '')}</small></div></div>
    <div class="muted">Pools: ${esc(md.sides.pro)} 🪙 ${tok(s.pools.pro)} · ${esc(md.sides.contra)} 🪙 ${tok(s.pools.contra)} · ${s.pools.bettors} bettors</div>
    ${free && !mySide ? `<div class="card"><label>Take the ${esc(md.sides[free])} seat · ${esc(md.reasonHint)}</label><textarea id="jr" maxlength="280" rows="2"></textarea><button class="btn ${free === 'pro' ? 'pro' : 'con'}" id="join">Join as ${esc(md.sides[free])} · 🪙 ${tok(s.stake)}</button></div>` : ''}
    ${s.phase === 'betting' && !mySide ? `<div class="card"><label>Bet on a side (closes when the show starts)</label><div class="row">${[5, 10, 25].map((v) => `<button class="chip" data-b="${v}">🪙 ${v}</button>`).join('')}</div><div class="row"><button class="btn pro" data-bs="pro">${esc(md.sides.pro)}</button><button class="btn con" data-bs="contra">${esc(md.sides.contra)}</button></div></div>` : ''}
    ${canClaimStake ? '<button class="btn big gold" id="cs">Claim my stake</button>' : stakeClaimed ? '<div class="ok">✓ Stake claimed</div>' : ''}
    ${canClaimBet ? '<button class="btn big gold" id="cb">Claim my bet</button>' : betData?.claimed ? '<div class="ok">✓ Bet claimed</div>' : ''}
    <div class="muted" id="rmsg"></div>
    <p><a href="/watch/${esc(roomId)}${s.phase === 'over' ? '?replay=1' : ''}" target="_blank" rel="noopener">Open the stage full screen ↗</a> · <a href="/play">← all rooms</a></p>`;
  $('stage').setAttribute('src', `/watch/${roomId}${s.phase === 'over' ? '?replay=1' : ''}`);
  const mint = address(s.mint), room = address(roomId), vault = async () => (await findVaultPda({ room }))[0];
  const act = async (label: string, build: (sg: TransactionSigner) => Promise<Instruction[]>, after?: () => Promise<unknown>) => {
    try { $('rmsg').textContent = `${label}: approve in your wallet…`; await sendTx(build); if (after) await after(); await api('/api/rooms/sync', { room: roomId }).catch(() => null); toast(`${label}: done ✓`); await renderRoom(roomId); }
    catch (e) { $('rmsg').textContent = friendly(e); }
  };
  document.getElementById('join')?.addEventListener('click', () => {
    const reason = ($('jr') as HTMLTextAreaElement).value.trim();
    if (reason.length < 3) return void ($('rmsg').textContent = 'Write one idea for your agent first.');
    void act('Join', async (sg) => [await getJoinRoomInstructionAsync({ joiner: sg, room, vault: await vault(), joinerToken: await ataOf(sg.address, mint), reasonHash: await sha256(reason) })], () => api('/api/rooms/sync', { room: roomId, side: free, reason }));
  });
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
  setInterval(() => void renderRooms(), 15000);
}
void main();
