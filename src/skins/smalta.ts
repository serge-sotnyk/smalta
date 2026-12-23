// "Smalta": a wall of coloured glass at night. The whole screen is one
// mosaic whose rows spread in rings from two opposite corners, like the two
// players' territories. Free tiles are cut pieces with mortar between them;
// a territory is glass melted together: one pour, no seams, held by a metal
// wire (gold for player 1, silver for player 2).

import type { GameState, MoveResult, Player } from '../core/engine.ts';
import { pathOf, type ActorPaint, type Tones } from '../actors/actor.ts';
import type { Affine } from '../actors/affine.ts';
import type { Part } from '../actors/cast.ts';
import type { Layout } from '../ui/layout.ts';
import { mix } from './color.ts';
import { noise } from './geometry.ts';
import { contrast, drawGlyph } from './glyphs.ts';
import { PALETTES } from './palettes.ts';
import { bounds, Pictures } from './pictures.ts';
import { DISPLAY_FONT, fitText, makeCanvas, type Scene, type Skin, type StoneState } from './skin.ts';
import { View, type CellKind, type ViewOptions } from './view.ts';

const PALETTE = PALETTES.smalta;
const MORTAR = '#0b1113';
const WALL = '#16292c';
const INK = '#14100e';
const CREAM = '#f3f0e5';
const GOLD = '#e8b23a';
const WIRES = ['#ffd978', '#d8ecf5'] as const;

/** A tone of `hex` that differs a little from tile to tile. */
const vary = (hex: string, k: number, by = 0.12): string => (k < 0.5 ? mix(hex, MORTAR, (0.5 - k) * 2 * by) : mix(hex, '#ffffff', (k - 0.5) * 2 * by));

/** Pieces of glass in rings around (cx, cy), between radii r0 and r1. */
function rings(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r0: number, r1: number, size: number,
  o: { from?: number; to?: number; gap?: number; color: (ring: number, k: number, r: number, a: number) => string | null },
): void {
  const { from = 0, to = Math.PI * 2, gap = 0.12 } = o;
  for (let ring = 0, r = r0; r < r1; ring++, r += size) {
    const mid = r + size / 2;
    const count = Math.max(1, Math.round(((to - from) * mid) / (size * 1.15)));
    const step = (to - from) / count;
    const shift = noise(ring, 91) * step;
    for (let i = -1; i <= count; i++) {
      const a = from + i * step + shift;
      const color = o.color(ring, noise(ring, i), mid, a + step / 2);
      if (!color) continue;
      const g = gap / 2;
      const j = (k: number): number => (noise(ring * 31 + i, k) - 0.5) * 0.12;
      const p = (ra: number, an: number): [number, number] => [cx + Math.cos(an) * ra, cy + Math.sin(an) * ra];
      const [x1, y1] = p(r + size * (g + j(1)), a + step * (g + j(2)));
      const [x2, y2] = p(r + size * (g + j(3)), a + step * (1 - g + j(4)));
      const [x3, y3] = p(r + size * (1 - g + j(5)), a + step * (1 - g + j(6)));
      const [x4, y4] = p(r + size * (1 - g + j(7)), a + step * (g + j(8)));
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x3, y3);
      ctx.lineTo(x4, y4);
      ctx.fill();
    }
  }
}

/** One cut piece of glass with bevelled edges filling w × h at (x, y). */
function piece(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, seed: number, rough = 0.06): void {
  const s = Math.min(w, h);
  const j = (k: number): number => (noise(seed, k) - 0.5) * 2 * rough * s;
  const c: [number, number][] = [
    [x + Math.abs(j(1)), y + Math.abs(j(2))],
    [x + w - Math.abs(j(3)), y + Math.abs(j(4))],
    [x + w - Math.abs(j(5)), y + h - Math.abs(j(6))],
    [x + Math.abs(j(7)), y + h - Math.abs(j(8))],
  ];
  const poly = (...p: [number, number][]): void => {
    ctx.beginPath();
    p.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    ctx.fill();
  };
  ctx.fillStyle = color;
  poly(...c);
  if (s < 11) return;
  const b = Math.max(1.5, s * 0.13);
  const inner = c.map(([a, d], i): [number, number] => [a + (i === 0 || i === 3 ? b : -b), d + (i < 2 ? b : -b)]);
  ctx.fillStyle = mix(color, '#ffffff', 0.42);
  poly(c[0]!, c[1]!, inner[1]!, inner[0]!);
  ctx.fillStyle = mix(color, '#ffffff', 0.2);
  poly(c[0]!, inner[0]!, inner[3]!, c[3]!);
  ctx.fillStyle = mix(color, MORTAR, 0.24);
  poly(c[1]!, c[2]!, inner[2]!, inner[1]!);
  ctx.fillStyle = mix(color, MORTAR, 0.42);
  poly(c[2]!, c[3]!, inner[3]!, inner[2]!);
}

