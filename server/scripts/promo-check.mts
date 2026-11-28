/**
 * Live check of paid promotion and the house AI opponent (2026-11-28), on the LIVE server:
 *  1. Budi opens a FREE room, boosts it (0.50 USDC, buy_promo kind 0) and checks it is first and Featured;
 *  2. Budi calls in the house AI; the room fills and the show starts;
 *  3. two fresh faucet wallets pool their 1 USDC each, one buys a stage ad (2 USDC, kind 1) with a link, and the ad
 *     shows on /api/promos and /sponsors.
 *   npx tsx scripts/promo-check.mts --budi b.json
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, generateKeyPairSigner, getUtf8Encoder, signBytes, type Instruction, type KeyPairSigner } from '@solana/kit'
import { ataOf, send, transferCheckedIx } from '../src/chain.ts'
import { findPromoPda, findRoomPda, findVaultPda, getBuyPromoInstructionAsync, getCreateRoomInstructionAsync, TREASURY_WALLET, USDC_MINT } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = 'https://mimbar.glianalabs.com'
const arg = (n: string) => process.argv[process.argv.indexOf(`--${n}`) + 1]
const budi = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(arg('budi'), 'utf8'))))
const cfg = (await (await fetch(BASE + '/api/config')).json()) as any
const env = { RPC_URL: cfg.rpc } as Env
const mint = address(cfg.mint)
const sha256 = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const t0 = Date.now(), log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s ${m}`)
const call = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = (await r.json().catch(() => ({}))) as any
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(j)}`)
  return j
}
const signIn = async (kp: KeyPairSigner) => {
  const { message } = await call('/api/auth/challenge', { wallet: kp.address })
  const sig = await signBytes(kp.keyPair.privateKey, getUtf8Encoder().encode(message) as Uint8Array)
  return (await call('/api/auth/verify', { wallet: kp.address, signature: Buffer.from(sig).toString('base64') })).token as string
}
const buyPromo = async (kp: KeyPairSigner, kind: number) => {
  const promoId = crypto.getRandomValues(new Uint8Array(16))
  await send(env, kp, [(await getBuyPromoInstructionAsync({ buyer: kp, mint: USDC_MINT, promo: (await findPromoPda({ buyer: kp.address, promoId }))[0], buyerToken: await ataOf(kp.address, USDC_MINT), treasury: await ataOf(TREASURY_WALLET, USDC_MINT), kind, promoId })) as Instruction])
  return hex(promoId)
}

// 1. a free room, boosted
const topic = (await call('/api/topics')).today[0]
const reason = 'Clear rules beat good intentions.'
const roomId = BigInt(Date.now())
const [room] = await findRoomPda({ creator: budi.address, roomId })
const [vault] = await findVaultPda({ room })
await send(env, budi, [(await getCreateRoomInstructionAsync({ creator: budi, mint, room, vault, creatorToken: await ataOf(budi.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(reason), stake: 0n })) as Instruction])
await call('/api/rooms/sync', { room, topic: topic.text, topicId: topic.id, mode: 'debate', theme: 'agora' })
await call('/api/rooms/sync', { room, side: 'pro', reason, name: 'Budi' })
log(`free room ${room}`)
const tok = await signIn(budi)
const boostId = await buyPromo(budi, 0)
log(`paid boost ${boostId}`)
const b = await call('/api/promos', { kind: 'boost', promoId: boostId, room }, tok)
log(`boosted until ${new Date(b.featuredUntil).toISOString().slice(11, 19)}`)
const again = await call('/api/promos', { kind: 'boost', promoId: boostId, room }, tok)
log(`same payment again: until unchanged = ${again.featuredUntil === b.featuredUntil}`)
const rooms = (await call('/api/rooms?phase=all')).rooms
log(`first in list: ${rooms[0].room === room} featured=${rooms[0].featuredUntil > 0}`)
const unpaid = await call('/api/promos', { kind: 'boost', promoId: hex(crypto.getRandomValues(new Uint8Array(16))), room }, tok).then(() => 'ACCEPTED (BAD)', (e) => `refused: ${String(e).slice(0, 60)}`)
log(`unpaid boost: ${unpaid}`)

// 2. house AI opponent
const h = await call(`/api/rooms/${room}/house`, {}, tok)
log(`house AI: phase=${h.phase} contra=${h.contra?.name}`)

// 3. a stage ad from pooled faucet USDC
const [x, y] = [await generateKeyPairSigner(), await generateKeyPairSigner()]
for (const w of [x, y]) await call('/api/faucet', { wallet: w.address })
await new Promise((r) => setTimeout(r, 4000))
await send(env, y, [transferCheckedIx(await ataOf(y.address, USDC_MINT), USDC_MINT, await ataOf(x.address, USDC_MINT), y, 1_000_000n, 6)])
const adId = await buyPromo(x, 1)
log(`paid ad ${adId}`)
const ad = await call('/api/promos', { kind: 'ad', promoId: adId, text: 'Mimbar: AI agent battles on Solana. Play on your Seeker!', link: 'https://mimbar.glianalabs.com', name: 'Mimbar team' }, await signIn(x))
log(`ad live until ${new Date(ad.until).toISOString().slice(11, 19)}: "${ad.text}" ${ad.link}`)
const ads = (await call('/api/promos')).ads
log(`ads running: ${ads.length}, ours listed: ${ads.some((a: any) => a.id === adId)}`)
const page = await (await fetch(BASE + '/sponsors')).text()
log(`/sponsors shows it: ${page.includes('Play on your Seeker')}`)
log(`stage: ${BASE}/watch/${room}`)
