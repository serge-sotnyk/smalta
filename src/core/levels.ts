// The ten opponents, from the weakest to the strongest. A bot of `bots.ts` is
// a way of thinking; an opponent is one of them, or two of them taking turns
// at random: "three moves in five like the crab, the rest like the owl". That
// is what makes the steps between the levels even, and as the bots differ
// from one board size to another, so do the shares. Measured, not guessed:
// `npm run tournament`, docs/decisions.md.

import { BOTS, type Bot } from './bots.ts';

export type BotName = keyof typeof BOTS;
export const LEVELS = ['crow', 'hamster', 'hare', 'owl', 'beaver', 'crab', 'raccoon', 'fox', 'bat', 'dragon'] as const;
export type LevelName = (typeof LEVELS)[number];
export type BotLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** One way of thinking, or a share of moves for the first one and the rest for the second. */
type Mind = readonly [BotName] | readonly [BotName, number, BotName];

const SMALL: Record<LevelName, Mind> = {
  crow: ['greedy', 0.75, 'random'],
  hamster: ['greedy'],
  hare: ['lookahead', 0.35, 'greedy'],
  owl: ['lookahead', 0.8, 'greedy'],
  beaver: ['sprinter', 0.5, 'lookahead'],
  crab: ['sprinter'],
  raccoon: ['influence3', 0.5, 'sprinter'],
  fox: ['influence3'],
  bat: ['influence5', 0.5, 'influence3'],
  dragon: ['influence5'],
};
const MIDDLE: Record<LevelName, Mind> = {
  crow: ['greedy', 0.75, 'random'],
  hamster: ['greedy'],
  hare: ['lookahead', 0.45, 'greedy'],
  owl: ['lookahead', 0.8, 'greedy'],
  beaver: ['cutter', 0.5, 'lookahead'],
  crab: ['cutter', 0.8, 'influence'],
  raccoon: ['influence', 0.65, 'cutter'],
  fox: ['influence'],
  bat: ['influence4', 0.5, 'influence'],
  dragon: ['influence4'],
};
const LARGE: Record<LevelName, Mind> = {
  crow: ['greedy', 0.8, 'random'],
  hamster: ['greedy'],
  hare: ['lookahead', 0.45, 'greedy'],
  owl: ['lookahead', 0.9, 'greedy'],
  beaver: ['cutter', 0.5, 'lookahead'],
  crab: ['cutter', 0.9, 'lookahead'],
  raccoon: ['influence', 0.6, 'cutter'],
  fox: ['influence'],
  bat: ['influence4', 0.5, 'influence'],
  dragon: ['influence4'],
};

/** Whose way of thinking an opponent follows in this move. */
export function mindOf(level: BotLevel, n: number, rng: () => number): BotName {
  const minds = n < 12 ? SMALL : n < 24 ? MIDDLE : LARGE;
  const [first, share, second] = minds[LEVELS[level]];
  return second === undefined || rng() < share! ? first : second;
}

/** An opponent as a bot that plays on any board. */
export const opponent = (level: BotLevel): Bot => (s, rng) => BOTS[mindOf(level, s.n, rng)](s, rng);
