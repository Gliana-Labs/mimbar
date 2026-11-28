import type { Side } from './types';

/**
 * Show formats (five, picked 2026-11-28: quiz, deal and forecast were dropped as hard to judge fairly or too close to
 * debate). Every mode runs the same engine and the same on-chain room (two sides, a stake each, bets, three rounds
 * the host gives to a side, settle): only the words change, so the program needs no change for a new mode. The app
 * and the stage read this list from GET /api/config, so a mode is defined once, here.
 *
 * "pro" and "contra" stay the internal side names (they are the program's sides); each mode names them for people.
 */
export interface Mode {
  id: ModeId;
  name: string;
  emoji: string;
  /** What a prompt is called in this mode ("motion", "case"…). */
  noun: string;
  sides: Record<Side, string>;
  /** The three round names shown on stage. */
  rounds: [string, string, string];
  /** Who each side is, told to its agent. */
  role: Record<Side, string>;
  /** What each round's speech must do. */
  task: [string, string, string];
  /** What the host writes before round 2 (4 options; Byte or the AI host picks one). */
  hostAsk: string;
  /** What the judge rewards. */
  judge: string;
  /** For daily prompts: what to generate, and a few fallbacks. */
  topicSpec: string;
  fallbacks: string[];
  /** What a player writes when taking a side. */
  reasonHint: string;
  /** Words per speech (rap verses and quiz answers are shorter). */
  words: [number, number];
  /** Taste, not facts: the crowd's favourite (on-chain votes) takes the deciding round 3; no votes or a tie, the host decides. */
  crowdDecides?: boolean;
  /** Decided by a real-world outcome (forecast.ts: Pyth's SOL price), not by the host: rounds are not scored. */
  outcome?: boolean;
}

export type ModeId = 'debate' | 'roast' | 'court' | 'pitch' | 'rap' | 'forecast';

