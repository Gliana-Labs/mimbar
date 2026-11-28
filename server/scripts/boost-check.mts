/**
 * Live check of boosts with a chosen amount (buy_boost) on the LIVE server, from fresh faucet wallets whose devnet USDC
 * is pooled into one:
 *  1. a FREE room boosted 0.75 USDC: first in the list, boostAmount 750000;
 *  2. a sponsor listing (2 USDC, Gliana Labs' own Utus, labelled as ours) boosted 0.60: first on /api/promos with the
 *     boost amount, its total paid 2.60 (its rank).
 *   npx tsx scripts/boost-check.mts --key fx.json
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, generateKeyPairSigner, getUtf8Encoder, signBytes, type Instruction, type KeyPairSigner } from '@solana/kit'
import { ataOf, send, transferCheckedIx } from '../src/chain.ts'
import { findPromoPda, findRoomPda, findVaultPda, getBuyBoostInstructionAsync, getBuyPromoInstructionAsync, getCreateRoomInstructionAsync, TREASURY_WALLET, USDC_MINT } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = 'https://mimbar.glianalabs.com'
const me = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(process.argv[process.argv.indexOf('--key') + 1], 'utf8'))))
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
const promoAccounts = async (promoId: Uint8Array) => ({ buyer: me, mint: USDC_MINT, promo: (await findPromoPda({ buyer: me.address, promoId }))[0], buyerToken: await ataOf(me.address, USDC_MINT), treasury: await ataOf(TREASURY_WALLET, USDC_MINT) })
const boost = async (usdc: number) => {
  const promoId = crypto.getRandomValues(new Uint8Array(16))
  await send(env, me, [(await getBuyBoostInstructionAsync({ ...(await promoAccounts(promoId)), promoId, amount: BigInt(Math.round(usdc * 1e6)) })) as Instruction])
  return hex(promoId)
}

// Pool USDC: three more fresh faucet wallets send their 1 USDC to `me` (which already has 1 from the faucet).
for (let i = 0; i < 3; i++) {
  const w = await generateKeyPairSigner()
  await call('/api/faucet', { wallet: w.address })
  await new Promise((r) => setTimeout(r, 3000))
  await send(env, w, [transferCheckedIx(await ataOf(w.address, USDC_MINT), USDC_MINT, await ataOf(me.address, USDC_MINT), w, 1_000_000n, 6)])
}
log('pooled 4 devnet USDC')
const tok = await signIn(me)

// 1. a free room, boosted 0.75
const topic = (await call('/api/topics')).today[0]
const reason = 'Clear rules beat good intentions.'
const roomId = BigInt(Date.now())
const [room] = await findRoomPda({ creator: me.address, roomId })
const [vault] = await findVaultPda({ room })
await send(env, me, [(await getCreateRoomInstructionAsync({ creator: me, mint, room, vault, creatorToken: await ataOf(me.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(reason), stake: 0n })) as Instruction])
await call('/api/rooms/sync', { room, topic: topic.text, topicId: topic.id, mode: 'debate', theme: 'candy' })
await call('/api/rooms/sync', { room, side: 'pro', reason, name: 'Boost test' })
const rb = await boost(0.75)
await call('/api/promos', { kind: 'boost', promoId: rb, room }, tok)
const rooms = (await call('/api/rooms?phase=all')).rooms
log(`ROOM: first=${rooms[0].room === room} boostAmount=${rooms[0].boostAmount} featured=${rooms[0].featuredUntil > 0}`)

// 2. a sponsor listing (2 USDC) then a 0.60 boost on it
const listId = crypto.getRandomValues(new Uint8Array(16))
await send(env, me, [(await getBuyPromoInstructionAsync({ ...(await promoAccounts(listId)), kind: 1, promoId: listId })) as Instruction])
const ad = await call('/api/promos', { kind: 'ad', promoId: hex(listId), text: 'Utus: put your website online in one click.', link: 'https://utus.dev', name: 'From Gliana Labs', about: 'Utus hosts static and dynamic sites, built by Gliana Labs.' }, tok)
log(`SPONSOR listed: id=${ad.id.slice(0, 8)} quota=${ad.quota} paid=${ad.paid}`)
const ab = await boost(0.6)
await call('/api/promos', { kind: 'boost', promoId: ab, ad: ad.id }, tok)
const ads = (await call('/api/promos')).ads
const mine = ads.find((a: any) => a.id === ad.id)
log(`SPONSOR: first=${ads[0].id === ad.id} boost=${mine.boost} paid=${mine.paid} rank=${mine.rank} | order: ${ads.map((a: any) => `${a.by.slice(0, 12)}#${a.rank}`).join(', ')}`)
log(`detail: ${BASE}/sponsors/${ad.id}`)