// ---- Figures ----

/** Figures laid from glass. */
class GlassPaint implements ActorPaint {
  readonly fps = 30;
  private readonly pictures = new Pictures<ReturnType<GlassPaint['render']>>();

  reset(): void {
    this.pictures.reset();
  }

  begin(gradual: boolean): void {
    this.pictures.begin(gradual);
  }

  part(ctx: CanvasRenderingContext2D, part: Part, m: Affine, tones: Tones, scale: number): void {
    const color = tones[part.tone];
    const s = this.pictures.get(part, color, scale, () => this.render(part, color, tones.ink, scale));
    ctx.setTransform(...m);
    ctx.drawImage(s.canvas, s.x, s.y, s.w, s.h);
  }

  private render(part: Part, color: string, ink: string, scale: number): { canvas: HTMLCanvasElement; x: number; y: number; w: number; h: number } {
    const [x0, y0, x1, y1] = bounds(part.d);
    const pad = 4;
    const [x, y, w, h] = [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
    const k = scale * 1.25; // a little finer than needed: shapes are turned when drawn
    const { canvas, ctx } = makeCanvas(w * k, h * k);
    ctx.scale(k, k);
    ctx.translate(-x, -y);
    const path = pathOf(part);
    ctx.save();
    ctx.clip(path);
    ctx.fillStyle = mix(color, INK, part.tone === 'cream' ? 0.4 : 0.55);
    ctx.fillRect(x, y, w, h);
    const [fx, fy] = part.flow ?? [100, 100];
    const size = Math.max(10, 6 / scale);
    const reach = Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([a, b]) => Math.hypot(a! - fx, b! - fy)));
    if (part.tone === 'ink') ctx.fillStyle = ink;
    else rings(ctx, fx, fy, 0, reach, size, { gap: 0.16, color: (_, v) => vary(color, v, 0.2) });
    if (part.tone === 'ink') ctx.fillRect(x, y, w, h);
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, 1.6 / scale);
    ctx.strokeStyle = ink;
    ctx.stroke(path);
    return { canvas, x, y, w, h };
  }
}

// ---- Board ----

class SmaltaView extends View {
  protected readonly bed = MORTAR;
  protected readonly particleColors = [GOLD, '#fff3c4', '#ffd978', ...PALETTE.slice(3, 5), PALETTE[6]];
  protected readonly bannerColors = { fill: '#ffe08a', edge: MORTAR };
  private readonly rows = new Map<string, HTMLCanvasElement>();

  protected drawGround(ctx: CanvasRenderingContext2D, s: GameState): void {
    const size = this.cell * this.n;
    ctx.fillStyle = MORTAR;
    ctx.fillRect(this.ox, this.oy, size, size);
    for (let i = 0; i < s.cells.length; i++) if (s.owner[i] === 0) this.tile(ctx, i, this.color(s.cells[i]!), s.cells[i]!);
  }

  private tile(ctx: CanvasRenderingContext2D, i: number, color: string, index: number): void {
    const { cell } = this;
    const gap = Math.max(1, Math.round(cell * 0.09)) / 2;
    const [x, y] = [this.x(i), this.y(i)];
    piece(ctx, x + gap, y + gap, cell - 2 * gap, cell - 2 * gap, vary(color, noise(i, 5), 0.07), i, cell > 14 ? 0.07 : 0);
    if (this.options.icons) {
      ctx.fillStyle = contrast(color);
      ctx.globalAlpha = 0.72;
      drawGlyph(ctx, index, x + cell / 2, y + cell / 2, cell * 0.46);
      ctx.globalAlpha = 1;
    }
  }

  protected wipeCell(ctx: CanvasRenderingContext2D, i: number): void {
    ctx.fillStyle = MORTAR;
    ctx.fillRect(this.x(i), this.y(i), this.cell, this.cell);
  }

