import { describe, expect, it } from 'vitest';
import { computeLayout, type Rect } from './layout.ts';

const SCREENS: [number, number, boolean?][] = [
  [360, 740], [740, 360], [768, 1024], [1366, 768], [1920, 1080], // the sizes the game promises
  [1920, 1080, true], [960, 540, true], [1280, 720, true], // televisions; WebView often reports 960×540
  [320, 568], [568, 320], [390, 844], [844, 390], [667, 375], [1024, 768], [820, 1180], [2560, 1080], [600, 600],
];

const overlap = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

describe('game screen layout', () => {
  for (const [w, h, tv] of SCREENS) {
    for (const colors of [6, 8]) {
      it(`${w}×${h}${tv ? ' TV' : ''}, ${colors} colours: everything is visible and nothing overlaps`, () => {
        const l = computeLayout(w, h, colors, { tv });
        expect([l.board.x, l.board.y].every(Number.isInteger), 'the board on whole pixels').toBe(true);
        const rects = Object.entries({
          board: l.board, actor0: l.actors[0], actor1: l.actors[1], info0: l.info[0], info1: l.info[1], score: l.score, palette: l.palette, menu: l.menu, music: l.sound[0], effects: l.sound[1],
        });
        const [mx, my] = tv ? [w * 0.05, h * 0.05] : [0, 0];
        for (const [name, r] of rects) {
          expect(r.w, `${name} width`).toBeGreaterThan(11);
          expect(r.h, `${name} height`).toBeGreaterThan(11);
          expect(r.x, `${name} left`).toBeGreaterThanOrEqual(mx - 0.5);
          expect(r.y, `${name} top`).toBeGreaterThanOrEqual(my - 0.5);
          expect(r.x + r.w, `${name} right`).toBeLessThanOrEqual(w - mx + 0.5);
          expect(r.y + r.h, `${name} bottom`).toBeLessThanOrEqual(h - my + 0.5);
        }
        for (const [i, [a, ra]] of rects.entries()) {
          for (const [b, rb] of rects.slice(i + 1)) expect(overlap(ra, rb), `${a} over ${b}`).toBe(false);
        }
      });
    }
  }

  it('gives the board most of the screen and fingers enough room', () => {
    expect(computeLayout(360, 740, 7).board.w).toBeGreaterThanOrEqual(340);
    expect(computeLayout(740, 360, 7).board.w).toBeGreaterThanOrEqual(330);
    expect(computeLayout(1920, 1080, 7).board.w).toBeGreaterThanOrEqual(860);
    for (const [w, h] of [[360, 740], [740, 360]] as const) {
      const { palette, sound } = computeLayout(w, h, 8);
      expect(sound[0].w).toBeGreaterThanOrEqual(42);
      const rows = Math.ceil(8 / palette.columns);
      expect(palette.w / palette.columns).toBeGreaterThanOrEqual(42);
      expect(palette.h / rows).toBeGreaterThanOrEqual(42);
    }
  });
});
