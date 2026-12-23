// "Stitches": embroidery on grey linen. Free tiles are cross-stitch with the
// cloth showing between them; a territory is satin stitch, dense and even,
// its threads all lying one way (each player has their own direction), edged
// with a twisted cord: dark for player 1, white for player 2.

import type { GameState, MoveResult, Player } from '../core/engine.ts';
import { pathOf, type ActorPaint, type Tones } from '../actors/actor.ts';
import type { Affine } from '../actors/affine.ts';
import type { Part } from '../actors/cast.ts';
import type { Layout } from '../ui/layout.ts';
import { mix, parseHex } from './color.ts';
import { noise } from './geometry.ts';
import { contrast, drawGlyph } from './glyphs.ts';
import { PALETTES } from './palettes.ts';
import { DISPLAY_FONT, fitText, makeCanvas, type Scene, type Skin, type StoneState } from './skin.ts';
import { View, type CellKind, type ViewOptions } from './view.ts';

const PALETTE = PALETTES.stitch;
const LINEN = '#c0b6a2';
const INK = '#231a1c';
const RED = '#a8261e';
const WHITE = '#fbfbf9';
const GOLD = '#f0b51c';
const CORDS = [[INK, '#6d5a58'], [WHITE, '#a8a196']] as const;

/** Pictures of one cross-stitch, by colour and size. */
class Threads {
  private cache = new Map<string, HTMLCanvasElement>();
  private readonly patterns = new Map<string, CanvasPattern>();

