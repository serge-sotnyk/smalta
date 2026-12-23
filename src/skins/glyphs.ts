// The optional marks on tiles, one per colour: simple shapes that stay
// different at 8 px.

import { parseHex, toLab } from './color.ts';

/** Dark or light, whichever shows better on `hex`. */
export const contrast = (hex: string, dark = '#14100e', light = '#fffdf6'): string => (toLab(parseHex(hex))[0] > 56 ? dark : light);

/** Draws mark number `color` centred at (x, y), about `s` pixels wide. */
export function drawGlyph(ctx: CanvasRenderingContext2D, color: number, x: number, y: number, s: number): void {
  const r = s / 2;
  ctx.beginPath();
  switch (color) {
    case 0: // dot
      ctx.arc(x, y, r * 0.78, 0, Math.PI * 2);
      break;
    case 1: // triangle
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y + r * 0.8);
      ctx.lineTo(x - r, y + r * 0.8);
      break;
    case 2: // plus
      ctx.rect(x - r, y - r * 0.32, s, r * 0.64);
      ctx.rect(x - r * 0.32, y - r, r * 0.64, r * 0.68);
      ctx.rect(x - r * 0.32, y + r * 0.32, r * 0.64, r * 0.68);
      break;
    case 3: // ring
      ctx.arc(x, y, r * 0.92, 0, Math.PI * 2);
      ctx.moveTo(x + r * 0.46, y);
      ctx.arc(x, y, r * 0.46, 0, Math.PI * 2, true);
      break;
    case 4: // two bars
      ctx.rect(x - r, y - r * 0.75, s, r * 0.5);
      ctx.rect(x - r, y + r * 0.25, s, r * 0.5);
      break;
    case 5: // diamond
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      break;
    case 6: // slash
      ctx.moveTo(x + r * 0.35, y - r);
      ctx.lineTo(x + r, y - r);
      ctx.lineTo(x - r * 0.35, y + r);
      ctx.lineTo(x - r, y + r);
      break;
    default: // hourglass
      ctx.moveTo(x - r, y - r * 0.9);
      ctx.lineTo(x + r, y - r * 0.9);
      ctx.lineTo(x - r, y + r * 0.9);
      ctx.lineTo(x + r, y + r * 0.9);
  }
  ctx.closePath();
  ctx.fill();
}
