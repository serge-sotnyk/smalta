import { describe, expect, it } from 'vitest';
import { createRng } from '../core/engine.ts';
import { outline, type Point } from './geometry.ts';

const shape = (...rows: string[]) => ({ n: rows.length, inside: (i: number) => rows.join('')[i] === '#' });
const area = (loop: readonly Point[]): number =>
  loop.reduce((sum, [x, y], i) => {
    const [x2, y2] = loop[(i + 1) % loop.length]!;
    return sum + (x * y2 - x2 * y) / 2;
  }, 0);

describe('outline', () => {
  it('traces a single cell clockwise with four corners', () => {
    const s = shape('...', '.#.', '...');
    const loops = outline(s.n, s.inside);
    expect(loops).toHaveLength(1);
    expect(loops[0]).toHaveLength(4);
    expect(area(loops[0]!)).toBe(1);
  });

  it('has no corners on straight sides and no seams inside', () => {
    const s = shape('##.', '##.', '...');
    expect(outline(s.n, s.inside).map((l) => l.length)).toEqual([4]);
  });

  it('traces holes the other way round', () => {
    const s = shape('###', '#.#', '###');
    expect(outline(s.n, s.inside).map(area).sort((a, b) => a - b)).toEqual([-1, 9]);
  });

  it('keeps cells that touch at a corner apart', () => {
    const s = shape('#..', '.#.', '..#');
    expect(outline(s.n, s.inside).map(area)).toEqual([1, 1, 1]);
    const mirrored = shape('..#', '.#.', '#..');
    expect(outline(mirrored.n, mirrored.inside).map(area)).toEqual([1, 1, 1]);
  });

  it('covers exactly the cells of any shape', () => {
    const rng = createRng(3);
    for (let k = 0; k < 200; k++) {
      const n = 8;
      const cells = Array.from({ length: n * n }, () => rng() < 0.55);
      const loops = outline(n, (i) => cells[i]!);
      expect(loops.reduce((sum, l) => sum + area(l), 0)).toBe(cells.filter(Boolean).length);
      for (const l of loops) for (const [i, [x, y]] of l.entries()) {
        const [x2, y2] = l[(i + 1) % l.length]!;
        const [x3, y3] = l[(i + 2) % l.length]!;
        expect(Math.abs((x2 - x) * (x3 - x2) + (y2 - y) * (y3 - y2))).toBe(0); // every corner turns
      }
    }
  });
});
