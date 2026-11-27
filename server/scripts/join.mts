/**
 * Join an open room as the other side with a throwaway wallet (live faucet tokens), for testing a room made on a
 * phone:  npx tsx scripts/join.mts --room <ROOM_PDA> [--name Budi] [--reason "..."] [--base https://mimbar.glianalabs.com]
 * --key <keypair.json>: use an already funded wallet instead of the faucet (the faucet allows 5 a day per connection).
 */
import { readFileSync } from 'node:fs'
import { address, createKeyPairSignerFromBytes, generateKeyPairSigner, type Instruction } from '@solana/kit'
import { ataOf, send, sha256 } from '../src/chain.ts'
import { findVaultPda, getJoinRoomInstructionAsync } from '../src/generated/index.ts'
import type { Env } from '../src/env.ts'

const arg = (n: string, d = '') => {
  const i = process.argv.indexOf(`--${n}`)
  return i > 0 ? process.argv[i + 1] : d
}
const BASE = arg('base', 'https://mimbar.glianalabs.com')
const room = address(arg('room'))
const name = arg('name', 'Budi')
const cfg = (await (await fetch(`${BASE}/api/config`)).json()) as { rpc: string; mint: string }
const env = { RPC_URL: cfg.rpc } as Env
const mint = address(cfg.mint)
const show = (await (await fetch(`${BASE}/api/shows/${room}`)).json()) as { pro: unknown; contra: unknown }
const side = show.pro ? 'contra' : 'pro'
const reason = arg('reason', side === 'contra'
  ? 'A new tax scares off an industry that is barely born; fund forests from the polluters we already have.'
  : 'Every launch burns tonnes of fuel for a joyride; the people who can afford it can afford to plant trees.')

const keyFile = arg('key')
const me = keyFile ? await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(readFileSync(keyFile, 'utf8')))) : await generateKeyPairSigner()
if (!keyFile) {
  const f = await fetch(`${BASE}/api/faucet`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ wallet: me.address }) })
  if (!f.ok) throw new Error(`faucet: ${await f.text()}`)
  await new Promise((r) => setTimeout(r, 5000))
}
const [vault] = await findVaultPda({ room })
await send(env, me, [(await getJoinRoomInstructionAsync({ joiner: me, room, vault, joinerToken: await ataOf(me.address, mint), reasonHash: await sha256(reason) })) as Instruction])
const s = await fetch(`${BASE}/api/rooms/sync`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room, side, reason, name }) })
console.log(`joined as ${side} (${name}) from ${me.address}; sync ${s.status}`)
console.log(`stage: ${BASE}/watch/${room}`)
