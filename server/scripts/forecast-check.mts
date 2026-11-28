/**
 * A live Forecast show: takes the studio's current forecast prompt (line = live Pyth SOL price), plays it between two
 * pre-funded keypairs (free stake), and waits for the outcome 15 minutes after the on-chain start.
 *   npx tsx scripts/forecast-check.mts --ana a.json --budi b.json
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, type Instruction } from '@solana/kit'
import { ataOf, send, sha256 } from '../src/chain.ts'
import { findRoomPda, findVaultPda, getCreateRoomInstructionAsync, getJoinRoomInstructionAsync } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = 'https://mimbar.glianalabs.com'
const arg = (n: string) => process.argv[process.argv.indexOf(`--${n}`) + 1]
const load = (f: string) => createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(f, 'utf8'))))
const [ana, budi] = await Promise.all([load(arg('ana')), load(arg('budi'))])
const cfg = (await (await fetch(BASE + '/api/config')).json()) as any
const env = { RPC_URL: cfg.rpc } as Env
const mint = address(cfg.mint)
const t0 = Date.now(), log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(5)}s ${m}`)
const topic = ((await (await fetch(BASE + '/api/topics')).json()) as any).modes?.forecast?.[0]
if (!topic) throw new Error('no forecast prompt from the studio')
log(`prompt: ${topic.text} (${topic.id})`)
const post = (b: unknown) => fetch(BASE + '/api/rooms/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json() as any)
const rp = 'Momentum is up and buyers keep stepping in on dips.', rc = 'It is choppy; fifteen minutes is noise and it drifts back down.'
const roomId = BigInt(Date.now())
const [room] = await findRoomPda({ creator: ana.address, roomId })
const [vault] = await findVaultPda({ room })
await send(env, ana, [(await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(rp), stake: 0n })) as Instruction])
const s0 = await post({ room, topic: topic.text, topicId: topic.id, mode: 'forecast', theme: 'keraton' })
log(`room ${room} mode=${s0.mode} forecast=${JSON.stringify(s0.forecast)} ${s0.error ?? ''}`)
await post({ room, side: 'pro', reason: rp, name: 'Ana' })
await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rc) })) as Instruction])
await post({ room, side: 'contra', reason: rc, name: 'Budi' })
log(`stage: ${BASE}/watch/${room}`)
let last = ''
for (let n = 0; n < 300; n++) {
  const s = (await (await fetch(`${BASE}/api/shows/${room}`)).json()) as any
  const line = `${s.phase} speeches=${s.speeches?.length ?? 0} scores=${s.scores.join('')} resolveAt=${s.forecast?.resolveAt ? new Date(s.forecast.resolveAt).toISOString().slice(11, 19) : '-'}${s.error ? ' ERR ' + s.error : ''}`
  if (line !== last) log(line)
  last = line
  if (s.phase === 'over') { log(`OVER winner=${s.winner} price=${s.forecast?.price} reason="${s.reasons?.[0]}" settle=${s.txs?.settle?.slice(0, 12)}`); break }
  await new Promise((r) => setTimeout(r, 6000))
}
