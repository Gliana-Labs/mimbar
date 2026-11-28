export type Side = 'pro' | 'contra';
export const SIDE_NUM: Record<Side, 1 | 2> = { pro: 1, contra: 2 };

export interface Debater {
  wallet: string;
  /** What the stage shows: a short display name. */
  name: string;
  /** The player's reason (≤280 chars). Its sha256 is on-chain. */
  reason: string;
  /** True when the reason failed the content check: the agent then argues the side without it. */
  reasonHidden?: boolean;
  voiceKind: 'clone' | 'designed' | 'house';
  /** The player's character (colour, hat, house voice) when they made one; the stage draws it. */
  look?: { color: string; hat: string; voice: string; skin?: string; eyes?: string; effect?: string; useHouse?: boolean };
}

export interface Speech {
  id: string;
  round: 1 | 2 | 3;
  side: Side;
  text: string;
  audioUrl: string | null;
  durationMs: number;
  at: number;
}

/**
 * The show's progress.
 *   waiting   room open, no opponent yet
 *   betting   filled; bets open until the window passes and a host starts it
 *   opening   round 1 speeches, then the host scores round 1
 *   question  the host picks one of four questions
 *   answers   round 2 speeches answer it, then the host scores round 2
 *   closing   round 3 speeches, then the host scores round 3
 *   verdict   settling on-chain
 *   over      settled
 *   cancelled cancelled on-chain (refunds)
 */
export type Phase = 'waiting' | 'betting' | 'opening' | 'question' | 'answers' | 'closing' | 'verdict' | 'over' | 'cancelled';

export interface HostInfo {
  kind: 'ai' | 'byte';
  name: string;
  runId?: string;
  lastSeen?: number;
}

export interface Show {
  /** Stage background (look.ts THEMES); missing on old shows = 'candy'. */
  theme?: string;
  /** Show format (modes.ts); missing on old shows = 'debate'. */
  mode?: string;
  /**
   * Forecast shows: the asset and the line in micro-dollars, and once known the time and price of the outcome
   * (forecast.ts). Shows made before 2026-11-28 carry `cents` instead (SOL only).
   */
  forecast?: { asset?: string; micro?: number; cents?: number; startMicro?: number; resolveAt?: number; price?: number };
  /** Seconds the creator chose to keep bets open after an opponent joins (env.ts WAIT_CHOICES_S); default the minimum. */
  waitS?: number;
  /** The room's sponsor, taken when it went on air (promos.ts assignSponsor): shown on its banners. */
  sponsor?: { id: string; text: string; by: string; link?: string };
  /** Rap battles: the beat playing under the verses. */
  beat?: { id: string; url: string; title: string };
  room: string;
  roomId: string;
  creator: string;
  topicId: string | null;
  topic: string;
  pro: Debater | null;
  contra: Debater | null;
  /** Base units, as a string (u64). */
  stake: string;
  mint: string;
  chainStatus: number;
  readyAt: number | null;
  phase: Phase;
  speeches: Speech[];
  /** Speech generation in progress. */
  pending: { since: number; what: 'opening' | 'answers' | 'closing' } | null;
  /** When the newest speeches finish playing on the stage (ms epoch). The host scores after this. */
  listenUntil: number;
  questions: string[];
  question: string | null;
  /** Round winners: 0 = not scored yet, 1 = PRO, 2 = CONTRA. */
  scores: (0 | 1 | 2)[];
  reasons: string[];
  host: HostInfo | null;
  moves: number;
  pools: { pro: string; contra: string; bettors: number };
  crowd: { pro: number; contra: number };
  /** 0 none, 1 PRO, 2 CONTRA, 3 draw. */
  winner: 0 | 1 | 2 | 3;
  txs: { start?: string; settle?: string };
  recordHash?: string;
  house: boolean;
  error: string | null;
  createdAt: number;
  updatedAt: number;
  /** Optimistic-concurrency counter: a write only lands on the version it read. */
  version: number;
}

export interface Topic {
  id: string;
  text: string;
  official: boolean;
  /** UTC day, YYYY-MM-DD. */
  day: string;
  hash: string;
  createdAt: number;
}

export interface VoiceRow {
  wallet: string;
  /** The ElevenLabs voice id. Private: never sent to a browser or the chain (the chain has its sha256). */
  voiceId: string;
  kind: 'clone' | 'designed';
  name: string;
  description: string;
  createdAt: number;
}

export const ROUND_OF: Record<'opening' | 'answers' | 'closing', 1 | 2 | 3> = { opening: 1, answers: 2, closing: 3 };
