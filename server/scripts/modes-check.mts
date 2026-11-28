/**
 * One free show per format (debate, roast, court, pitch, rap) on the LIVE server, between two pre-funded keypairs.
 * Checks each mode's prompts arrive, the show carries the mode, speeches get written and voiced, and it settles.
 *   npx tsx scripts/modes-check.mts --ana a.json --budi b.json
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
console.log('modes:', cfg.modes?.map((m: any) => m.id).join(', '))
const env = { RPC_URL: cfg.rpc } as Env
const mint = address(cfg.mint)
const topics = (await (await fetch(BASE + '/api/topics')).json()) as any
const post = (b: unknown) => fetch(BASE + '/api/rooms/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json() as any)
const rooms: { mode: string; room: string }[] = []
const themes = ['candy', 'agora', 'keraton']
for (const [i, mode] of ['debate', 'roast', 'court', 'pitch', 'rap'].entries()) {
  const list = mode === 'debate' ? topics.today : topics.modes?.[mode]
  if (!list?.length) { console.log(`${mode}: NO PROMPTS`); continue }
  const topic = list[0]
  console.log(`${mode.padEnd(7)} prompts: ${list.map((t: any) => t.text).join(' | ')}`)
  const roomId = BigInt(Date.now()) + BigInt(i)
  const [room] = await findRoomPda({ creator: ana.address, roomId })
  const [vault] = await findVaultPda({ room })
  const rp = `My agent's idea for ${mode}: go big and be memorable.`, rc = `My agent's idea for ${mode}: be clever and kind.`
  await send(env, ana, [(await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(rp), stake: 0n })) as Instruction])
  const s = await post({ room, topic: topic.text, topicId: topic.id, mode, theme: themes[i % 3] })
  await post({ room, side: 'pro', reason: rp, name: 'Ana' })
  await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rc) })) as Instruction])
  await post({ room, side: 'contra', reason: rc, name: 'Budi' })
  console.log(`${mode.padEnd(7)} room mode=${s.mode} theme=${s.theme} ${BASE}/watch/${room}`)
  rooms.push({ mode, room })
}
const done = new Set<string>()
for (let n = 0; n < 200 && done.size < rooms.length; n++) {
  for (const r of rooms) {
    if (done.has(r.room)) continue
    const s = (await (await fetch(`${BASE}/api/shows/${r.room}`)).json()) as any
    if (s.phase === 'over' || s.phase === 'cancelled') {
      done.add(r.room)
      const sp = s.speeches ?? []
      console.log(`${r.mode.padEnd(7)} ${s.phase} winner=${s.winner} speeches=${sp.length} audio=${sp.filter((x: any) => x.audioUrl).length} q="${(s.question ?? '').slice(0, 60)}"`)
      console.log(`         r1 pro: ${(sp.find((x: any) => x.round === 1 && x.side === 'pro')?.text ?? '').slice(0, 140)}`)
      console.log(`         replay: ${BASE}/watch/${r.room}?replay=1`)
    }
  }
  await new Promise((res) => setTimeout(res, 6000))
}
