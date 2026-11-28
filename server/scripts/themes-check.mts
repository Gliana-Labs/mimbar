/**
 * One free show per stage (candy, agora, keraton) on the LIVE server, between two pre-funded keypairs, so each stage
 * can be watched live and replayed.   npx tsx scripts/themes-check.mts --ana a.json --budi b.json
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
const topics = ((await (await fetch(BASE + '/api/topics')).json()) as any).today
const post = (b: unknown) => fetch(BASE + '/api/rooms/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json() as any)
const reasons = { pro: 'It makes everyday life easier and the risks can be managed with sensible rules.', contra: 'The costs fall on ordinary people while the benefits go to a few; slow down first.' }
const rooms: { theme: string; room: string }[] = []
for (const [i, theme] of ['candy', 'agora', 'keraton'].entries()) {
  const topic = topics[i % topics.length]
  const roomId = BigInt(Date.now()) + BigInt(i)
  const [room] = await findRoomPda({ creator: ana.address, roomId })
  const [vault] = await findVaultPda({ room })
  await send(env, ana, [(await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(reasons.pro), stake: 0n })) as Instruction])
  const s = await post({ room, topic: topic.text, topicId: topic.id, theme })
  await post({ room, side: 'pro', reason: reasons.pro, name: 'Ana' })
  await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(reasons.contra) })) as Instruction])
  await post({ room, side: 'contra', reason: reasons.contra, name: 'Budi' })
  console.log(`${theme.padEnd(8)} theme=${s.theme} ${BASE}/watch/${room}`)
  rooms.push({ theme, room })
}
const done = new Set<string>()
for (let n = 0; n < 160 && done.size < rooms.length; n++) {
  for (const r of rooms) {
    if (done.has(r.room)) continue
    const s = (await (await fetch(`${BASE}/api/shows/${r.room}`)).json()) as any
    if (s.phase === 'over' || s.phase === 'cancelled') { done.add(r.room); console.log(`${r.theme.padEnd(8)} ${s.phase} winner=${s.winner}  replay: ${BASE}/watch/${r.room}?replay=1`) }
  }
  await new Promise((res) => setTimeout(res, 6000))
}