  cross(color: string, size: number): HTMLCanvasElement {
    const px = Math.max(2, Math.round(size));
    const key = `${color}${px}`;
    let canvas = this.cache.get(key);
    if (canvas) return canvas;
    if (this.cache.size > 900) this.cache.clear();
    const made = makeCanvas(px, px);
    canvas = made.canvas;
    const { ctx } = made;
    if (px < 4) {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, px, px);
    } else {
      const a = px * 0.2;
      const b = px - a;
      const line = (w: number, style: string, x0: number, y0: number, x1: number, y1: number): void => {
        ctx.lineWidth = w;
        ctx.strokeStyle = style;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      };
      ctx.lineCap = 'round';
      line(px * 0.36, mix(color, INK, 0.45), a, a, b, b);
      line(px * 0.27, mix(color, INK, 0.16), a, a, b, b);
      line(px * 0.38, mix(color, INK, 0.5), a, b, b, a);
      line(px * 0.3, color, a, b, b, a);
      if (px > 7) line(px * 0.08, mix(color, WHITE, 0.45), a, b - px * 0.05, b - px * 0.05, a);
    }
    this.cache.set(key, canvas);
    return canvas;
  }

  /**
   * The light and shade of `count` × `count` stitches on a square of `size` pixels, sewn so tightly that no
   * cloth is seen between them. Laid over flat dots of any colour it turns them into threads.
   */
  relief(size: number, count: number): HTMLCanvasElement {
    const key = `relief${size}/${count}`;
    let canvas = this.cache.get(key);
    if (canvas) return canvas;
    const step = size / count;
    const px = Math.max(2, Math.ceil(step));
    const one = makeCanvas(px, px);
    if (px >= 4) {
      const c = one.ctx;
      const a = px * 0.2;
      const b = px - a;
      c.lineCap = 'round';
      c.globalAlpha = 0.3;
      c.fillStyle = INK;
      c.fillRect(0, 0, px, px);
      // Each thread covers what is under it, shade included.
      const line = (w: number, shade: string, alpha: number, x0: number, y0: number, x1: number, y1: number): void => {
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.globalCompositeOperation = 'destination-out';
        c.globalAlpha = 1;
        c.stroke();
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = alpha;
        c.strokeStyle = shade;
        c.stroke();
      };
      line(px * 0.36, INK, 0.45, a, a, b, b);
      line(px * 0.27, INK, 0.16, a, a, b, b);
      line(px * 0.38, INK, 0.5, a, b, b, a);
      line(px * 0.3, INK, 0, a, b, b, a);
      if (px > 7) line(px * 0.08, WHITE, 0.45, a, b - px * 0.05, b - px * 0.05, a);
    }
    const all = makeCanvas(size, size);
    canvas = all.canvas;
    for (let j = 0; j < count; j++) {
      for (let i = 0; i < count; i++) {
        const [x, y] = [Math.round(i * step), Math.round(j * step)];
        all.ctx.drawImage(one.canvas, x, y, Math.round((i + 1) * step) - x, Math.round((j + 1) * step) - y);
      }
    }
    this.cache.set(key, canvas);
    return canvas;
  }

  /** Dense slanted threads that repeat without a seam. */
  satin(ctx: CanvasRenderingContext2D, color: string, thread: number, rising: boolean): CanvasPattern {
    const key = `satin${color}${Math.round(thread)}${rising}`;
    let pattern = this.patterns.get(key);
    if (!pattern) this.patterns.set(key, (pattern = ctx.createPattern(this.tile(color, thread, rising), 'repeat')!));
    return pattern;
  }

  /**
   * A piece of the same satin that fits any place of the cloth, as a picture. Small cells are cut from it
   * while a wave runs: filling them with the pattern makes a TV stop for 150 ms.
   */
  patch(ctx: CanvasRenderingContext2D, color: string, thread: number, rising: boolean, x: number, y: number, w: number, h: number): void {
    const tile = this.tile(color, thread, rising);
    const size = tile.width;
    const room = Math.ceil(Math.max(w, h)) + 1;
    const key = `patch${color}${size}/${room}${rising}`;
    let cloth = this.cache.get(key);
    if (!cloth) {
      const made = makeCanvas(size + room, size + room);
      for (let ty = 0; ty < size + room; ty += size) {
        for (let tx = 0; tx < size + room; tx += size) made.ctx.drawImage(tile, tx, ty);
      }
      this.cache.set(key, (cloth = made.canvas));
    }
    const wrap = (v: number): number => ((v % size) + size) % size;
    ctx.drawImage(cloth, wrap(x), wrap(y), w, h, x, y, w, h);
  }

  private tile(color: string, thread: number, rising: boolean): HTMLCanvasElement {
    const p = Math.max(2, Math.round(thread));
    const lines = 24;
    const size = p * lines;
    const key = `satin${color}${p}${rising}`;
    const known = this.cache.get(key);
    if (known) return known;
    const { canvas, ctx: c } = makeCanvas(size, size);
    c.fillStyle = color;
    c.fillRect(0, 0, size, size);
    if (!rising) c.setTransform(-1, 0, 0, 1, size, 0);
    for (let i = 0; i < 2 * lines; i++) {
      const k = noise(i % lines, 17);
      const at = i * p;
      const line = (w: number, style: string, o: number): void => {
        c.lineWidth = w;
        c.strokeStyle = style;
        c.beginPath();
        c.moveTo(at + o + size, -size);
        c.lineTo(at + o - size, size);
        c.stroke();
      };
      line(p * 0.5, mix(color, k < 0.5 ? INK : WHITE, Math.abs(k - 0.5) * 0.2), 0);
      line(Math.max(0.6, p * 0.14), mix(color, INK, 0.2), p * 0.5);
      line(Math.max(0.5, p * 0.1), mix(color, WHITE, 0.26), p * 0.1);
    }
    this.cache.set(key, canvas);
    return canvas;
  }
}

const threads = new Threads();

let weave: CanvasPattern | null = null;
/** The cloth: over and under, with uneven threads. */
function linen(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  if (!weave) {
    const made = makeCanvas(96, 96);
    const c = made.ctx;
    c.fillStyle = LINEN;
    c.fillRect(0, 0, 96, 96);
    for (let j = 0; j < 48; j++) {
      for (let i = 0; i < 48; i++) {
        const over = (i + j) % 2 === 0;
        const k = 0.02 + 0.09 * noise(over ? j : i, over ? 3 : 4) + 0.04 * noise(i, j);
        c.fillStyle = mix(LINEN, over ? '#ffffff' : '#5b4c3a', k * (over ? 1.6 : 1.5));
        c.fillRect(i * 2, j * 2, 2, 2);
      }
    }
    weave = ctx.createPattern(made.canvas, 'repeat')!; // made once: every new one copies its picture
  }
  ctx.fillStyle = weave;
  ctx.fillRect(x, y, w, h);
}

