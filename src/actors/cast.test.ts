import { describe, expect, it } from 'vitest';
import { FIGURES, type FigureId } from './cast.ts';

describe('the figures', () => {
  it.each(Object.keys(FIGURES) as FigureId[])('%s hangs on joints that exist', (id) => {
    const { joints, parts, eyes, mouths } = FIGURES[id];
    const used = [
      ...parts.flatMap((p) => [p.joint, p.twin ?? p.joint]),
      ...eyes.map((e) => e.joint),
      ...mouths.map((m) => m.joint),
      ...Object.values(joints).flatMap((j) => (j.parent === null ? [] : [j.parent])),
    ];
    for (const name of used) expect(Object.keys(joints)).toContain(name);
  });
});