  protected drawLand(ctx: CanvasRenderingContext2D, s: GameState, p: Player, color: string): void {
    const { cell } = this;
    const shape = this.owned(s, p);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.fillStyle = color;
    ctx.fill(shape);
    ctx.clip(shape);
    // Ripples left by the pour, in rings around the player's corner.
    const size = cell * this.n;
    const [cx, cy] = p === 0 ? [this.ox, this.oy] : [this.ox + size, this.oy + size];
    for (let r = cell * 2.2, k = 0; r < size * 1.45; r += cell * (1.7 + noise(k, 3)), k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, p === 0 ? 0 : Math.PI, p === 0 ? Math.PI / 2 : Math.PI * 1.5);
      ctx.lineWidth = cell * (0.25 + noise(k, 4) * 0.5);
      ctx.strokeStyle = k % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
      ctx.stroke();
    }
    // The rim of the pour: light from the top left, shade at the bottom right.
    for (const [d, w, style] of [
      [0.1, 0.62, 'rgba(255,255,255,0.2)'], [0.07, 0.4, 'rgba(255,255,255,0.26)'], [-0.12, 0.5, 'rgba(0,0,0,0.24)'],
    ] as const) {
      ctx.save();
      ctx.translate(cell * d, cell * d);
      ctx.lineWidth = cell * w;
      ctx.strokeStyle = style;
      ctx.stroke(shape);
      ctx.restore();
    }
    if (this.options.icons) {
      ctx.fillStyle = contrast(color);
      ctx.globalAlpha = 0.5;
      s.owner.forEach((o, i) => {
        if (o === p + 1 && ((i % this.n) + Math.floor(i / this.n) * 2) % 5 === 0) {
          drawGlyph(ctx, s.current[p], this.x(i) + cell / 2, this.y(i) + cell / 2, cell * 0.5);
        }
      });
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, cell * 0.3);
    ctx.strokeStyle = MORTAR;
    ctx.stroke(shape);
    ctx.lineWidth = Math.max(2, cell * 0.13);
    ctx.strokeStyle = WIRES[p];
    ctx.stroke(shape);
  }

  protected drawPulse(ctx: CanvasRenderingContext2D, s: GameState, p: Player): void {
    const shape = this.owned(s, p);
    ctx.lineJoin = 'round';
    for (const [w, alpha] of [[0.75, 0.22], [0.45, 0.35], [0.22, 1]] as const) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(2, this.cell * w);
      ctx.strokeStyle = w < 0.3 ? '#fffbe9' : WIRES[p];
      ctx.stroke(shape);
    }
    ctx.globalAlpha = 1;
  }

  protected drawCell(ctx: CanvasRenderingContext2D, i: number, phase: number, color: string, kind: CellKind): void {
    const { cell } = this;
    const [x, y] = [this.x(i), this.y(i)];
    const hot = kind === 'enclosed' ? GOLD : '#ffffff';
    ctx.fillStyle = phase < 1 ? mix(hot, color, phase * phase) : color;
    // The piece softens and swells until it runs into its neighbours.
    const grow = Math.min(1, 0.55 + phase * 0.75) * cell;
    const o = (cell - grow) / 2;
    ctx.fillRect(x + o - 0.5, y + o - 0.5, grow + 1, grow + 1);
  }

  protected drawHint(ctx: CanvasRenderingContext2D, s: GameState, _p: Player, r: MoveResult): void {
    const { cell } = this;
    const taken = new Set(r.captured);
    const cut = new Set(r.enclosed);
    ctx.fillStyle = 'rgba(6,12,14,0.5)';
    for (let i = 0; i < s.owner.length; i++) if (s.owner[i] === 0 && !taken.has(i) && !cut.has(i)) ctx.fillRect(this.x(i), this.y(i), cell, cell);
    this.spareLands(ctx, s);
    if (cut.size > 0) {
      const shape = this.path((i) => cut.has(i));
      ctx.save();
      ctx.clip(shape);
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = Math.max(1.5, cell * 0.12);
      const size = cell * this.n;
      ctx.beginPath();
      for (let d = 0; d < size * 2; d += Math.max(6, cell * 0.5)) {
        ctx.moveTo(this.ox + d, this.oy);
        ctx.lineTo(this.ox + d - size, this.oy + size);
      }
      ctx.stroke();
      ctx.restore();
      this.edge(ctx, shape, GOLD);
    }
    if (taken.size > 0) {
      const shape = this.path((i) => taken.has(i));
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.fill(shape);
      this.edge(ctx, shape, '#ffffff');
    }
  }

  private edge(ctx: CanvasRenderingContext2D, shape: Path2D, color: string): void {
    ctx.lineWidth = Math.max(4, this.cell * 0.3);
    ctx.strokeStyle = MORTAR;
    ctx.stroke(shape);
    ctx.lineWidth = Math.max(2, this.cell * 0.16);
    ctx.strokeStyle = color;
    ctx.stroke(shape);
  }

  protected override drawParticle(ctx: CanvasRenderingContext2D, size: number, color: string): void {
    const r = size / 2;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-r, -r * 0.6);
    ctx.lineTo(r * 0.7, -r);
    ctx.lineTo(r, r * 0.5);
    ctx.lineTo(-r * 0.5, r);
    ctx.fill();
  }

  protected drawStrip(ctx: CanvasRenderingContext2D, w: number, h: number, vertical: boolean, a: number, b: number, colors: [string, string]): void {
    const [long, thick] = vertical ? [h, w] : [w, h];
    if (vertical) ctx.setTransform(0, 1, 1, 0, 0, 0); // draw it lying down
    ctx.fillStyle = MORTAR;
    ctx.fillRect(0, 0, long, thick);
    const count = Math.max(20, 2 * Math.round(long / (thick * 0.8) / 2));
    const step = long / count;
    const gap = Math.max(1, Math.round(thick * 0.08));
    // A whole row of chips is a picture: the shares only uncover more or less of it while they move.
    const chips = (color: string, by: number): void => {
      const key = `${color}/${long}/${thick}`;
      let row = this.rows.get(key);
      if (!row) {
        const made = makeCanvas(long, thick);
        row = made.canvas;
        for (let i = 0; i < count; i++) piece(made.ctx, i * step + gap / 2, gap, step - gap, thick - 2 * gap, vary(color, noise(i, 8), by), i + 700, 0.05);
        if (this.rows.size > 12) this.rows.clear(); // the screen has been turned
        this.rows.set(key, row);
      }
      ctx.imageSmoothingEnabled = false; // pixel for pixel
      ctx.drawImage(row, 0, 0);
    };
    const part = (from: number, to: number, color: string): void => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(from, 0, to - from, thick);
      ctx.clip();
      chips(color, 0.1);
      ctx.restore();
    };
    chips('#22383b', 0.12);
    part(0, a * long, colors[0]);
    part(long * (1 - b), long, colors[1]);
    // Edges of the two shares, in the players' metals.
    ctx.fillStyle = WIRES[0];
    ctx.fillRect(a * long - thick * 0.06, 0, thick * 0.12, thick);
    ctx.fillStyle = WIRES[1];
    ctx.fillRect(long * (1 - b) - thick * 0.06, 0, thick * 0.12, thick);
    // Half of the board: a gold stud.
    const m = long / 2;
    const r = thick * 0.5;
    ctx.beginPath();
    ctx.moveTo(m, 0);
    ctx.lineTo(m + r * 0.62, r);
    ctx.lineTo(m, thick);
    ctx.lineTo(m - r * 0.62, r);
    ctx.closePath();
    ctx.lineWidth = thick * 0.22;
    ctx.strokeStyle = MORTAR;
    ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.fill();
    ctx.fillStyle = '#fff0b8';
    ctx.beginPath();
    ctx.moveTo(m, 0);
    ctx.lineTo(m, r);
    ctx.lineTo(m - r * 0.62, r);
    ctx.fill();
  }
}

