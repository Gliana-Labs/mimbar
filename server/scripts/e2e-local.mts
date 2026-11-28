/**
 * End to end against a LOCAL validator (solana-test-validator with program/mimbar loaded, then setup.mts): two
 * players get tSKR from the faucet, one opens a room with a stake, the other joins, a third bets, the AI host runs the
 * whole show with real speech writing through the GlianaAI gateway, the room settles on-chain, and everyone claims.
 * Then the balances are checked against the rules.
 *
 *   npx tsx scripts/e2e-local.mts --mint <MINT from setup>
 *
 * Paid: speech writing and voices go through the gateway on ~/.config/gliana/key (a few cents). Keys are read in
 * memory and never printed.
 */
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { address, createKeyPairSignerFromBytes, createSolanaRpc, generateKeyPairSigner, type Instruction, type KeyPairSigner } from '@solana/kit';
import { ataOf, faucet, readRoom, send, settle, startShow, createHouseRoom, houseJoin, sha256, STATUS } from '../src/chain.ts';
import { syncRoom, tick, type Deps } from '../src/engine.ts';
import { gatewayLlm } from '../src/llm.ts';
import { voicesFor } from '../src/voice.ts';
import { MemoryStore } from '../src/store.ts';
import {
  findRoomPda,
  findVaultPda,
  getCastVoteInstructionAsync,
  getClaimBetInstructionAsync,
  getClaimStakeInstructionAsync,
  getCreateRoomInstructionAsync,
  getJoinRoomInstructionAsync,
  getPlaceBetInstructionAsync,
} from '../src/generated/index.ts';
import type { Env } from '../src/env.ts';

const arg = (n: string, d = '') => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const HOME = homedir();
const env: Env = {
  CLUSTER: 'devnet',
  RPC_URL: arg('rpc', 'http://127.0.0.1:8899'),
  PROGRAM_ID: 'EEyrv4My7kSgbn9Ta9e3GwGzVJL7Wz3oEhHB2FDZCPfo',
  MINT: arg('mint'),
  PUBLIC_URL: 'http://localhost',
  GATEWAY_URL: 'https://api.glianalabs.com',
  LLM_MODEL: arg('model', 'gemini-3.5-flash-lite'),
  BET_WINDOW_SECONDS: arg('window', '10'),
  HOST_KEY: readFileSync(`${HOME}/.config/solana/mimbar-host-devnet.json`, 'utf8'),
  GLIANA_KEY: readFileSync(`${HOME}/.config/gliana/key`, 'utf8').trim(),
};
if (!env.MINT) throw new Error('--mint is required (printed by setup.mts)');
const rpc = createSolanaRpc(env.RPC_URL);
const mint = address(env.MINT);

let offset = 0;
const pending: Promise<unknown>[] = [];
const deps: Deps = {
  env,
  store: new MemoryStore('http://localhost'),
  llm: gatewayLlm(env),
  voices: voicesFor(env),
  chain: {
    readRoom: (r) => readRoom(env, r),
    startShow: (r) => startShow(env, r),
    settle: (r, p, c, rounds, h) => settle(env, r, p, c, rounds, h),
    createHouseRoom: (t, p, c) => createHouseRoom(env, t, p, c),
    houseJoin: (r, s, reason) => houseJoin(env, r, s, reason),
  },
  now: () => Date.now() + offset,
  defer: (p) => void pending.push(p),
};
const flush = async () => {
  while (pending.length) await pending.shift();
};
const tokens = async (owner: string) => {
  try {
    return BigInt((await rpc.getTokenAccountBalance(await ataOf(address(owner), mint)).send()).value.amount);
  } catch {
    return 0n;
  }
};
const SKR = (n: number) => BigInt(n) * 1_000_000n;
// Local validator: airdrop. Devnet: the faucet below already sends 0.02 SOL, enough for rooms, bets and votes.
const local = env.RPC_URL.includes('127.0.0.1') || env.RPC_URL.includes('localhost');
const sol = async (s: KeyPairSigner) => {
  if (local) await rpc.requestAirdrop(s.address, 2_000_000_000n as never).send();
};

const host = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(env.HOST_KEY!)));
void host;
const [ana, budi, cici] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
for (const p of [ana, budi, cici]) {
  await sol(p);
  await faucet(env, p.address);
}
await new Promise((r) => setTimeout(r, local ? 1000 : 4000));
console.log('faucet: each player holds', Number(await tokens(ana.address)) / 1e6, 'tSKR');

