import type { Context } from 'hono';
import type { Env } from './env';
import type { Deps } from './engine';
import { gatewayLlm } from './llm';
import { storeFor } from './store';
import { voicesFor } from './voice';
import { createHouseRoom, houseJoin, ownsItem, readRoom, readVoiceHash, settle, startShow } from './chain';

export type App = { Bindings: Env };

/** Everything the engine needs, built per request (cheap: no connections are opened here). */
export function depsFor(env: Env, origin: string, waitUntil: (p: Promise<unknown>) => void): Deps {
  return {
    env,
    store: storeFor(env, origin),
    llm: gatewayLlm(env),
    voices: voicesFor(env),
    chain: {
      readRoom: (room) => readRoom(env, room),
      startShow: (room) => startShow(env, room),
      settle: (room, pro, contra, rounds, hash) => settle(env, room, pro, contra, rounds, hash),
      createHouseRoom: (topic, p, c) => createHouseRoom(env, topic, p, c),
      houseJoin: (room, side, reason) => houseJoin(env, room, side, reason),
      voiceHash: (wallet) => readVoiceHash(env, wallet),
      owns: (wallet, itemId) => ownsItem(env, wallet, itemId),
    },
    now: () => Date.now(),
    defer: (p) => waitUntil(p.catch((err) => console.error('deferred', err))),
  };
}

export const depsOf = (c: Context<App>) => depsFor(c.env, new URL(c.req.url).origin, (p) => c.executionCtx.waitUntil(p));
