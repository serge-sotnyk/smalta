// Where everything goes on the game screen. One pure function, so that the
// promise "all of it is visible, nothing overlaps, no scrolling" is tested
// for every screen size instead of being hoped for in CSS.
//
//  portrait          wide                        low (a phone on its side)
//  ┌─────────────┐   ┌────┬─┬──────────┬────┐   ┌────┬─┬────────┬─────┐
//  │1 info   menu│   │ 1  │s│          │♪ ≡ │   │ 1  │s│        │ pal │
//  │────score────│   │info│c│  board   │    │   │info│c│ board  │ ette│
//  │    board    │   │    │o│          │info│   │    │o│        │─────│
//  │♪      info 2│   │    │r├──────────┤ 2  │   │≡ ♪ │r│        │inf 2│
//  │   palette   │   │    │e│ palette  │    │   └────┴─┴────────┴─────┘
//  └─────────────┘   └────┴─┴──────────┴────┘
//
//  ≡ the menu, ♪ the switches of the music and of the effects.
//
// Player 1 always stands by the board's top left corner and player 2 by the
// bottom right one, and the score strip fills from the same two sides.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  kind: 'portrait' | 'wide' | 'low';
  width: number;
  height: number;
  /** Base font size, px. */
  unit: number;
  board: Rect;
  actors: [Rect, Rect];
  info: [Rect, Rect];
  score: Rect & { vertical: boolean };
  palette: Rect & { columns: number };
  menu: Rect;
  /** The switches of the music and of the effects. */
  sound: [Rect, Rect];
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));
const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

export function screenKind(w: number, h: number): Layout['kind'] {
  if (w < h * 1.1) return 'portrait';
  return h < 480 ? 'low' : 'wide';
}

