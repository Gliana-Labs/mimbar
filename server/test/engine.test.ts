import { beforeEach, describe, expect, it } from 'vitest';
import { address, type Address } from '@solana/kit';
import { askQuestion, hostOptions, houseOpponent, mutate, scoreRound, syncRoom, tick, type ChainOps, type Deps, EngineError } from '../src/engine';
import { MemoryStore } from '../src/store';
import { sha256, STATUS } from '../src/chain';
import type { Env } from '../src/env';
import type { Room } from '../src/generated';
import type { Llm } from '../src/llm';
import type { Voices } from '../src/voice';

/**
 * The show engine end to end against a fake chain, a scripted LLM and silent voices: a room fills, bets close, three
 * rounds are spoken and judged (by the AI host, or by Byte), and the result is settled with the right round winners.
 */
const ROOM = 'Room1111111111111111111111111111111111111111';
const A = address('11111111111111111111111111111112');
const B = address('So11111111111111111111111111111111111111112');
const TOPIC = 'Should schools ban phones during the school day?';
const R_PRO = 'Kids learn more without notifications.';
const R_CON = 'Teach self-control, do not ban tools.';

let clock: number;
let deferred: Promise<unknown>[];
let room: Room;
let settled: { rounds: number[] } | null;
let started: number;

const env = { BET_WINDOW_SECONDS: '60', CLUSTER: 'devnet' } as Env;

async function makeRoom(): Promise<Room> {
  return {
    discriminator: new Uint8Array(8),
    creator: A,
    roomId: 1n,
    mint: address('SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'),
    stake: 10_000_000n,
    topicHash: await sha256(TOPIC),
    pro: A,
    contra: address('11111111111111111111111111111111'),
    proReason: await sha256(R_PRO),
    contraReason: new Uint8Array(32),
    status: STATUS.OPEN,
    createdAt: BigInt(clock / 1000),
    readyAt: 0n,
    startedAt: 0n,
    settledAt: 0n,
    poolPro: 0n,
    poolContra: 0n,
    bettors: 0,
    votesPro: 0,
    votesContra: 0,
    roundWinners: new Uint8Array(3),
    winner: 0,
    recordHash: new Uint8Array(32),
    proClaimed: false,
    contraClaimed: false,
    bump: 255,
    vaultBump: 255,
  };
}

const chain: ChainOps = {
  readRoom: async () => room,
  startShow: async () => {
    if (room.status !== STATUS.READY) throw new Error('NotReady');
    if (clock < Number(room.readyAt) * 1000 + 60_000) throw new Error('TooEarly');
    room = { ...room, status: STATUS.LIVE };
    started++;
    return 'startSig';
  },
  settle: async (_r, _p: Address, _c: Address, rounds) => {
    settled = { rounds };
    const p = rounds.filter((x) => x === 1).length;
    const c = rounds.filter((x) => x === 2).length;
    room = { ...room, status: STATUS.SETTLED, winner: p > c ? 1 : c > p ? 2 : 3 };
    return 'settleSig';
  },
  createHouseRoom: async () => ({ room: ROOM, roomId: 1n }),
  houseJoin: async (_r, _side, reason) => {
    room = { ...room, contra: B, contraReason: await sha256(reason), status: STATUS.READY, readyAt: BigInt(clock / 1000) };
    return 'sig-house-join';
  },
      voiceHash: async () => null,
      owns: async (_w: string, itemId: number) => itemId === 15,
};

/** Scripted model: the judge always picks PRO, questions are numbered, speeches echo the side and round. */
const llm: Llm = {
  async chat(system, user) {
    if (system.includes('moderate')) return JSON.stringify({ ok: !user.includes('forbidden'), reason: 'x', cleaned: user });
    if (system.includes('impartial')) return JSON.stringify({ winner: 'pro', reason: 'Answered the question directly.' });
    if (system.includes('exactly 4 strings')) return JSON.stringify(['Q1?', 'Q2?', 'Q3?', 'Q4?']);
    const side = user.includes('FOR the motion') ? 'PRO' : 'CONTRA';
    const round = user.includes('OPENING') ? 1 : user.includes('ANSWER') ? 2 : 3;
    return `${side} speech for round ${round}. ${'word '.repeat(40)}`;
  },
};