function cord(ctx: CanvasRenderingContext2D, shape: Path2D, width: number, p: Player): void {
  const [main, twist] = CORDS[p];
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  ctx.lineWidth = width * 1.5;
  ctx.strokeStyle = 'rgba(35,26,28,0.55)';
  ctx.stroke(shape);
  ctx.lineWidth = width;
  ctx.strokeStyle = main;
  ctx.stroke(shape);
  ctx.setLineDash([width * 0.35, width * 0.75]);
  ctx.lineWidth = width * 0.8;
  ctx.strokeStyle = twist;
  ctx.stroke(shape);
  ctx.setLineDash([]);
}

// ---- Figures ----

/** Samples along the side of a stitch: its thread is the colour most of them have. */
const FINE = 2;

/**
 * Figures are drawn small and flat, then turned into stitches. As in real
 * embroidery there are only a few threads: the figure's own colours, a dark
 * one for the seams, white and ink for the eyes.
 */
class ThreadPaint implements ActorPaint {
  readonly fps = 12;
  private small: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
  private flat: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
  private dots: ImageData | null = null;
  private palette = new Set<string>([INK, WHITE]);
  private key = '';
  private hues: [number, number, number][] = [];
  /** Nearest thread for a colour cut to 5 bits a channel, 255 until it is needed. */
  private readonly nearest = new Uint8Array(32768);
  private sewn: Int16Array = new Int16Array(0);

  reset(): void {
    this.sewn = new Int16Array(0);
  }

  part(ctx: CanvasRenderingContext2D, part: Part, m: Affine, tones: Tones, scale: number): void {
    const color = tones[part.tone];
    const seam = mix(color, INK, 0.75);
    this.palette.add(color).add(seam);
    const path = pathOf(part);
    ctx.setTransform(...m);
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.lineWidth = (0.9 * FINE) / scale;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = seam;
    ctx.stroke(path);
  }

  private thread(r: number, g: number, b: number): number {
    const at = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let best = this.nearest[at]!;
    if (best !== 255) return best;
    let least = Infinity;
    this.hues.forEach(([hr, hg, hb], i) => {
      const d = 2 * (hr - r) ** 2 + 4 * (hg - g) ** 2 + 3 * (hb - b) ** 2;
      if (d < least) [least, best] = [d, i];
    });
    this.nearest[at] = best;
    return best;
  }

  figure(ctx: CanvasRenderingContext2D, size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): void {
    const count = Math.max(38, Math.min(64, Math.round(size / 4.4)));
    const side = count * FINE;
    if (!this.small || this.small.canvas.width !== side) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = side;
      this.small = { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
      this.flat = makeCanvas(count, count);
      this.dots = new ImageData(count, count);
    }
    const { ctx: c } = this.small;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, side, side);
    this.palette = new Set([INK, WHITE]);
    draw(c, side);
    const key = [...this.palette].join();
    if (key !== this.key || this.sewn.length !== count * count) {
      this.key = key;
      this.hues = [...this.palette].map((n) => [...parseHex(n)] as [number, number, number]);
      this.nearest.fill(255);
      this.sewn = new Int16Array(count * count).fill(-2);
    }
    if (!this.choose(c.getImageData(0, 0, side, side).data, count)) return;
    // One dot a stitch, enlarged without smoothing; the threads' light and shade are the same for every colour.
    const flat = this.flat!;
    flat.ctx.putImageData(this.dots!, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(flat.canvas, 0, 0, size, size);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(threads.relief(size, count), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Finds the thread of every stitch and puts its colour into `dots`; false if nothing has changed. */
  private choose(data: Uint8ClampedArray, count: number): boolean {
    const { sewn, hues } = this;
    const dots = this.dots!.data;
    const row = count * FINE * 4;
    const votes = new Uint8Array(hues.length);
    const seen = [0, 0, 0, 0];
    let changed = false;
    for (let at = 0, j = 0; j < count; j++) {
      for (let i = 0; i < count; i++, at++) {
        let thread = -1;
        let most = 0;
        let found = 0;
        for (let v = 0; v < FINE * FINE; v++) {
          const k = (j * FINE + (v >> 1)) * row + (i * FINE + (v & 1)) * 4;
          if (data[k + 3]! < 110) continue;
          const t = this.thread(data[k]!, data[k + 1]!, data[k + 2]!);
          seen[found++] = t;
          if (++votes[t]! > most) {
            most = votes[t]!;
            thread = t;
          }
        }
        for (let v = 0; v < found; v++) votes[seen[v]!] = 0;
        if (found < (FINE * FINE) / 2) thread = -1;
        if (sewn[at] === thread) continue;
        sewn[at] = thread;
        changed = true;
        const hue = hues[thread];
        dots[at * 4 + 3] = hue ? 255 : 0;
        if (hue) [dots[at * 4], dots[at * 4 + 1], dots[at * 4 + 2]] = hue;
      }
    }
    return changed;
  }
}

// ---- Board ----

class StitchView extends View {
  protected readonly bed = LINEN;
  protected readonly particleColors = [RED, WHITE, GOLD, PALETTE[2], PALETTE[4]];
  protected readonly bannerColors = { fill: RED, edge: WHITE };

  protected drawGround(ctx: CanvasRenderingContext2D, s: GameState): void {
    const size = this.cell * this.n;
    linen(ctx, this.ox, this.oy, size, size);
    for (let i = 0; i < s.cells.length; i++) if (s.owner[i] === 0) this.tile(ctx, i, this.color(s.cells[i]!), s.cells[i]!);
  }

  private tile(ctx: CanvasRenderingContext2D, i: number, color: string, index: number): void {
    const { cell } = this;
    const count = cell >= 34 ? 3 : cell >= 15 ? 2 : 1;
    const pad = Math.max(0.5, cell * 0.05);
    const step = (cell - 2 * pad) / count;
    const picture = threads.cross(color, step * 1.08);
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) ctx.drawImage(picture, Math.round(this.x(i) + pad + x * step), Math.round(this.y(i) + pad + y * step));
    }
    if (this.options.icons) this.mark(ctx, index, color, i, 0.6);
  }

