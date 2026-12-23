import { describe, expect, it } from 'vitest';
import { closestPair, difference, parseHex, seenWith, toLab, type Vision } from './color.ts';
import { PALETTES } from './palettes.ts';

describe('colour arithmetic', () => {
  it('matches published CIEDE2000 values', () => {
    // Sharma, Wu, Dalal: test pairs 1, 7 and 25.
    expect(difference([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(difference([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 4);
    expect(difference([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(1.2644, 4);
  });

  it('leaves greys grey for a colour-blind eye', () => {
    for (const vision of ['protanopia', 'deuteranopia', 'tritanopia'] as const) {
      const [, a, b] = toLab(seenWith(vision, parseHex('#808080')));
      expect(Math.hypot(a, b)).toBeLessThan(1);
    }
  });
});

/** The least distance allowed between any two colours of a palette; 2 is about where people stop seeing a difference. */
const LEAST: Record<Vision, number> = { normal: 25, protanopia: 16, deuteranopia: 15, tritanopia: 15 };

describe('tile colours', () => {
  for (const [skin, palette] of Object.entries(PALETTES)) {
    for (const vision of Object.keys(LEAST) as Vision[]) {
      it(`${skin}: every two colours differ clearly, ${vision}`, () => {
        for (const count of [6, 7, 8]) {
          const { distance, pair } = closestPair(palette.slice(0, count), vision);
          expect(distance, `colours ${pair.join(' and ')} of ${count}`).toBeGreaterThan(LEAST[vision]);
        }
      });
    }
  }
});