const voices: Voices = {
  direct: false,
  speak: async () => ({ url: 'https://audio.test/x.mp3', contentType: 'audio/mpeg', durationMs: 10_000 }),
  design: async () => [],
  saveDesigned: async () => 'v',
  clone: async () => 'v',
  transcribe: async () => '',
  remove: async () => undefined,
};

function deps(): Deps {
  return { env, store: new MemoryStore(), llm, voices, chain, now: () => clock, defer: (p) => void deferred.push(p) };
}
const flush = async () => {
  while (deferred.length) await deferred.shift();
};
const advance = (ms: number) => (clock += ms);

beforeEach(async () => {
  MemoryStore.reset();
  clock = 1_800_000_000_000;
  deferred = [];
  settled = null;
  started = 0;
  room = await makeRoom();
});

async function fill(d: Deps) {
  await syncRoom(d, { room: ROOM, topic: TOPIC, side: 'pro', reason: R_PRO, name: 'Ana' });
  room = { ...room, contra: B, contraReason: await sha256(R_CON), status: STATUS.READY, readyAt: BigInt(clock / 1000) };
  return syncRoom(d, { room: ROOM, side: 'contra', reason: R_CON, name: 'Budi' });
}

describe('sync', () => {
  it('accepts texts only when their sha256 matches the chain', async () => {
    const d = deps();
    await expect(syncRoom(d, { room: ROOM, topic: 'another topic' })).rejects.toThrow(EngineError);
    const s = await syncRoom(d, { room: ROOM, topic: TOPIC });
    expect(s.phase).toBe('waiting');
    await expect(syncRoom(d, { room: ROOM, side: 'pro', reason: 'not what was signed' })).rejects.toThrow(/does not match/);
    const s2 = await syncRoom(d, { room: ROOM, side: 'pro', reason: R_PRO, name: 'Ana<script>' });
    expect(s2.pro?.name).toBe('Anascript');
    expect(s2.pro?.wallet).toBe(A);
  });

  it('a room keeps the stage its creator picked; unknown stages fall back to candy', async () => {
    expect((await syncRoom(deps(), { room: ROOM, topic: TOPIC, theme: 'keraton' })).theme).toBe('keraton');
    MemoryStore.reset(); // the stage is fixed when the show is first created
    expect((await syncRoom(deps(), { room: ROOM, topic: TOPIC, theme: 'moon' })).theme).toBe('candy');
  });

  it('a filled room is open for bets until the window passes', async () => {
    const d = deps();
    const s = await fill(d);
    expect(s.phase).toBe('betting');
    expect(await tick(d, ROOM)).not.toBe('started');
    advance(61_000);
    expect(await tick(d, ROOM)).toBe('started');
    expect(started).toBe(1);
  });

  it("keeps bets open for the creator's chosen wait (5 minutes), then starts", async () => {
    const d = deps();
    await syncRoom(d, { room: ROOM, topic: TOPIC, wait: 300 });
    const s = await fill(d);
    expect(s.waitS).toBe(300);
    advance(61_000);
    expect(await tick(d, ROOM)).not.toBe('started'); // the minimum passed, the creator's wait has not
    advance(240_000);
    expect(await tick(d, ROOM)).toBe('started');
  });
});

