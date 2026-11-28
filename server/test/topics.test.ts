import { describe, expect, it } from 'vitest';
import { similarMotion } from '../src/llm';

describe('daily motions', () => {
  it('a rephrase of a recent motion counts as the same debate', () => {
    expect(similarMotion('Should space tourism companies be taxed to fund reforestation?', 'Should we tax space tourism companies to pay for reforestation?')).toBe(true);
    expect(similarMotion('Should AI tutors replace homework?', 'Should AI tutors replace homework in schools?')).toBe(true);
  });
  it('different debates are not', () => {
    expect(similarMotion('Should space tourism companies be taxed to fund reforestation?', 'Should cities ban cars from their centres?')).toBe(false);
    expect(similarMotion('Should AI tutors replace homework?', 'Should AI write movie scripts?')).toBe(false);
  });
});
