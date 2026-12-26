import { describe, expect, it } from 'vitest';
import { createGame, createRng, legalColors, randomCells } from './engine.ts';
import { LEVELS, mindOf, opponent, type BotLevel } from './levels.ts';
import { moveRng, SIZES } from './record.ts';

describe('the ten opponents', () => {
  it('make legal moves on every board', () => {
    for (const n of SIZES) {
      const s = createGame(randomCells(n, 7, createRng(3)), n, 7);
      for (const level of LEVELS.keys()) expect(legalColors(s)).toContain(opponent(level as BotLevel)(s, createRng(level)));
    }
  });

  it('take turns between their two ways of thinking in the measured share, also within one game', () => {
    const bat = LEVELS.indexOf('bat') as BotLevel;
    const minds: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const moves: number[] = [];
      for (let k = 0; k < 40; k++) {
        minds.push(mindOf(bat, 16, moveRng({ seed, moves })));
        moves.push(0, 0); // the other player moves too
      }
    }
    const share = (list: string[]): number => list.filter((m) => m === 'influence4').length / list.length;
    expect(share(minds)).toBeGreaterThan(0.46);
    expect(share(minds)).toBeLessThan(0.54);
    // What it did last time says nothing about this time.
    const repeats = minds.filter((m, i) => i > 0 && m === minds[i - 1]).length / minds.length;
    expect(repeats).toBeGreaterThan(0.45);
    expect(repeats).toBeLessThan(0.55);
  });
});