const topic = 'Should schools ban phones during the school day?';
const rPro = 'Phones split attention; kids learn and play better without them.';
const rCon = 'Banning tools teaches nothing; schools should teach self-control.';
const roomId = BigInt(Date.now());
const [room] = await findRoomPda({ creator: ana.address, roomId });
const [vault] = await findVaultPda({ room });
await send(env, ana, [
  (await getCreateRoomInstructionAsync({ creator: ana, mint, room, vault, creatorToken: await ataOf(ana.address, mint), roomId, topicHash: await sha256(topic), side: 1, reasonHash: await sha256(rPro), stake: SKR(10) })) as Instruction,
]);
await syncRoom(deps, { room, topic, side: 'pro', reason: rPro, name: 'Ana' });
await send(env, budi, [(await getJoinRoomInstructionAsync({ joiner: budi, room, vault, joinerToken: await ataOf(budi.address, mint), reasonHash: await sha256(rCon) })) as Instruction]);
await syncRoom(deps, { room, side: 'contra', reason: rCon, name: 'Budi' });
await send(env, cici, [(await getPlaceBetInstructionAsync({ bettor: cici, room, vault, bettorToken: await ataOf(cici.address, mint), side: 2, amount: SKR(20) })) as Instruction]);
await send(env, ana, [(await getPlaceBetInstructionAsync({ bettor: ana, room, vault, bettorToken: await ataOf(ana.address, mint), side: 1, amount: SKR(5) })) as Instruction]);
await send(env, cici, [(await getCastVoteInstructionAsync({ voter: cici, room, side: 2 })) as Instruction]);
console.log('room', room, 'filled, bets placed: PRO 5, CONTRA 20');
if (!local) console.log(`watch: https://explorer.solana.com/address/${room}?cluster=devnet`);

// Run the show with the AI host. Listening time is skipped (the engine's clock jumps), the betting window is real.
let s = await deps.store.getShow(room);
for (let i = 0; i < 120 && s?.phase !== 'over'; i++) {
  const did = await tick(deps, room);
  await flush();
  s = await deps.store.getShow(room);
  if (s && deps.now() < s.listenUntil) offset += s.listenUntil - deps.now() + 100;
  if (did !== 'idle') console.log(`tick: ${did.padEnd(16)} phase=${s?.phase} speeches=${s?.speeches.length} scores=${s?.scores.join('')}${s?.error ? ' ERROR ' + s.error : ''}`);
  if (s?.phase === 'betting') await new Promise((r) => setTimeout(r, 2000));
}
if (s?.phase !== 'over') throw new Error(`show did not finish: phase ${s?.phase} ${s?.error ?? ''}`);
for (const sp of s.speeches) console.log(`  [r${sp.round} ${sp.side}] ${sp.text.slice(0, 110)}… ${sp.audioUrl ? '(audio)' : '(no audio)'}`);
console.log('question:', s.question);
console.log('host reasons:', s.reasons.join(' | '));

const chainRoom = (await readRoom(env, room))!;
console.log('on-chain status', chainRoom.status === STATUS.SETTLED ? 'SETTLED' : chainRoom.status, 'winner', chainRoom.winner, 'rounds', [...chainRoom.roundWinners].join(','));

// Claims.
const before = { ana: await tokens(ana.address), budi: await tokens(budi.address), cici: await tokens(cici.address) };
const tryClaim = async (who: KeyPairSigner, ix: Promise<unknown>) => {
  try {
    await send(env, who, [(await ix) as Instruction]);
    return 'ok';
  } catch (e) {
    return String(e).includes('NothingToClaim') || String(e).includes('0x177') ? 'nothing to claim' : `failed: ${String(e).slice(0, 80)}`;
  }
};
for (const [name, who] of [['ana', ana], ['budi', budi]] as const)
  console.log(`claim stake ${name}:`, await tryClaim(who, getClaimStakeInstructionAsync({ owner: who, room, vault, ownerToken: await ataOf(who.address, mint) })));
for (const [name, who] of [['ana', ana], ['cici', cici]] as const)
  console.log(`claim bet ${name}:`, await tryClaim(who, getClaimBetInstructionAsync({ owner: who, room, vault, ownerToken: await ataOf(who.address, mint) })));
const after = { ana: await tokens(ana.address), budi: await tokens(budi.address), cici: await tokens(cici.address) };
console.log('balance change (tSKR):', Object.fromEntries(Object.entries(after).map(([k, v]) => [k, Number(v - before[k as 'ana']) / 1e6])));
console.log('vault left:', Number((await rpc.getTokenAccountBalance(vault).send()).value.amount) / 1e6);

const w = chainRoom.winner;
const expectAna = w === 1 ? SKR(20) + SKR(5) + SKR(20) : w === 3 ? SKR(10) + SKR(5) : 0n;
const expectBudi = w === 2 ? SKR(20) : w === 3 ? SKR(10) : 0n;
const expectCici = w === 2 ? SKR(25) : w === 3 ? SKR(20) : 0n;
const ok = after.ana - before.ana === expectAna && after.budi - before.budi === expectBudi && after.cici - before.cici === expectCici;
console.log(ok ? 'PAYOUTS MATCH THE RULES' : 'PAYOUT MISMATCH');
process.exit(ok ? 0 : 1);
