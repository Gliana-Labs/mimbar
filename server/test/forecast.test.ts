import { describe, expect, it } from 'vitest';
import { decodePythPrice, forecastId, forecastText, parseForecast } from '../src/forecast';

describe('forecast', () => {
  it('a prompt is only valid when its id and text agree on the line', () => {
    const id = forecastId('SOL', 71_320_000), text = forecastText('SOL', 71_320_000);
    expect(text).toBe('Will SOL be above $71.32, 15 minutes after the show starts?');
    expect(parseForecast(id, text)).toEqual({ asset: 'SOL', micro: 71_320_000 });
    expect(parseForecast(forecastId('SOL', 70_000_000), text)).toBeNull(); // a different line in the id
    expect(parseForecast(forecastId('JUP', 71_320_000), text)).toBeNull(); // a different asset in the id
    expect(parseForecast('fc_BONK_1000', 'Will BONK be above $0.00100, 15 minutes after the show starts?')).toBeNull(); // not a listed asset
    expect(parseForecast('t_2026-11-28_1', text)).toBeNull();
  });
  it('cheap tokens get enough digits for a real line', () => {
    expect(forecastText('PYTH', 46_430)).toBe('Will PYTH be above $0.04643, 15 minutes after the show starts?');
    expect(forecastText('JUP', 241_600)).toBe('Will JUP be above $0.2416, 15 minutes after the show starts?');
  });
  it('decodes a Pyth PriceUpdateV2 account (Full verification)', () => {
    const b = new Uint8Array(8 + 32 + 1 + 32 + 8 + 8 + 4 + 8);
    const v = new DataView(b.buffer);
    let o = 40;
    b[o] = 1; o += 1; // Full
    o += 32; // feed id
    v.setBigInt64(o, 7132034492n, true); o += 8;
    o += 8; // conf
    v.setInt32(o, -8, true); o += 4;
    v.setBigInt64(o, 1795843468n, true);
    expect(decodePythPrice(b)).toEqual({ price: 71.32034492, publishTime: 1795843468 });
  });
});
