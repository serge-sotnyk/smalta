import { describe, expect, it } from 'vitest';
import { applyMove, createGame, createRng, legalColors, randomCells, winner } from './engine.ts';
import { BOTS } from './bots.ts';

const board = (...rows: string[]) => Uint8Array.from(rows.join(''), Number);

describe('engine', () => {
  // Colour 2 runs from the top edge to the bottom one and cuts off the bottom left corner.
  const s = createGame(board('0213', '0231', '2213', '1214'), 4, 5);

  it('starts with the whole group at each corner', () => {
    expect(s.score).toEqual([2, 1]);
    expect(legalColors(s)).toEqual([1, 2, 3]);
  });

  it('captures the connected cells of the colour, wave by wave, and what they cut off', () => {
    const r = applyMove(s, 2);
    const steps = r.captured.map((cell, k) => [cell, r.wave[k]]).sort((a, b) => a[0]! - b[0]!);
    expect(steps).toEqual([[1, 1], [5, 1], [8, 1], [9, 2], [13, 3]]);
    expect(r.enclosed).toEqual([12]);
    expect(r.state.score).toEqual([8, 1]);
    expect(r.state.turn).toBe(1);
    expect(s.score).toEqual([2, 1]); // the old state is untouched
  });

  it('needs more than half of the board to win', () => {
    expect(winner(applyMove(s, 2).state)).toBeNull(); // 8 of 16
    expect(winner({ ...s, score: [9, 1] })).toBe(0);
    expect(winner({ ...s, score: [8, 8] })).toBe('draw');
  });

  it('refuses both current colours', () => {
    expect(() => applyMove(s, 0)).toThrow();
    expect(() => applyMove(s, 4)).toThrow();
  });

  it('keeps score and ownership consistent, and every game ends', () => {
    const rng = createRng(7);
    for (const n of [8, 16]) {
      for (let g = 0; g < 20; g++) {
        let state = createGame(randomCells(n, 7, rng), n, 7, g % 2 === 0 ? 0 : 1);
        let moves = 0;
        for (; winner(state) === null && moves < 1000; moves++) {
          const bot = state.turn === 0 ? BOTS.random : BOTS.influence;
          state = applyMove(state, bot(state, rng)).state;
          for (const p of [0, 1] as const) expect(state.owner.filter((o) => o === p + 1).length).toBe(state.score[p]);
        }
        expect(moves).toBeLessThan(1000);
      }
    }
  });
});
