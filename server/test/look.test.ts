import { describe, expect, it } from 'vitest';
import { cleanLook, getLook, houseVoiceId, putLook } from '../src/look';
import { MemoryStore } from '../src/store';

describe('characters', () => {
  it('keeps valid choices, cleans the name, falls back on unknown values', () => {
    expect(cleanLook({ name: ' Coco <b>!', color: '#38BDF8', hat: 'beret', voice: 'uncle' })).toEqual({ name: 'Coco b', color: '#38BDF8', hat: 'beret', voice: 'uncle' });
    const prev = { name: 'Coco', color: '#38BDF8', hat: 'beret' as const, voice: 'uncle' as const };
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
