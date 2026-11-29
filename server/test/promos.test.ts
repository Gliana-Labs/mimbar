import { beforeEach, describe, expect, it } from 'vitest';
import { activeAds, assignSponsor, HOUSE_ADS, rankOf, removeAd, type Ad } from '../src/promos';
import { MemoryStore } from '../src/store';
import type { Deps } from '../src/engine';

// Sponsor listings are kept forever; each room that goes on air takes one show from a listing with shows left (the
// least shown, boosted first); with no quota anywhere it gets a house sponsor.
let clock = 1_800_000_000_000;
const deps = () => ({ store: new MemoryStore(), now: () => clock }) as unknown as Deps;
const ad = (id: string, quota: number, extra: Partial<Ad> = {}): Ad => ({ id, text: `ad ${id}`, by: id, until: 0, quota, shown: 0, createdAt: clock, owner: 'w', ...extra });

describe('sponsor quota', () => {
  beforeEach(() => MemoryStore.reset());
  it('rooms use up shows, least-shown first; empty listings stay listed; then house sponsors', async () => {
    const d = deps();
    await d.store.putKey('sponsors', JSON.stringify([ad('a', 2), ad('b', 1), ad('c', 0)]), 1000);
    const picks = [];
    for (let i = 0; i < 4; i++) picks.push((await assignSponsor(d)).id);
    expect(picks.slice(0, 3).sort()).toEqual(['a', 'a', 'b']);
    expect(HOUSE_ADS.map((h) => h.id)).toContain(picks[3]);
    const left = await activeAds(d);
    expect(left.map((x) => [x.id, x.quota])).toEqual(expect.arrayContaining([['a', 0], ['b', 0], ['c', 0]]));
    expect(left).toHaveLength(3); // listed forever
  });
  it('a boosted listing goes first on air (banners), while the page stays in total-paid order', async () => {
    const d = deps();
    await d.store.putKey('sponsors', JSON.stringify([ad('a', 5, { paid: 3_000_000 }), ad('b', 5, { paid: 2_500_000, featuredUntil: clock + 1000 })]), 1000);
    expect((await activeAds(d))[0].id).toBe('a');
    expect((await assignSponsor(d)).id).toBe('b');
  });
});

describe('sponsor leaderboard', () => {
  beforeEach(() => MemoryStore.reset());
  it('ranks and lists by total paid, a running boost included in the total but not jumping the list', async () => {
    const d = deps();
    await d.store.putKey('sponsors', JSON.stringify([ad('a', 1, { paid: 2_000_000 }), ad('b', 1, { paid: 6_000_000 }), ad('c', 1, { paid: 4_500_000, featuredUntil: clock + 1000 })]), 1000);
    const list = await activeAds(d);
    expect(list.map((x) => x.id)).toEqual(['b', 'c', 'a']); // the list follows the rank
    expect([rankOf(list, 'b'), rankOf(list, 'c'), rankOf(list, 'a')]).toEqual([1, 2, 3]);
    expect(rankOf(list, HOUSE_ADS[0].id)).toBe(4); // house sponsors rank after every paid one
  });
});

describe('boost amounts', () => {
  beforeEach(() => MemoryStore.reset());
  it('#1 is whoever spent the most in total, however recent the boosts', async () => {
    const d = deps();
    const soon = clock + 1000;
    await d.store.putKey('sponsors', JSON.stringify([ad('a', 1, { paid: 9_000_000, featuredUntil: soon, boost: 500_000 }), ad('b', 1, { paid: 2_000_000, featuredUntil: soon, boost: 3_000_000 }), ad('c', 1, { paid: 20_000_000 })]), 1000);
    expect((await activeAds(d)).map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('taking a listing down', () => {
  beforeEach(() => MemoryStore.reset());
  it('only its owner can, and it is gone from the list', async () => {
    const d = deps();
    await d.store.putKey('sponsors', JSON.stringify([ad('a', 3, { owner: 'alice' }), ad('b', 3, { owner: 'bob' })]), 1000);
    await expect(removeAd(d, 'bob', 'a')).rejects.toThrow(/owner/);
    expect(await removeAd(d, 'alice', 'a')).toBe(true);
    expect((await activeAds(d)).map((x) => x.id)).toEqual(['b']);
  });
});
