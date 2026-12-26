// A game as data. The seed, the settings, who moved first and the list of
// moves describe it completely: the board and every position follow from them.

import { applyMove, createGame, createRng, randomCells, winner, type GameState, type Player } from './engine.ts';
import { LEVELS, type BotLevel } from './levels.ts';

/** There were six levels once: where each of them stands among the ten. */
export const FROM_SIX: readonly BotLevel[] = [0, 1, 3, 5, 7, 9];

export type Side = { kind: 'human' } | { kind: 'bot'; level: BotLevel };

export const SIZES = [8, 16, 32] as const;
export const COLOR_COUNTS = [6, 7, 8] as const;
export type BoardSize = (typeof SIZES)[number];
export type ColorCount = (typeof COLOR_COUNTS)[number];

export interface GameRecord {
  /** 1 was the same with six levels. */
  version: 2;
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

/** A record of the time of six levels: the same animal goes on playing. */
function fromSix(data: object): Partial<GameRecord> {
  const { sides } = data as { sides?: unknown };
  const now = (s: { kind?: unknown; level?: number } | null): unknown => (s?.kind === 'bot' ? { ...s, level: FROM_SIX[s.level!] } : s);
  return { ...data, version: 2, sides: (Array.isArray(sides) ? sides.map(now) : sides) as GameRecord['sides'] };
}

/** Reads a stored record; null if it is damaged or comes from another version. */
export function parseRecord(data: unknown): GameRecord | null {
  if (typeof data !== 'object' || data === null) return null;
  const r = (data as { version?: unknown }).version === 1 ? fromSix(data) : (data as Partial<GameRecord>);
  if (r.version !== 2) return null;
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