export function computeLayout(width: number, height: number, colors: number, o: { tv?: boolean; insets?: Insets } = {}): Layout {
  const { tv = false, insets = NO_INSETS } = o;
  const kind = screenKind(width, height);
  // Televisions cut the edges of the picture off: keep 5% clear on every side.
  const mx = tv ? width * 0.05 : clamp(width * 0.016, 8, 24);
  const my = tv ? height * 0.05 : clamp(height * 0.022, 8, 24);
  const left = mx + insets.left;
  const right = width - mx - insets.right;
  const top = my + insets.top;
  const bottom = height - my - insets.bottom;
  const w = right - left;
  const h = bottom - top;

  if (kind === 'portrait') {
    const g = clamp(height * 0.011, 6, 14);
    const strip = clamp(height * 0.024, 14, 30);
    const paletteMin = Math.max(50, height * 0.075);
    const actorMin = Math.max(58, height * 0.1);
    const board = Math.floor(Math.min(w, h - strip - 4 * g - paletteMin - 2 * actorMin));
    const rest = h - board - strip - 4 * g;
    const palette = clamp(rest * 0.28, paletteMin, 110);
    const actor = Math.min((rest - palette) / 2, width * 0.34, 190);
    const spare = (rest - palette - 2 * actor) / 4;
    const x = Math.floor(left + (w - board) / 2); // whole, here and below: a canvas between pixels is blurred
    const menu = clamp(actor * 0.5, 44, 56);
    const y0 = top + spare;
    const yStrip = y0 + actor + g;
    const yBoard = Math.floor(yStrip + strip + g);
    const y1 = yBoard + board + g;
    const yPalette = y1 + actor + g + spare;
    // The switches stand across from the second figure, where the first one has the menu.
    const mute = Math.min(menu, actor);
    const xInfo = x + 2 * mute + 6 + g;
    const yMute = y1 + (actor - mute) / 2;
    return {
      kind, width, height,
      unit: clamp(Math.min(width * 0.043, height * 0.022), 13, 24),
      board: { x, y: yBoard, w: board, h: board },
      actors: [{ x, y: y0, w: actor, h: actor }, { x: x + board - actor, y: y1, w: actor, h: actor }],
      info: [
        { x: x + actor + g, y: y0, w: board - actor - menu - 2 * g, h: actor },
        { x: xInfo, y: y1, w: x + board - actor - g - xInfo, h: actor },
      ],
      score: { x, y: yStrip, w: board, h: strip, vertical: false },
      palette: { x, y: yPalette, w: board, h: palette, columns: colors },
      menu: { x: x + board - menu, y: y0, w: menu, h: menu },
      sound: [{ x, y: yMute, w: mute, h: mute }, { x: x + mute + 6, y: yMute, w: mute, h: mute }],
    };
  }

  if (kind === 'low') {
    const g = 8;
    const strip = 14;
    const column = Math.max(116, w * 0.16);
    const board = Math.floor(Math.min(h, w - 2 * column - strip - 3 * g));
    const side = (w - board - strip - 3 * g) / 2;
    const y = Math.floor(top + (h - board) / 2);
    const xStrip = left + side + g;
    const x = Math.floor(xStrip + strip + g);
    const xRight = x + board + g;
    const menu = 44;
    const mute = Math.min(menu, (side - menu - 2 * 4) / 2);
    const actor0 = Math.min(side, h * 0.44, 150);
    const actor1 = Math.min(side * 0.56, h * 0.3, 110);
    return {
      kind, width, height,
      unit: clamp(height * 0.038, 12, 16),
      board: { x, y, w: board, h: board },
      actors: [
        { x: left + side - actor0, y: top, w: actor0, h: actor0 },
        { x: xRight, y: bottom - actor1, w: actor1, h: actor1 },
      ],
      info: [
        { x: left, y: top + actor0 + g, w: side, h: h - actor0 - menu - 2 * g },
        { x: xRight + actor1 + 4, y: bottom - actor1, w: side - actor1 - 4, h: actor1 },
      ],
      score: { x: xStrip, y, w: strip, h: board, vertical: true },
      palette: { x: xRight, y: top, w: side, h: h - actor1 - g, columns: 2 },
      menu: { x: left, y: bottom - menu, w: menu, h: menu },
      sound: [
        { x: left + menu + 4, y: bottom - (menu + mute) / 2, w: mute, h: mute },
        { x: left + menu + mute + 8, y: bottom - (menu + mute) / 2, w: mute, h: mute },
      ],
    };
  }

  const g = clamp(height * 0.016, 8, 18);
  const strip = clamp(height * 0.028, 14, 32);
  const palette = clamp(height * 0.12, 60, 126);
  const column = Math.max(130, width * 0.15);
  const board = Math.floor(Math.min(h - palette - g, w - 2 * column - 2 * strip - 4 * g));
  const y = Math.floor(top + (h - board - palette - g) / 2);
  const x = Math.floor((left + right - board) / 2);
  const xStrip = x - g - strip;
  const side = xStrip - g - left;
  const xRight = x + board + g;
  const sideRight = right - xRight;
  const actor = Math.min(side, h * 0.42, 360);
  const menu = tv ? clamp(height * 0.075, 40, 80) : clamp(height * 0.062, 44, 60);
  const mute = Math.min(menu, (sideRight - menu - 2 * 6) / 2);
  const wide = Math.min(w, Math.max(board, colors * palette * 0.86));
  return {
    kind, width, height,
    unit: tv ? clamp(height * 0.0335, 16, 40) : clamp(height * 0.0215, 14, 24),
    board: { x, y, w: board, h: board },
    actors: [
      { x: left + side - actor, y, w: actor, h: actor },
      { x: xRight, y: y + board - actor, w: actor, h: actor },
    ],
    info: [
      { x: left, y: y + actor + g, w: side, h: board - actor - g },
      { x: xRight, y: Math.max(y, top + menu + g), w: sideRight, h: board - actor - g - Math.max(0, top + menu + g - y) },
    ],
    score: { x: xStrip, y, w: strip, h: board, vertical: true },
    palette: { x: (left + right - wide) / 2, y: y + board + g, w: wide, h: palette, columns: colors },
    menu: { x: right - menu, y: top, w: menu, h: menu },
    sound: [
      { x: right - menu - 2 * mute - 12, y: top, w: mute, h: mute },
      { x: right - menu - mute - 6, y: top, w: mute, h: mute },
    ],
  };
}
