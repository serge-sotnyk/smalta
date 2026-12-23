// Pictures of the installed app: icons and the TV banner, drawn by the main
// skin itself. Runs in a browser; tools/icons/make.ts saves the results.

import { drawFigure, tonesOf } from '../../src/actors/actor.ts';
import { REST } from '../../src/actors/pose.ts';
import type { FigureId } from '../../src/actors/cast.ts';
import { createGame } from '../../src/core/engine.ts';
import { SKINS } from '../../src/skins/index.ts';
import { makeCanvas } from '../../src/skins/skin.ts';
import { BLEED } from '../../src/skins/view.ts';

const skin = SKINS.smalta;
const GROUND = '#0b1113';

/** Two territories meeting over a few tiles: the whole game in 36 cells. Digits are colours. */
const BOARD = [
  '333310',
  '333046',
  '333621',
  '304222',
  '161222',
  '042222',
];
/** The same for the smallest sizes, where 36 cells would be crumbs. */
const SMALL = [
  '3304',
  '3312',
  '0122',
  '4222',
];

/** The board without its frame, `size` pixels. */
function board(size: number, rows: readonly string[]): HTMLCanvasElement {
  const n = rows.length;
  const state = createGame(Uint8Array.from(rows.join(''), Number), n, 7, 0);
  const host = document.createElement('div');
  document.body.append(host);
  const view = skin.view(host, { icons: false, still: true, tempo: 1 });
  const none = { x: 0, y: 0, w: 8, h: 8 };
  const whole = Math.ceil(size / n) * n; // the view uses whole pixels for a cell
  view.resize({ board: { x: 0, y: 0, w: whole, h: whole }, actors: [none, none], score: { ...none, vertical: true } }, 1);
  view.show(state, [{ kind: 'human' }, { kind: 'human' }], null);
  const { canvas, ctx } = makeCanvas(size, size);
  const k = size / whole;
  for (const layer of ['ground', 'land']) {
    ctx.drawImage(host.querySelector<HTMLCanvasElement>(`.layer.${layer}`)!, -BLEED * k, -BLEED * k, (whole + 2 * BLEED) * k, (whole + 2 * BLEED) * k);
  }
  view.destroy();
  host.remove();
  return canvas;
}

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + s, y, x + s, y + s, r);
  ctx.arcTo(x + s, y + s, x, y + s, r);
  ctx.arcTo(x, y + s, x, y, r);
  ctx.arcTo(x, y, x + s, y, r);
  ctx.closePath();
}

export type IconShape = 'rounded' | 'square' | 'maskable' | 'foreground';

/** `rounded` has transparent corners; `maskable` and `foreground` keep the board inside the part no mask cuts. */
export function icon(size: number, shape: IconShape): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(size, size);
  const share = { rounded: 0.93, square: 0.93, maskable: 0.7, foreground: 0.56 }[shape];
  if (shape === 'rounded') {
    rounded(ctx, 0, 0, size, size * 0.13);
    ctx.clip();
  }
  if (shape === 'maskable' || shape === 'foreground') {
    // The wall of the title screen around the board, darker than in the game.
    skin.wall(ctx, size, size, 'home', null);
    ctx.fillStyle = 'rgba(11,17,19,0.35)';
    ctx.fillRect(0, 0, size, size);
  } else {
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, size, size);
  }
  const s = Math.round(size * share);
  const at = (size - s) / 2;
  if (shape === 'maskable' || shape === 'foreground') {
    ctx.fillStyle = GROUND;
    const edge = size * 0.018;
    rounded(ctx, at - edge, at - edge, s + 2 * edge, size * 0.03);
    ctx.fill();
  }
  ctx.save();
  rounded(ctx, at, at, s, s * 0.09);
  ctx.clip();
  ctx.drawImage(board(s, size < 100 ? SMALL : BOARD), at, at);
  ctx.restore();
  return canvas;
}

function figure(id: FigureId, size: number, color: number, flip: boolean): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(size, size);
  const tones = tonesOf(skin.palette[color]!, skin.ink, skin.cream, skin.gold);
  drawFigure(ctx, size, id, { ...REST, smile: 0.9 }, 0, tones, skin.actorPaint(), flip);
  return canvas;
}

/** The picture on a TV's home screen: the name between the two rivals. */
export function banner(w: number, h: number, title: string): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(w, h);
  skin.wall(ctx, w, h, 'home', null);
  const t = makeCanvas(w * 0.92, h * 0.42);
  skin.title(t.ctx, w * 0.92, h * 0.42, title);
  ctx.drawImage(t.canvas, w * 0.04, h * 0.05);
  const s = Math.round(h * 0.56);
  ctx.drawImage(figure('cat', s, 3, false), w * 0.1, h * 0.43);
  ctx.drawImage(figure('dragon', s, 6, true), w * 0.9 - s, h * 0.43);
  return canvas;
}