  private mark(ctx: CanvasRenderingContext2D, index: number, color: string, i: number, alpha: number): void {
    const { cell } = this;
    const [x, y] = [this.x(i) + cell / 2, this.y(i) + cell / 2];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(x, y, cell * 0.33, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha + 0.3;
    ctx.fillStyle = contrast(color);
    drawGlyph(ctx, index, x, y, cell * 0.4);
    ctx.globalAlpha = 1;
  }

  protected wipeCell(ctx: CanvasRenderingContext2D, i: number): void {
    linen(ctx, this.x(i), this.y(i), this.cell, this.cell);
  }

  private get thread(): number {
    return Math.max(2, Math.min(5 * this.dpr, this.cell * 0.16));
  }

  protected drawLand(ctx: CanvasRenderingContext2D, s: GameState, p: Player, color: string): void {
    const shape = this.owned(s, p);
    ctx.fillStyle = threads.satin(ctx, color, this.thread, p === 0);
    ctx.fill(shape);
    ctx.save();
    ctx.clip(shape);
    // Long stitches meet along rings around the corner; the sheen changes there.
    const size = this.cell * this.n;
    const [cx, cy] = p === 0 ? [this.ox, this.oy] : [this.ox + size, this.oy + size];
    for (let r = this.cell * 3, k = 0; r < size * 1.45; r += this.cell * 3, k++) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.lineWidth = this.cell * 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.stroke();
    }
    ctx.lineWidth = this.cell * 0.7;
    ctx.strokeStyle = 'rgba(35,26,28,0.16)';
    ctx.stroke(shape);
    ctx.restore();
    if (this.options.icons) {
      s.owner.forEach((o, i) => {
        if (o === p + 1 && ((i % this.n) + Math.floor(i / this.n) * 2) % 5 === 0) this.mark(ctx, s.current[p], color, i, 0.4);
      });
    }
    cord(ctx, shape, Math.max(3, this.cell * 0.2), p);
  }

  protected drawPulse(ctx: CanvasRenderingContext2D, s: GameState, p: Player): void {
    const shape = this.owned(s, p);
    const w = Math.max(3, this.cell * 0.2);
    ctx.lineJoin = 'round';
    ctx.lineWidth = w * 3;
    ctx.strokeStyle = 'rgba(240,181,28,0.5)';
    ctx.stroke(shape);
    ctx.lineWidth = w * 1.15;
    ctx.strokeStyle = GOLD;
    ctx.stroke(shape);
  }

