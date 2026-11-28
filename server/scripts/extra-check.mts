/**
 * Live checks for the 2026-11-28 additions, on the LIVE server between two pre-funded keypairs (free stakes):
 *  1. a rap battle on a player's shared beat, with two fresh crowd wallets voting CONTRA on-chain, so the crowd (not
 *     the host) must decide round 3;
 *  2. a Forecast on a non-SOL token (default JUP), settled by its Pyth price 15 minutes after the on-chain start.
 *   npx tsx scripts/extra-check.mts --ana a.json --budi b.json [--beat <id>] [--asset JUP]
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, generateKeyPairSigner, type Instruction, type KeyPairSigner } from '@solana/kit'
import { ataOf, send } from '../src/chain.ts'
import { findRoomPda, findVaultPda, getCastVoteInstructionAsync, getCreateRoomInstructionAsync, getJoinRoomInstructionAsync } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const BASE = 'https://mimbar.glianalabs.com'
const arg = (n: string, d?: string) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d)
const load = (f: string) => createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(f, 'utf8'))))
const [ana, budi] = await Promise.all([load(arg('ana')!), load(arg('budi')!)])
const cfg = (await (await fetch(BASE + '/api/config')).json()) as any
const env = { RPC_URL: cfg.rpc } as Env
const mint = address(cfg.mint)
const sha256 = async (t: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
const t0 = Date.now(), log = (m: string) => console.log(`${String(Math.round((Date.now() - t0) / 1000)).padStart(5)}s ${m}`)
const post = (path: string, b: unknown) => fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json() as any)
const show = (room: string) => fetch(`${BASE}/api/shows/${room}`).then((r) => r.json() as any)

async function open(mode: string, topic: { id: string; text: string }, extra: Record<string, unknown>, rp: string, rc: string, i: number) {
  const roomId = BigInt(Date.now()) + BigInt(i)
  const [room] = await findRoomPda({ creator: ana.address, roomId })
  const [vault] = await findVaultPda({ room })
  await send(env, ana, [(await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic.text), side: 1, reasonHash: await sha256(rp), stake: 0n })) as Instruction])
  const s = await post('/api/rooms/sync', { room, topic: topic.text, topicId: topic.id, mode, theme: 'candy', ...extra })
  await post('/api/rooms/sync', { room, side: 'pro', reason: rp, name: 'Ana' })
  await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rc) })) as Instruction])
  await post('/api/rooms/sync', { room, side: 'contra', reason: rc, name: 'Budi' })
  log(`${mode} room ${room} mode=${s.mode} ${s.error ?? ''} beat=${s.beat?.title ?? '-'} forecast=${JSON.stringify(s.forecast ?? null)}`)
  log(`  stage ${BASE}/watch/${room}`)
  return room
}

const topics = (await (await fetch(BASE + '/api/topics')).json()) as any
const beatId = arg('beat', '0a9eb53a7ccfdc1eebd3629448d9948e')
const rap = await open('rap', topics.modes.rap[0], { beat: beatId }, 'Bring the jokes about breakfast.', 'Keep it clever and smooth.', 0)
const asset = arg('asset', 'JUP')!
const fcTopic = topics.modes.forecast.find((t: any) => t.id.startsWith(`fc_${asset}_`))
if (!fcTopic) throw new Error(`no ${asset} forecast prompt`)
const fc = await open('forecast', fcTopic, {}, 'Momentum is up.', 'It drifts back down.', 1)

// Two crowd wallets: funded by the faucet, voting CONTRA once the room is READY or LIVE.
const voters: KeyPairSigner[] = [await generateKeyPairSigner(), await generateKeyPairSigner()]
for (const v of voters) log(`faucet ${v.address.slice(0, 6)}… ${JSON.stringify(await post('/api/faucet', { wallet: v.address })).slice(0, 80)}`)
let voted = 0
const done = new Set<string>()
let last: Record<string, string> = {}
for (let n = 0; n < 400 && done.size < 2; n++) {
  for (const room of [rap, fc]) {
    if (done.has(room)) continue
    const s = await show(room)
    if (room === rap && voted < voters.length && ['betting', 'opening', 'question', 'answers', 'closing'].includes(s.phase)) {
      for (const v of voters.slice(voted)) {
        try { await send(env, v, [(await getCastVoteInstructionAsync({ voter: v, room: address(room), side: 2 })) as Instruction]); voted++; log(`vote CONTRA from ${v.address.slice(0, 6)}…`) } catch (e) { log(`vote failed: ${String(e).slice(0, 120)}`) }
      }
    }
    const line = `${s.phase} scores=${s.scores.join('')} crowd=${s.crowd.pro}-${s.crowd.contra} speeches=${s.speeches?.length ?? 0}${s.forecast?.resolveAt ? ' resolveAt=' + new Date(s.forecast.resolveAt).toISOString().slice(11, 19) : ''}`
    if (line !== last[room]) log(`${room === rap ? 'rap' : 'forecast'} ${line}`)
    last[room] = line
    if (s.phase === 'over' || s.phase === 'cancelled') {
      done.add(room)
      log(`${room === rap ? 'RAP' : 'FORECAST'} ${s.phase} winner=${s.winner} reasons=${JSON.stringify(s.reasons).slice(0, 300)} settle=${s.txs?.settle?.slice(0, 12) ?? '-'}`)
    }
  }
  await new Promise((r) => setTimeout(r, 5000))
}
