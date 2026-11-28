import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cleanLook, getLook, houseVoiceId, putLook, SHOP, wearOnlyOwned } from '../src/look';
import { MemoryStore } from '../src/store';

describe('characters', () => {
  it('keeps valid choices, cleans the name, falls back on unknown values', () => {
    expect(cleanLook({ name: ' Coco <b>!', color: '#38BDF8', hat: 'beret', voice: 'uncle' })).toEqual({ name: 'Coco b', color: '#38BDF8', hat: 'beret', voice: 'uncle', skin: 'none', eyes: 'none', effect: 'none', useHouse: false });
    const prev = { name: 'Coco', color: '#38BDF8', hat: 'beret' as const, voice: 'uncle' as const, skin: 'none' as const, eyes: 'none' as const, effect: 'none' as const, useHouse: false };
    // The crown is the winner's, not a hat you can pick; a made-up colour or voice keeps what you had.
    expect(cleanLook({ hat: 'crown', color: 'red', voice: 'elon' }, prev)).toEqual(prev);
    // Any hex colour from the hue bar is fine (stored upper-case); anything else is not.
    expect(cleanLook({ color: '#a1b2c3' }).color).toBe('#A1B2C3');
    expect(cleanLook({ color: '#a1b2c3; drop' }).color).toBe('#FF5C8A');
  });

  it('round-trips through the store and maps house voices to premade ids', async () => {
    const store = new MemoryStore();
    await putLook(store, 'W1', cleanLook({ name: 'Budi', voice: 'professor' }));
    expect((await getLook(store, 'W1'))?.name).toBe('Budi');
    expect(await getLook(store, 'W2')).toBeNull();
    expect(houseVoiceId('professor')).toBe('JBFqnCBsd6RMkjVDRZzb');
    expect(houseVoiceId('nope')).toBeUndefined();
  });
});

describe('shop', () => {
  it('lists the same prices, in the same order, as the program (ITEM_PRICES)', () => {
    const rs = readFileSync(new URL('../../anchor/programs/mimbar/src/constants.rs', import.meta.url).pathname, 'utf8');
    const block = rs.slice(rs.indexOf('ITEM_PRICES'), rs.indexOf('];', rs.indexOf('ITEM_PRICES')));
    const onChain = [...block.matchAll(/(\d[\d_]*)_000_000/g)].map((m) => Number(m[1].replace(/_/g, '')));
    expect(onChain).toEqual(SHOP.map((x) => x.price));
  });

  it('a look wears only what the wallet bought', () => {
    const look = cleanLook({ skin: 'gold', eyes: 'heart', effect: 'notes', hat: 'halo' });
    expect(wearOnlyOwned(look, new Set())).toMatchObject({ skin: 'none', eyes: 'none', effect: 'none', hat: 'none' });
    // gold = 3, heart = 5, halo = 12 owned; notes (10) not.
    expect(wearOnlyOwned(look, new Set([3, 5, 12]))).toMatchObject({ skin: 'gold', eyes: 'heart', effect: 'none', hat: 'halo' });
    // Free hats need nothing.
    expect(wearOnlyOwned(cleanLook({ hat: 'beret' }), new Set()).hat).toBe('beret');
  });
});