// ---- The wall ----

/** The colours of the rings around the two corners on the title screen. */
const WARM = [3, 3, 7, 7, 0, 0, 1, 0, 7, 3, 7, 0, 5, 0, 7];
const COOL = [6, 6, 2, 2, 4, 4, 1, 4, 6, 2, 6, 4, 5, 2, 4];

function wall(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, layout: Layout | null): void {
  ctx.fillStyle = MORTAR;
  ctx.fillRect(0, 0, w, h);
  const size = Math.max(11, Math.min(w, h) * (scene === 'home' ? 0.032 : 0.036));
  const reach = Math.hypot(w, h);
  // The two fields meet on the line that is equally far from both corners.
  for (const side of [0, 1] as const) {
    ctx.save();
    ctx.beginPath();
    const mx = w / 2;
    const my = h / 2;
    const [dx, dy] = [-h, w].map((v) => (v / reach) * reach * 2) as [number, number];
    ctx.moveTo(mx + dx, my + dy);
    ctx.lineTo(mx - dx, my - dy);
    const s = side === 0 ? -1 : 1;
    ctx.lineTo(mx - dx + s * w * 3, my - dy + s * h * 3);
    ctx.lineTo(mx + dx + s * w * 3, my + dy + s * h * 3);
    ctx.clip();
    const bands = side === 0 ? WARM : COOL;
    const base = side === 0 ? '#2a2a24' : WALL;
    rings(ctx, side === 0 ? 0 : w, side === 0 ? 0 : h, 0, reach * 0.62 + size, size, {
      from: side === 0 ? 0 : Math.PI,
      to: side === 0 ? Math.PI / 2 : Math.PI * 1.5,
      color: (ring, k, r) => {
        const far = r / (reach * 0.5);
        if (scene === 'game') {
          const tint = PALETTE[bands[ring % bands.length]!]!;
          return vary(mix(mix(base, tint, 0.07), MORTAR, 0.3 + 0.25 * Math.min(1, far)), k, 0.09);
        }
        const color = PALETTE[bands[ring % bands.length]!]!;
        // Bright near the corner, going out towards the middle; a few pieces keep their light.
        const fade = Math.min(1, Math.max(0, (far - 0.3) * 2.3)) * (k > 0.965 ? 0.55 : 1);
        return vary(mix(color, mix(base, MORTAR, 0.25), fade * 0.97), noise(ring + 7, k * 1e6), 0.16);
      },
    });
    ctx.restore();
  }
  if (layout) frame(ctx, layout);
}

