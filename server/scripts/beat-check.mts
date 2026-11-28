/**
 * A paid beat on the LIVE server: buy_beat (0.50 USDC to TREASURY_WALLET) from a pre-funded keypair, sign in, ask
 * ElevenLabs Music for it (shared), and check it is in the public library.   npx tsx scripts/beat-check.mts --key k.json
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, getUtf8Encoder, signBytes, type Instruction } from '@solana/kit'
import { ataOf, send } from '../src/chain.ts'
import { findBeatPda, getBuyBeatInstructionAsync, TREASURY_WALLET, USDC_MINT } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = 'https://mimbar.glianalabs.com'
const me = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(process.argv[process.argv.indexOf('--key') + 1], 'utf8'))))
const cfg = (await (await fetch(BASE + '/api/config')).json()) as any
const env = { RPC_URL: cfg.rpc } as Env
const call = async (path: string, body?: unknown, token?: string) => {
  const r = await fetch(BASE + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const j = (await r.json()) as any
  if (!r.ok) throw new Error(`${path} ${r.status} ${JSON.stringify(j)}`)
  return j
}
const id = crypto.getRandomValues(new Uint8Array(16))
const hex = [...id].map((b) => b.toString(16).padStart(2, '0')).join('')
await send(env, me, [(await getBuyBeatInstructionAsync({ buyer: me, mint: USDC_MINT, beat: (await findBeatPda({ buyer: me.address, beatId: id }))[0], buyerToken: await ataOf(me.address, USDC_MINT), treasury: await ataOf(TREASURY_WALLET, USDC_MINT), beatId: id })) as Instruction])
console.log('paid 0.50 USDC for beat', hex)
const { message } = await call('/api/auth/challenge', { wallet: me.address })
const sig = await signBytes(me.keyPair.privateKey, getUtf8Encoder().encode(message) as Uint8Array)
const { token } = await call('/api/auth/verify', { wallet: me.address, signature: Buffer.from(sig).toString('base64') })
const t0 = Date.now()
const beat = await call('/api/beats', { beatId: hex, prompt: 'funky west coast g-funk beat with a whistling synth', title: 'Ana G-Funk', share: true }, token)
console.log(`made in ${Math.round((Date.now() - t0) / 1000)}s:`, beat.title, beat.url)
const lib = await call(`/api/beats?wallet=${me.address}`)
console.log('studio', lib.studio.length, 'shared', lib.shared.map((b: any) => b.title).join(', '), '| mine', lib.mine.map((b: any) => b.title).join(', '), '| fee', lib.fee)