describe('a full show with the AI host', () => {
  it('three rounds, a question, and the settlement carries the round winners', async () => {
    const d = deps();
    await fill(d);
    advance(61_000);
    await tick(d, ROOM);
    let s = (await d.store.getShow(ROOM))!;
    expect(s.phase).toBe('opening');
    expect(s.speeches.map((x) => `${x.side}${x.round}`)).toEqual(['pro1', 'contra1']);
    // The host cannot score before the speeches have played.
    expect(hostOptions(s, clock).can).toEqual(['wait']);
    expect(await tick(d, ROOM)).toBe('idle');

    for (let i = 0; i < 12 && s.phase !== 'over'; i++) {
      advance(30_000);
      await tick(d, ROOM);
      await flush();
      s = (await d.store.getShow(ROOM))!;
    }
    expect(s.phase).toBe('over');
    expect(s.question).toMatch(/^Q[1-4]\?$/);
    expect(s.speeches).toHaveLength(6);
    expect(s.scores).toEqual([1, 1, 1]);
    expect(settled?.rounds).toEqual([1, 1, 1]);
    expect(s.winner).toBe(1);
    expect(s.recordHash).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('Byte hosting', () => {
  it('Byte decides; the AI host stays out while Byte is active, and takes over when it goes idle', async () => {
    const d = deps();
    await fill(d);
    await mutate(d, ROOM, (s) => ((s.host = { kind: 'byte', name: 'byte', runId: 'r1', lastSeen: clock }), s));
    advance(61_000);
    await mutate(d, ROOM, (s) => ((s.host!.lastSeen = clock), s));
    await tick(d, ROOM);
    advance(25_000);
    await mutate(d, ROOM, (s) => ((s.host!.lastSeen = clock), s));
    expect(await tick(d, ROOM)).toBe('byte hosting');

    const byte = { kind: 'byte' as const, name: 'byte', runId: 'r1' };
    await scoreRound(d, ROOM, 'contra', 'better rebuttal', byte);
    await flush();
    // A repeated score (a retry after a timeout) is refused in words.
    await expect(scoreRound(d, ROOM, 'contra', 'better rebuttal', byte)).rejects.toThrow(/Cannot score now/);
    await askQuestion(d, ROOM, 2, byte);
    await flush();
    let s = (await d.store.getShow(ROOM))!;
    expect(s.question).toBe('Q3?');
    expect(s.reasons[0]).toBe('better rebuttal');

    // Byte goes quiet for longer than the idle rule: the AI host finishes the show.
    for (let i = 0; i < 10 && s.phase !== 'over'; i++) {
      advance(130_000);
      await tick(d, ROOM);
      await flush();
      s = (await d.store.getShow(ROOM))!;
    }
    expect(s.phase).toBe('over');
    expect(settled?.rounds[0]).toBe(2);
    expect(s.scores).toEqual([2, 1, 1]);
  });

  it('a hidden reason: the content check keeps it on-chain but out of the agent', async () => {
    const d = deps();
    await syncRoom(d, { room: ROOM, topic: TOPIC });
    const bad = 'forbidden words here';
    room = { ...room, proReason: await sha256(bad) };
    const s = await syncRoom(d, { room: ROOM, side: 'pro', reason: bad });
    expect(s.pro?.reasonHidden).toBe(true);
  });
});

describe('concurrency', () => {
  it('two writers on the same version: exactly one lands', async () => {
    const d = deps();
    await syncRoom(d, { room: ROOM, topic: TOPIC });
    const s = (await d.store.getShow(ROOM))!;
    const a = { ...structuredClone(s), version: s.version + 1, moves: 1 };
    const b = { ...structuredClone(s), version: s.version + 1, moves: 2 };
    expect(await d.store.putShow(a)).toBe(true);
    expect(await d.store.putShow(b)).toBe(false);
  });
});

describe('house AI opponent', () => {
  it('takes the open seat of a FREE room, only for its creator, only while it waits', async () => {
    const d = deps();
    await syncRoom(d, { room: ROOM, topic: TOPIC, side: 'pro', reason: R_PRO, name: 'Ana' });
    await expect(houseOpponent(d, ROOM, A)).rejects.toThrow(/free rooms/); // stake 10: the house never risks tokens
    room = { ...room, stake: 0n };
    await expect(houseOpponent(d, ROOM, B)).rejects.toThrow(/Only the player who opened/);
    const s = await houseOpponent(d, ROOM, A);
    expect(s.contra?.name).toMatch(/^House AI/);
    expect(s.contra?.wallet).toBe(B);
    expect(s.phase).toBe('betting');
    await expect(houseOpponent(d, ROOM, A)).rejects.toThrow(/already has two players/);
  });
});