  protected drawCell(ctx: CanvasRenderingContext2D, i: number, phase: number, color: string, kind: CellKind): void {
    const { cell } = this;
    const [x, y] = [this.x(i), this.y(i)];
    const rising = this.state!.turn === 1; // the player who has just moved is the other one
    // The needle goes from side to side and lays the threads down.
    const w = Math.min(1, phase * 1.15) * cell;
    const from = rising ? x : x + cell - w;
    // Whole pixels: a picture put between them would be blurred.
    const [left, right] = [Math.floor(from), Math.ceil(from + w)];
    threads.patch(ctx, kind === 'enclosed' && phase < 0.75 ? GOLD : color, this.thread, rising, left, y, right - left, cell);
    if (phase < 1) {
      ctx.fillStyle = WHITE;
      ctx.fillRect(rising ? from + w - 1 : from - 1, y, Math.max(2, cell * 0.08), cell);
    }
  }

  protected drawHint(ctx: CanvasRenderingContext2D, s: GameState, _p: Player, r: MoveResult): void {
    const { cell } = this;
    const taken = new Set(r.captured);
    const cut = new Set(r.enclosed);
    ctx.fillStyle = 'rgba(192,182,162,0.66)';
    for (let i = 0; i < s.owner.length; i++) if (s.owner[i] === 0 && !taken.has(i) && !cut.has(i)) ctx.fillRect(this.x(i), this.y(i), cell, cell);
    this.spareLands(ctx, s);
    if (cut.size > 0) {
      const shape = this.path((i) => cut.has(i));
      ctx.save();
      ctx.clip(shape);
      ctx.strokeStyle = RED;
      ctx.lineWidth = Math.max(1.5, cell * 0.12);
      ctx.beginPath();
      const size = cell * this.n;
      for (let d = 0; d < size * 2; d += Math.max(6, cell * 0.5)) {
        ctx.moveTo(this.ox + d, this.oy);
        ctx.lineTo(this.ox + d - size, this.oy + size);
      }
      ctx.stroke();
      ctx.restore();
      this.basting(ctx, shape, RED);
    }
    if (taken.size > 0) this.basting(ctx, this.path((i) => taken.has(i)), INK);
  }

  /** A running stitch around what will be taken. */
  private basting(ctx: CanvasRenderingContext2D, shape: Path2D, color: string): void {
    const w = Math.max(2.5, this.cell * 0.15);
    ctx.lineJoin = 'round';
    ctx.lineWidth = w * 2.1;
    ctx.strokeStyle = WHITE;
    ctx.stroke(shape);
    ctx.setLineDash([w * 2.4, w * 1.1]);
    ctx.lineWidth = w;
    ctx.strokeStyle = color;
    ctx.stroke(shape);
    ctx.setLineDash([]);
  }

  /** Flying bits are ends of thread. */
  protected override drawParticle(ctx: CanvasRenderingContext2D, size: number, color: string): void {
    ctx.lineWidth = Math.max(1.5, size * 0.2);
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.quadraticCurveTo(0, -size, size, size * 0.3);
    ctx.stroke();
  }

