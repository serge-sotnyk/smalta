// A game as data. The seed, the settings, who moved first and the list of
// moves describe it completely: the board and every position follow from them.

import { applyMove, createGame, createRng, randomCells, winner, type GameState, type Player } from './engine.ts';
import { BOTS } from './bots.ts';

export type BotLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type BotName = keyof typeof BOTS;
/** Level → bot, from the weakest to the strongest. */
export const LEVELS = Object.keys(BOTS) as BotName[];

export type Side = { kind: 'human' } | { kind: 'bot'; level: BotLevel };

export const SIZES = [8, 16, 32] as const;
export const COLOR_COUNTS = [6, 7, 8] as const;
export type BoardSize = (typeof SIZES)[number];
export type ColorCount = (typeof COLOR_COUNTS)[number];

export interface GameRecord {
  version: 1;
  seed: number;
  n: BoardSize;
  colors: ColorCount;
  first: Player;
  sides: [Side, Side];
  moves: number[];
}

/** The board a seed gives; the same in every mode and for every opponent. */
export function openingState(r: Pick<GameRecord, 'seed' | 'n' | 'colors' | 'first'>): GameState {
  return createGame(randomCells(r.n, r.colors, createRng(r.seed)), r.n, r.colors, r.first);
}

/** The position after the first `count` moves (all of them by default). Throws if the record is broken. */
export function replay(r: GameRecord, count = r.moves.length): GameState {
  let s = openingState(r);
  for (const color of r.moves.slice(0, count)) {
    if (winner(s) !== null) throw new Error('Moves after the end of the game');
    s = applyMove(s, color).state;
  }
  return s;
}

/** Whether `later` is the same game as `earlier`, at the same point or further on. */
export function continues(later: GameRecord, earlier: GameRecord): boolean {
  const plan = (r: GameRecord): string => JSON.stringify([r.seed, r.n, r.colors, r.first, r.sides]);
  return plan(later) === plan(earlier) && earlier.moves.every((m, i) => later.moves[i] === m);
}

/** The generator for a bot's choice at this point of the game: the same record gives the same choices. */
export function moveRng(r: Pick<GameRecord, 'seed' | 'moves'>): () => number {
  return createRng(Math.imul(r.seed ^ 0x5bd1e995, 0x01000193) + Math.imul(r.moves.length + 1, 0x9e3779b1));
}

const isSide = (s: unknown): s is Side => {
  const side = s as { kind?: unknown; level?: unknown } | null;
  if (side?.kind === 'human') return true;
  return side?.kind === 'bot' && Number.isInteger(side.level) && (side.level as number) >= 0 && (side.level as number) < LEVELS.length;
};

/** Reads a stored record; null if it is damaged or comes from another version. */
export function parseRecord(data: unknown): GameRecord | null {
  const r = data as Partial<GameRecord> | null;
  if (typeof r !== 'object' || r === null || r.version !== 1) return null;
  if (!SIZES.includes(r.n as BoardSize) || !COLOR_COUNTS.includes(r.colors as ColorCount)) return null;
  if (!Number.isInteger(r.seed) || (r.first !== 0 && r.first !== 1)) return null;
  if (!Array.isArray(r.sides) || r.sides.length !== 2 || !r.sides.every(isSide)) return null;
  if (!Array.isArray(r.moves) || !r.moves.every((m) => Number.isInteger(m))) return null;
  try {
    replay(r as GameRecord);
  } catch {
    return null;
  }
  return r as GameRecord;
}
