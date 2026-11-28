import { describe, expect, it } from 'vitest';
import { decodePythPrice, forecastId, forecastText, parseForecast } from '../src/forecast';

describe('forecast', () => {
  it('an UP/DOWN prompt is only valid when its id and text agree', () => {
    const id = forecastId('SOL'), text = forecastText('SOL');
    expect(text).toBe('Will SOL go up in the 15 minutes after the show starts?');
    expect(parseForecast(id, text)).toEqual({ asset: 'SOL' });
    expect(parseForecast(forecastId('JUP'), text)).toBeNull(); // a different asset in the id
    expect(parseForecast('fc_BONK_up', 'Will BONK go up in the 15 minutes after the show starts?')).toBeNull(); // not listed
    expect(parseForecast('t_2026-11-28_1', text)).toBeNull();
  });
  it('older fixed-line shows still parse', () => {
    expect(parseForecast('fc_SOL_71320000', 'Will SOL be above $71.32, 15 minutes after the show starts?')).toEqual({ asset: 'SOL', micro: 71_320_000 });
    expect(parseForecast('fc_PYTH_46430', 'Will PYTH be above $0.04643, 15 minutes after the show starts?')).toEqual({ asset: 'PYTH', micro: 46_430 });
    expect(parseForecast('fc_SOL_70000000', 'Will SOL be above $71.32, 15 minutes after the show starts?')).toBeNull();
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