  protected drawStrip(ctx: CanvasRenderingContext2D, w: number, h: number, vertical: boolean, a: number, b: number, colors: [string, string]): void {
    const [long, thick] = vertical ? [h, w] : [w, h];
    if (vertical) ctx.setTransform(0, 1, 1, 0, 0, 0);
    ctx.fillStyle = mix(LINEN, WHITE, 0.55);
    ctx.fillRect(0, thick * 0.08, long, thick * 0.84);
    ctx.fillStyle = RED;
    ctx.fillRect(0, 0, long, thick * 0.08);
    ctx.fillRect(0, thick * 0.92, long, thick * 0.08);
    const rows = 2;
    const step = (thick * 0.72) / rows;
    const count = 2 * Math.round(long / step / 2);
    const dx = long / count;
    for (let i = 0; i < count; i++) {
      const mid = (i + 0.5) / count;
      const color = mid < a ? colors[0] : mid > 1 - b ? colors[1] : null;
      if (!color) continue;
      for (let j = 0; j < rows; j++) ctx.drawImage(threads.cross(color, step), i * dx, thick * 0.14 + j * step);
    }
    // The half is a button.
    const m = long / 2;
    const r = thick * 0.5;
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(m, r, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(m, r, r * 0.84, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      ctx.beginPath();
      ctx.arc(m + x * r * 0.26, r + y * r * 0.26, r * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---- The cloth behind ----

/** A quarter of a star in a rhombus, mirrored both ways: 1 the main thread, 2 the second one. */
const MOTIF = [
  '1......22......',
  '.1....2..2....1',
  '..1..2.11.2..1.',
  '...12.1..1.21..',
  '...2.1.22.1.2..',
  '..2.1.2112.1.2.',
  '.2.1.21..12.1.2',
  '2.1.21.11.12.1.',
];

function wall(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, layout: Layout | null): void {
  linen(ctx, 0, 0, w, h);
  const step = Math.max(6, Math.min(w, h) * (scene === 'home' ? 0.0135 : 0.0125));
  const cols = Math.ceil(w / step);
  const rows = Math.ceil(h / step);
  const dpr = ctx.getTransform().a;
  // Bands of ornament at equal distance from the two corners, counted in stitches along the sides.
  const deep = Math.round((scene === 'home' ? 0.72 : 0.4) * Math.min(cols, rows)) + (scene === 'home' ? 8 : 0);
  const stitch = (x: number, y: number, color: string): void => ctx.drawImage(threads.cross(color, step * dpr), x * step, y * step, step, step);
  const faded = scene === 'game' ? 0.45 : 0;
  // The ornament stops short of the numbers and the threads.
  const below = layout?.kind === 'portrait' && { x: 0, y: layout.palette.y, w, h: h - layout.palette.y };
  const kept = layout ? [...layout.info, below || layout.palette] : [];
  const free = (x: number, y: number): boolean => !kept.some((r) => (x + 1.5) * step > r.x && (x - 0.5) * step < r.x + r.w && (y + 1.5) * step > r.y && (y - 0.5) * step < r.y + r.h);
  for (const side of [0, 1] as const) {
    const [main, second] = side === 0 ? [RED, INK] : [PALETTE[2], INK];
    for (let y = 0; y <= Math.min(rows, deep); y++) {
      for (let x = 0; x + y <= deep; x++) {
        if (x > cols) continue;
        const d = x + y;
        const e = Math.abs(x - y);
        let color: string | null = null;
        const left = deep - d;
        if (left === 0 || left === 4) color = second;
        else if (left === 2 && e % 4 < 2) color = main;
        else if (left > 6) {
          const m = MOTIF[Math.min(d % 14, 13 - (d % 14))]!;
          const c = m[Math.min(e % 28, 27 - (e % 28))];
          color = c === '1' ? main : c === '2' ? second : null;
        } else if (left === 6 && e % 2 === 0) color = main;
        if (!color) continue;
        if (faded) color = mix(color, LINEN, faded);
        const [cx, cy] = side === 0 ? [x, y] : [cols - 1 - x, rows - 1 - y];
        if (free(cx, cy)) stitch(cx, cy, color);
      }
    }
  }
  if (layout) {
    const { x, y, w: size } = layout.board;
    const room = Math.min(7, x - 1);
    ctx.fillStyle = 'rgba(35,26,28,0.22)';
    ctx.fillRect(x - room, y - room, size + 2 * room, size + 2 * room);
    linen(ctx, x - room + 1.5, y - room + 1.5, size + 2 * room - 3, size + 2 * room - 3);
  }
}

function title(ctx: CanvasRenderingContext2D, w: number, h: number, text: string): void {
  const size = fitText(ctx, text, w * 0.92, h * 0.8);
  const step = Math.max(2.6, size / 19);
  const cols = Math.floor(w / step);
  const rows = Math.floor(h / step);
  const { ctx: c } = makeCanvas(cols, rows);
  c.scale(1 / step, 1 / step);
  c.font = `${size}px ${DISPLAY_FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2 + size * 0.03);
  const { data } = c.getImageData(0, 0, cols, rows);
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < cols && y < rows && data[(y * cols + x) * 4 + 3]! > 120;
  const dpr = ctx.getTransform().a;
  // The word is sewn on a cut-out patch, so the ornament behind never eats the letters.
  ctx.font = c.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const [grow, color, shift] of [[0.3, 'rgba(35,26,28,0.3)', 0.03], [0.3, mix(LINEN, INK, 0.3), 0], [0.27, WHITE, 0]] as const) {
    ctx.lineWidth = size * grow;
    ctx.strokeStyle = color;
    ctx.strokeText(text, w / 2 + size * shift, h / 2 + size * (0.03 + shift));
  }
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const color = on(x, y) ? RED : on(x - 1, y - 1) ? INK : null;
      if (color) ctx.drawImage(threads.cross(color, step * dpr), x * step, y * step, step * 1.06, step * 1.06);
    }
  }
}

/** A card with thread wound around it. */
function stone(ctx: CanvasRenderingContext2D, w: number, h: number, color: number, s: StoneState): void {
  const hex = PALETTE[color]!;
  const m = Math.min(w, h);
  const [x, y] = [m * 0.06, m * 0.05];
  const [cw, ch] = [w - 2 * x, h - 2 * y];
  const card = (): void => {
    // Notched sides hold the thread.
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cw, y);
    ctx.lineTo(x + cw, y + ch * 0.16);
    ctx.lineTo(x + cw - m * 0.09, y + ch * 0.24);
    ctx.lineTo(x + cw - m * 0.09, y + ch * 0.76);
    ctx.lineTo(x + cw, y + ch * 0.84);
    ctx.lineTo(x + cw, y + ch);
    ctx.lineTo(x, y + ch);
    ctx.lineTo(x, y + ch * 0.84);
    ctx.lineTo(x + m * 0.09, y + ch * 0.76);
    ctx.lineTo(x + m * 0.09, y + ch * 0.24);
    ctx.lineTo(x, y + ch * 0.16);
    ctx.closePath();
  };
  if (s.taken !== null) {
    card();
    ctx.lineWidth = Math.max(2, m * 0.045);
    ctx.strokeStyle = mix(hex, INK, 0.15);
    ctx.setLineDash([m * 0.09, m * 0.06]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = CORDS[s.taken][0];
    ctx.beginPath();
    const r = m * 0.34;
    if (s.taken === 0) {
      ctx.moveTo(x * 2, y * 2);
      ctx.lineTo(x * 2 + r, y * 2);
      ctx.lineTo(x * 2, y * 2 + r);
    } else {
      ctx.moveTo(w - x * 2, h - y * 2);
      ctx.lineTo(w - x * 2 - r, h - y * 2);
      ctx.lineTo(w - x * 2, h - y * 2 - r);
    }
    ctx.fill();
    return;
  }
  ctx.save();
  ctx.translate(m * 0.03, m * 0.04);
  card();
  ctx.fillStyle = 'rgba(35,26,28,0.35)';
  ctx.fill();
  ctx.restore();
  card();
  ctx.fillStyle = '#f4efe2';
  ctx.fill();
  const top = y + ch * 0.17;
  const bottom = y + ch * 0.83;
  const left = x + m * 0.05;
  const count = Math.max(6, Math.round((bottom - top) / Math.max(3, m * 0.075)));
  const t = (bottom - top) / count;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const ty = top + (i + 0.5) * t;
    const slope = t * 0.35;
    const line = (width: number, style: string, o: number): void => {
      ctx.lineWidth = width;
      ctx.strokeStyle = style;
      ctx.beginPath();
      ctx.moveTo(left, ty + slope + o);
      ctx.lineTo(w - left, ty - slope + o);
      ctx.stroke();
    };
    line(t, mix(hex, INK, 0.35), 0);
    line(t * 0.72, hex, -t * 0.06);
    line(t * 0.16, mix(hex, WHITE, 0.4), -t * 0.24);
  }
  if (s.icon) {
    ctx.fillStyle = hex;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, m * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = contrast(hex);
    drawGlyph(ctx, color, w / 2, h / 2, m * 0.3);
  }
}

export const stitch: Skin = {
  id: 'stitch',
  palette: PALETTE,
  voice: 'string',
  ink: INK,
  cream: WHITE,
  gold: GOLD,
  ground: LINEN,
  actorPaint: () => new ThreadPaint(),
  view: (host: HTMLElement, options: ViewOptions) => new StitchView(stitch, host, options),
  wall,
  title,
  stone,
};
