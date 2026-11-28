/**
 * A custom voice end to end against the LIVE server: a throwaway player signs in, designs a voice with ElevenLabs,
 * keeps it, pays 0.50 USDC on-chain (register_voice, to TREASURY_WALLET), then debates a second throwaway player. The
 * PRO speeches must come from ElevenLabs directly with the designed voice (audio stored in our Supabase bucket), the
 * CONTRA ones from the gateway's house voice. The voice is deleted at ElevenLabs when the show is over.
 *
 *   npx tsx scripts/voice-check.mts [--base https://mimbar.glianalabs.com] [--ana key.json --budi key.json]
 * With --ana/--budi (already funded keypair files) it skips the faucet, which allows five uses a day per connection.
 *
 * Costs: two faucet uses (of five a day per connection), ElevenLabs credits for one design and three speeches, and
 * the speeches' text through the server's own GlianaAI key.
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, createSolanaRpc, generateKeyPairSigner, getUtf8Encoder, signBytes, type Instruction, type KeyPairSigner } from '@solana/kit'
import { ataOf, send, sha256 } from '../src/chain.ts'
import {
  findRoomPda,
  findVaultPda,
  findVoicePda,
  getCreateRoomInstructionAsync,
  getJoinRoomInstructionAsync,
  getRegisterVoiceInstructionAsync,
  TREASURY_WALLET,
  USDC_MINT,
} from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const i = process.argv.indexOf('--base')
const BASE = i > 0 ? process.argv[i + 1] : 'https://mimbar.glianalabs.com'
const t0 = Date.now()
const log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(4)}s ${m}`)
const call = async (path: string, init: { method?: string; body?: unknown; token?: string } = {}) => {
  const r = await fetch(`${BASE}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const j = (await r.json().catch(() => ({}))) as any
  if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(j)}`)
  return j
}
const cfg = await call('/api/config')
const env = { RPC_URL: cfg.rpc } as Env
const rpc = createSolanaRpc(cfg.rpc)
const mint = address(cfg.mint)
const usdcOf = async (owner: string) => {
  const r = await rpc.getTokenAccountBalance(await ataOf(address(owner), USDC_MINT)).send().catch(() => null)
  return r ? Number(r.value.uiAmountString) : 0
}

async function signIn(p: KeyPairSigner) {
  const { message } = await call('/api/auth/challenge', { body: { wallet: p.address } })
  const sig = await signBytes(p.keyPair.privateKey, getUtf8Encoder().encode(message) as Uint8Array)
  const { token } = await call('/api/auth/verify', { body: { wallet: p.address, signature: Buffer.from(sig).toString('base64') } })
  return token as string
}

const keyArg = (n: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : null)
const load = async (n: string) => (keyArg(n) ? createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(keyArg(n)!, 'utf8')))) : generateKeyPairSigner())
const [ana, budi] = await Promise.all([load('ana'), load('budi')])
if (!keyArg('ana')) for (const p of [ana, budi]) log(`faucet ${p.address.slice(0, 6)}: ${JSON.stringify(await call('/api/faucet', { body: { wallet: p.address } }))}`)
await new Promise((r) => setTimeout(r, 6000))
log(`ana USDC ${await usdcOf(ana.address)}`)

const token = await signIn(ana)
log('signed in')
const description = 'A warm, confident Indonesian radio host, medium pitch, friendly and clear'
const design = await call('/api/voices/design', { token, body: { description } })
log(`designed ${design.previews.length} previews`)
const kept = await call('/api/voices/save', { token, body: { generatedVoiceId: design.previews[0].generatedVoiceId, name: 'Radio Ana', description } })
log(`kept voice "${kept.name}" hash ${kept.voiceHash.slice(0, 12)}…`)

const treasuryBefore = await usdcOf(TREASURY_WALLET)
const callsign = new Uint8Array(32)
callsign.set(getUtf8Encoder().encode('Radio Ana') as Uint8Array)
const [voice] = await findVoicePda({ owner: ana.address })
await send(env, ana, [
  (await getRegisterVoiceInstructionAsync({
    owner: ana,
    voice,
    mint: USDC_MINT,
    ownerToken: await ataOf(ana.address, USDC_MINT),
    treasury: await ataOf(TREASURY_WALLET, USDC_MINT),
    kind: 0,
    callsign,
    voiceHash: Uint8Array.from(kept.voiceHash.match(/../g).map((h: string) => parseInt(h, 16))),
  })) as Instruction,
])
await new Promise((r) => setTimeout(r, 3000))
log(`paid: treasury USDC ${treasuryBefore} -> ${await usdcOf(TREASURY_WALLET)}, ana USDC ${await usdcOf(ana.address)}`)

const topic = (await call('/api/topics')).today[1]
const rPro = 'Users deserve to choose what they see; a plain timeline is the honest default.'
const rCon = 'Mandates freeze product design; platforms should compete on better feeds instead.'
const roomId = BigInt(Date.now())
const [room] = await findRoomPda({ creator: ana.address, roomId })
const [vault] = await findVaultPda({ room })
await send(env, ana, [
  (await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(rPro), stake: 5_000_000n })) as Instruction,
])
await call('/api/rooms/sync', { body: { room, topic: topic.text, topicId: topic.id } })
await call('/api/rooms/sync', { body: { room, side: 'pro', reason: rPro, name: 'Radio Ana' } })
await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rCon) })) as Instruction])
const s0 = await call('/api/rooms/sync', { body: { room, side: 'contra', reason: rCon, name: 'Budi' } })
log(`room ${room} — pro voiceKind=${s0.pro?.voiceKind}, contra voiceKind=${s0.contra?.voiceKind}`)
log(`stage: ${BASE}/watch/${room}`)

let shown = 0
for (let n = 0; n < 150; n++) {
  const s = await call(`/api/shows/${room}`)
  for (const sp of s.speeches.slice(shown)) log(`speech r${sp.round} ${sp.side}: ${sp.audioUrl ? new URL(sp.audioUrl).host : 'NO AUDIO'} ${Math.round(sp.durationMs / 1000)}s`)
  shown = s.speeches.length
  if (s.phase === 'over' || s.phase === 'cancelled') {
    log(`END ${s.phase} winner=${s.winner} settle=${s.txs?.settle?.slice(0, 12)}`)
    break
  }
  await new Promise((r) => setTimeout(r, 5000))
}
await call('/api/voices', { method: 'DELETE', token })
log('voice deleted at ElevenLabs')