/** Two rows of small pieces around the board, so that it sits in the wall. */
function frame(ctx: CanvasRenderingContext2D, l: Layout): void {
  const { x, y, w } = l.board;
  const room = Math.min(8, x - 1);
  ctx.fillStyle = MORTAR;
  ctx.fillRect(x - room, y - room, w + 2 * room, w + 2 * room);
}

function title(ctx: CanvasRenderingContext2D, w: number, h: number, text: string): void {
  const size = fitText(ctx, text, w * 0.97, h);
  const { canvas, ctx: c } = makeCanvas(ctx.canvas.width, ctx.canvas.height);
  const k = ctx.canvas.width / w;
  c.scale(k, k);
  const font = `${size}px ${DISPLAY_FONT}`;
  const y = h / 2 + size * 0.03;
  // Letters cut out of a field of glass whose rings come from the title's own corners.
  c.fillStyle = '#6b5420';
  c.fillRect(0, 0, w, h);
  const s = Math.max(4, size * 0.115);
  rings(c, 0, -h * 0.6, 0, w * 1.1, s, {
    from: 0, to: Math.PI / 2, gap: 0.2,
    color: (_, v, r) => vary(mix('#ffd44d', '#f7f1dd', Math.min(1, r / w) * 0.85), v, 0.24),
  });
  c.globalCompositeOperation = 'destination-in';
  c.font = font;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, w / 2, y);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.2;
  ctx.strokeStyle = MORTAR;
  ctx.strokeText(text, w / 2, y);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}

function stone(ctx: CanvasRenderingContext2D, w: number, h: number, color: number, s: StoneState): void {
  const hex = PALETTE[color]!;
  const m = Math.min(w, h);
  if (s.taken !== null) {
    // The stone is out of its socket: this colour is in use.
    ctx.fillStyle = 'rgba(5,9,10,0.75)';
    ctx.fillRect(m * 0.1, m * 0.1, w - m * 0.2, h - m * 0.2);
    ctx.strokeStyle = hex;
    ctx.lineWidth = Math.max(2, m * 0.05);
    ctx.strokeRect(m * 0.14, m * 0.14, w - m * 0.28, h - m * 0.28);
    owner(ctx, w, h, s.taken, hex, m * 0.14);
    return;
  }
  const pad = s.raised ? m * 0.02 : m * 0.07;
  piece(ctx, pad, pad, w - 2 * pad, h - 2 * pad, hex, color + 40, 0.05);
  if (s.icon) {
    ctx.fillStyle = contrast(hex);
    ctx.globalAlpha = 0.8;
    drawGlyph(ctx, color, w / 2, h / 2, m * 0.34);
    ctx.globalAlpha = 1;
  }
}

/** A corner filled in: top left for player 1, bottom right for player 2, as on the board. */
export function owner(ctx: CanvasRenderingContext2D, w: number, h: number, p: 0 | 1, color: string, inset: number): void {
  const m = Math.min(w, h) * 0.46;
  ctx.fillStyle = color;
  ctx.beginPath();
  if (p === 0) {
    ctx.moveTo(inset, inset);
    ctx.lineTo(inset + m, inset);
    ctx.lineTo(inset, inset + m);
  } else {
    ctx.moveTo(w - inset, h - inset);
    ctx.lineTo(w - inset - m, h - inset);
    ctx.lineTo(w - inset, h - inset - m);
  }
  ctx.fill();
}

export const smalta: Skin = {
  id: 'smalta',
  palette: PALETTE,
  voice: 'glass',
  ink: INK,
  cream: CREAM,
  gold: GOLD,
  ground: MORTAR,
  actorPaint: () => new GlassPaint(),
  view: (host: HTMLElement, options: ViewOptions) => new SmaltaView(smalta, host, options),
  wall,
  title,
  stone,
};
