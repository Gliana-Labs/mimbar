/**
 * The shop against the LIVE server: a throwaway wallet (live faucet) buys Sparkle eyes (item 4, 15 tSKR) on devnet,
 * /api/shop/:wallet must list it, the treasury must receive the price, and saving a look that also asks for an
 * unowned skin must keep the eyes and drop the skin.   npx tsx scripts/shop-check.mts
 */
import { address, createSolanaRpc, generateKeyPairSigner, getUtf8Encoder, signBytes, type Instruction } from '@solana/kit'
import { ataOf, send } from '../src/chain.ts'
import { findItemPda, getBuyItemInstructionAsync, TREASURY_WALLET } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'https://mimbar.glianalabs.com'
const call = async (path: string, init: { method?: string; body?: unknown; token?: string } = {}) => {
  const r = await fetch(`${BASE}${path}`, { method: init.method ?? (init.body === undefined ? 'GET' : 'POST'), headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) }, body: init.body === undefined ? undefined : JSON.stringify(init.body) })
  const j = (await r.json().catch(() => ({}))) as any
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(j)}`)
  return j
}
const cfg = await call('/api/config')
const env = { RPC_URL: cfg.rpc } as Env
const rpc = createSolanaRpc(cfg.rpc)
const mint = address(cfg.mint)
const bal = async (owner: string) => Number((await rpc.getTokenAccountBalance(await ataOf(address(owner), mint)).send().catch(() => null))?.value.uiAmountString ?? 0)

const me = await generateKeyPairSigner()
console.log('faucet', (await call('/api/faucet', { body: { wallet: me.address } })).tokens)
await new Promise((r) => setTimeout(r, 6000))
const before = await bal(TREASURY_WALLET)
await send(env, me, [
  (await getBuyItemInstructionAsync({ buyer: me, mint, item: (await findItemPda({ buyer: me.address, itemId: 4 }))[0], buyerToken: await ataOf(me.address, mint), treasury: await ataOf(TREASURY_WALLET, mint), itemId: 4 })) as Instruction,
])
await new Promise((r) => setTimeout(r, 3000))
console.log(`treasury tSKR ${before} -> ${await bal(TREASURY_WALLET)}; buyer ${await bal(me.address)}`)
console.log('owned', JSON.stringify((await call(`/api/shop/${me.address}`)).owned))
const { message } = await call('/api/auth/challenge', { body: { wallet: me.address } })
const sig = await signBytes(me.keyPair.privateKey, getUtf8Encoder().encode(message) as Uint8Array)
const { token } = await call('/api/auth/verify', { body: { wallet: me.address, signature: Buffer.from(sig).toString('base64') } })
const saved = await call('/api/profile', { token, body: { name: 'Shopper', eyes: 'sparkle', skin: 'gold', hat: 'halo' } })
console.log('saved look', JSON.stringify({ eyes: saved.eyes, skin: saved.skin, hat: saved.hat }))
