import { describe, expect, it } from 'vitest';
import { around, times, type Affine } from './affine.ts';

const at = (m: Affine, x: number, y: number): number[] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]].map((v) => Math.round(v * 1e6) / 1e6 + 0);

describe('affine', () => {
  it('turns and scales around the pivot, then moves', () => {
    const m = around(10, 20, Math.PI / 2, 3, -4, 2, 1);
    expect(at(m, 10, 20)).toEqual([13, 16]);
    expect(at(m, 11, 20)).toEqual([13, 18]); // one to the right: doubled, then turned downwards
    expect(at(m, 10, 21)).toEqual([12, 16]);
  });

  it('applies the second one first', () => {
    const turn = around(0, 0, Math.PI / 2, 0, 0, 1, 1);
    const move = around(0, 0, 0, 5, 0, 1, 1);
    expect(at(times(turn, move), 1, 0)).toEqual([0, 6]);
    expect(at(times(move, turn), 1, 0)).toEqual([5, 1]);
  });
});
