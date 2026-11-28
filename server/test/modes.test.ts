import { describe, expect, it } from 'vitest';
import { topicMode } from '../src/engine';
import { judgePrompt, speechPrompt } from '../src/llm';
import { MODE_IDS, modeOf, publicModes } from '../src/modes';

describe('show formats', () => {
  it('forecast is decided by the outcome, roast and rap by the crowd', () => {
    expect(modeOf('forecast').outcome).toBe(true);
    expect([modeOf('roast').crowdDecides, modeOf('rap').crowdDecides, modeOf('debate').crowdDecides]).toEqual([true, true, undefined]);
  });
  it('five modes, each with two named sides and three rounds; unknown means debate', () => {
    expect(MODE_IDS).toEqual(['debate', 'roast', 'court', 'pitch', 'rap', 'forecast']);
    for (const m of publicModes()) expect([m.sides.pro, m.sides.contra, ...m.rounds].every(Boolean)).toBe(true);
    expect(modeOf('quiz').id).toBe('debate');
    expect(modeOf(undefined).id).toBe('debate');
  });
  it('prompts carry the format: the agent gets its role, the judge its criteria', () => {
    const sp = speechPrompt({ topic: 'The cat is accused of stealing the fish.', side: 'contra', reason: null, round: 1, opponentLast: null, question: null, mode: 'court' });
    expect(sp.user).toMatch(/DEFENCE/);
    const jp = judgePrompt({ topic: 'Morning coffee', round: 3, question: null, pro: 'a', contra: 'b', mode: 'rap' });
    expect(jp.system).toMatch(/verse/);
    expect(jp.user).toMatch(/MC Blue/);
  });
  it('daily prompt ids say their mode', () => {
    expect(topicMode('t_2026-11-28_roast_1')).toBe('roast');
    expect(topicMode('t_2026-11-28_2')).toBe('debate');
    expect(topicMode('c_abc')).toBe('debate');
  });
});
