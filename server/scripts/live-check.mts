/**
 * A full show against the LIVE server: two throwaway players get tSKR from the live faucet, open and join a room on
 * devnet, publish their reasons through /api/rooms/sync, and the live cron (AI host) runs the debate to the on-chain
 * settlement. Prints each phase change and the stage link.
 *
 *   npx tsx scripts/live-check.mts [--base https://mimbar.glianalabs.com]
 *
 * Free for us beyond devnet SOL: the speeches are written by the server's own key.
 */
import { address, createSolanaRpc, generateKeyPairSigner, type Instruction } from '@solana/kit'
import { ataOf, send, sha256 } from '../src/chain.ts'
import { findRoomPda, findVaultPda, getCreateRoomInstructionAsync, getJoinRoomInstructionAsync } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const arg = (n: string, d = '') => {
  const i = process.argv.indexOf(`--${n}`)
  return i > 0 ? process.argv[i + 1] : d
}
const BASE = arg('base', 'https://mimbar.glianalabs.com')
const cfg = (await (await fetch(`${BASE}/api/config`)).json()) as { rpc: string; mint: string }
const env = { RPC_URL: cfg.rpc } as Env
const rpc = createSolanaRpc(cfg.rpc)
const mint = address(cfg.mint)
const post = async (path: string, body: unknown) => {
  const r = await fetch(`${BASE}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json()
  if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`)
  return j
}

const [ana, budi] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner()])
for (const p of [ana, budi]) await post('/api/faucet', { wallet: p.address })
await new Promise((r) => setTimeout(r, 5000))
console.log('faucet ok for both players')

const topics = (await (await fetch(`${BASE}/api/topics`)).json()) as { today: { id: string; text: string }[] }
const topic = topics.today[0]
const rPro = 'Clear rules and supervision make it safe, and kids learn to work with the future.'
const rCon = 'Schools are for people; untested machines around children is a risk with no upside.'
const roomId = BigInt(Date.now())
const [room] = await findRoomPda({ creator: ana.address, roomId })
const [vault] = await findVaultPda({ room })
await send(env, ana, [
  (await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(rPro), stake: 5_000_000n })) as Instruction,
])
await post('/api/rooms/sync', { room, topic: topic.text, topicId: topic.id })
await post('/api/rooms/sync', { room, side: 'pro', reason: rPro, name: 'Ana' })
await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rCon) })) as Instruction])
await post('/api/rooms/sync', { room, side: 'contra', reason: rCon, name: 'Budi' })
console.log(`room ${room} filled on "${topic.text}"`)
console.log(`stage: ${BASE}/watch/${room}`)

let last = ''
for (let i = 0; i < 120; i++) {
  const s = (await (await fetch(`${BASE}/api/shows/${room}`)).json()) as { phase: string; speeches?: unknown[]; scores: number[]; winner: number; error: string | null; txs: { settle?: string } }
  const line = `${s.phase} speeches=${s.speeches?.length ?? 0} scores=${s.scores.join('')}${s.error ? ` ERROR ${s.error}` : ''}`
  if (line !== last) console.log(new Date().toISOString().slice(11, 19), line)
  last = line
  if (s.phase === 'over') {
    console.log('winner', s.winner, 'settle tx', s.txs.settle)
    break
  }
  await new Promise((r) => setTimeout(r, 5000))
}
void rpc