const m = (x: Mode) => x;
export const MODES: Record<ModeId, Mode> = {
  debate: m({
    id: 'debate', name: 'Debate', emoji: '🎙', noun: 'motion',
    sides: { pro: 'PRO', contra: 'CONTRA' }, rounds: ['Opening', 'Host question', 'Closing'],
    role: { pro: 'You argue FOR the motion (PRO).', contra: 'You argue AGAINST the motion (CONTRA).' },
    task: ['your OPENING statement: state your position and your strongest argument', "your ANSWER to the host's question, then one rebuttal of your opponent", 'your CLOSING statement: rebut your opponent once more and land a memorable final line'],
    hostAsk: 'Write 4 sharp, different questions for round 2 that both sides must answer.',
    judge: 'the quality of argument in THIS round: relevance, evidence and reasoning, rebuttal, clarity. Ignore which side you agree with.',
    topicSpec: 'short yes/no debate motions ending in "?"',
    fallbacks: ['Should homework be banned in primary schools?', 'Should cities ban cars from their centres?', 'Should AI-generated art win art prizes?'],
    reasonHint: 'One reason, in your own words', words: [55, 85],
  }),
  roast: m({
    id: 'roast', name: 'Roast', emoji: '🔥', noun: 'roast',
    sides: { pro: 'Team YES', contra: 'Team NO' }, rounds: ['Opener', 'Roast target', 'Final burn'],
    role: { pro: 'You are Team YES: you love the thing and roast everyone who does not.', contra: 'You are Team NO: you roast the thing and the people who love it.' },
    task: ['a playful ROAST OPENER: three quick jokes for your side', "a roast of the target the host named, with a comeback at your opponent's last joke", 'your FINAL BURN: one last combo and a mic-drop line'],
    hostAsk: 'Write 4 funny roast targets (a habit, a type of fan, a situation) related to the topic for round 2.',
    judge: 'which roast was FUNNIER and more clever in THIS round: wordplay, timing, callbacks. Kind roasting only: mean or hateful jokes lose.',
    topicSpec: 'light, silly "X: yes or no?" roast topics (food, habits, pop culture, tech habits), ending in "?"',
    fallbacks: ['Pineapple on pizza: yes or no?', 'Replying to emails at midnight: yes or no?', 'Cats over dogs: yes or no?'],
    reasonHint: 'Your best joke idea (your agent builds on it)', words: [45, 75], crowdDecides: true,
  }),
  court: m({
    id: 'court', name: 'Courtroom', emoji: '⚖️', noun: 'case',
    sides: { pro: 'Prosecution', contra: 'Defence' }, rounds: ['Opening', 'Cross-question', 'Closing'],
    role: { pro: 'You are the PROSECUTION: prove the accused is guilty.', contra: 'You are the DEFENCE: prove the accused is not guilty.' },
    task: ['your OPENING statement to the court: the story and your key evidence', "your ANSWER to the judge's cross-question, then poke a hole in the other side's case", 'your CLOSING argument: why the verdict must go your way'],
    hostAsk: "Write 4 pointed cross-questions the judge asks both lawyers, about the case's evidence and motives.",
    judge: 'which lawyer made the more convincing case in THIS round: evidence, logic, persuasion. It is a comic trial; stay fair.',
    topicSpec: 'funny, harmless court cases in one sentence, e.g. "The cat is accused of stealing the fish."',
    fallbacks: ['The cat is accused of stealing the fish.', 'The robot vacuum is accused of eating a sock on purpose.', 'The office printer is accused of jamming only on deadline days.'],
    reasonHint: 'Your key piece of evidence or argument', words: [55, 85],
  }),
  pitch: m({
    id: 'pitch', name: 'Pitch', emoji: '💼', noun: 'challenge',
    sides: { pro: 'Founder Blue', contra: 'Founder Pink' }, rounds: ['Pitch', 'Investor question', 'Final ask'],
    role: { pro: 'You are Founder Blue pitching your own startup that solves the challenge.', contra: 'You are Founder Pink pitching your own, different startup that solves the challenge.' },
    task: ['your PITCH: the problem, your product, why now', "your ANSWER to the investor's question, and why your idea beats the other founder's", 'your FINAL ASK: what you need and the one line investors will remember'],
    hostAsk: 'Write 4 tough investor questions (market, money, risks, competition) both founders must answer.',
    judge: 'which startup is more investable after THIS round: clear problem, smart product, convincing answers.',
    topicSpec: 'everyday problems a startup could solve, phrased as a challenge, e.g. "Make grocery shopping take 5 minutes."',
    fallbacks: ['Make grocery shopping take five minutes.', 'Help people actually keep their New Year resolutions.', 'Make moving house less stressful.'],
    reasonHint: 'Your startup idea in one line', words: [55, 85],
  }),
  rap: m({
    id: 'rap', name: 'Rap battle', emoji: '🎵', noun: 'theme',
    sides: { pro: 'MC Blue', contra: 'MC Pink' }, rounds: ['Verse 1', 'Theme word', 'Final verse'],
    role: { pro: 'You are MC Blue in a friendly rap battle.', contra: 'You are MC Pink in a friendly rap battle.' },
    task: ['your FIRST VERSE: rhymes about the theme and a playful diss of your opponent', 'a verse built around the theme word the host gave, with a comeback to your opponent', 'your FINAL VERSE: your best bars and a mic-drop last line'],
    hostAsk: 'Write 4 fun theme words or short phrases (one to three words each) for the round-2 verses.',
    judge: 'the better verse in THIS round: rhyme, rhythm, wordplay, punchlines. Friendly battle: hateful lines lose.',
    topicSpec: 'fun rap battle themes (two to five words), e.g. "Morning coffee", "Life on Mars"',
    fallbacks: ['Morning coffee', 'Life on Mars', 'The last slice of pizza'],
    reasonHint: 'A line or word your MC must use', words: [40, 70], crowdDecides: true,
  }),
  forecast: m({
    id: 'forecast', name: 'Forecast', emoji: '🔮', noun: 'forecast',
    sides: { pro: 'UP', contra: 'DOWN' }, rounds: ['Prediction', 'Host question', 'Final call'],
    role: { pro: 'You forecast UP: the token price will be HIGHER when the 15-minute timer ends than when the show started.', contra: 'You forecast DOWN: the token price will NOT be higher when the 15-minute timer ends than when the show started.' },
    task: ['your PREDICTION: why the price goes your way over the next 15 minutes', "your ANSWER to the host's question, and why the other call is wrong", 'your FINAL CALL: your confidence and the one sign to watch'],
    hostAsk: 'Write 4 sharp questions about momentum, volatility and what could move the price in the next few minutes.',
    judge: 'nothing: the real price decides this format.',
    topicSpec: 'not generated: forecast prompts are made live from Pyth prices (SOL, JUP, JTO, PYTH)',
    fallbacks: [],
    reasonHint: 'Why you think the price goes your way', words: [45, 75], outcome: true,
  }),
};
export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const modeOf = (id: string | undefined | null): Mode => MODES[(id as ModeId) ?? 'debate'] ?? MODES.debate;

/** What /api/config sends to the app and the stage: names only, not prompts. */
export const publicModes = () =>
  MODE_IDS.map((id) => {
    const x = MODES[id];
    return { id, name: x.name, emoji: x.emoji, noun: x.noun, sides: x.sides, rounds: x.rounds, reasonHint: x.reasonHint, crowdDecides: Boolean(x.crowdDecides), outcome: Boolean(x.outcome) };
  });
