// "Paper": an architect's model on a cutting mat, seen a little from the
// side (pseudo-3D). Free tiles are low card blocks; a territory is a plateau
// that rises over them, one sheet on top, white edge for player 1 and dark
// for player 2. Captured blocks shoot up in a wave.
//
// Every block is an upright box in an oblique projection: its top is the
// cell moved up and to the left by its height, and the faces that show are
// the ones towards the viewer (south) and to the right (east). Blocks are
// drawn from the far corner to the near one, so nearer ones cover farther.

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
import { BLEED, CELL_TIME, View, type CellKind, type MoveEvent, type Schedule, type ViewOptions } from './view.ts';

const PALETTE = PALETTES.paper;
const MAT = '#1f6458';
const PLATE = '#e9ece6';
const INK = '#1f2b2e';
const WHITE = '#ffffff';
const ORANGE = '#f08700';
const EDGES = [WHITE, INK] as const;

/** Heights in cells: a free block, a territory, and the lean of the projection. */
const LOW = 0.2;
const HIGH = 0.62;
const LEAN = 0.42;

/** Cells from (x0, y0) to (x1, y1), both included. */
interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Faces {
  top: string;
  south: string;
  east: string;
  lit: string;
}
const faces = new Map<string, Faces>();
function facesOf(color: string): Faces {
  let f = faces.get(color);
  if (!f) {
    if (faces.size > 4000) faces.clear();
    faces.set(color, (f = { top: color, south: mix(color, INK, 0.34), east: mix(color, INK, 0.52), lit: mix(color, WHITE, 0.45) }));
  }
  return f;
}

/** The highest a block gets on its way, in cells. */
const PEAK = 1.35;
/** Shades of one colour among the free blocks, on either side of it. */
const SHADES = 5;

/** One shape cut from a sheet: its shadow, the cut edge and the face. */
interface Sheet {
  shadow: HTMLCanvasElement;
  edge: HTMLCanvasElement;
  face: HTMLCanvasElement;
}

/** Every shape is a sheet with a shadow and a cut edge. */
class PaperPaint implements ActorPaint {
  readonly fps = 30;
  private readonly pictures = new Pictures<Sheet>();

  reset(): void {
    this.pictures.reset();
  }

  begin(gradual: boolean): void {
    this.pictures.begin(gradual);
  }

  part(ctx: CanvasRenderingContext2D, part: Part, m: Affine, tones: Tones, scale: number): void {
    const color = tones[part.tone];
    const [x, y, w, h] = this.box(part);
    const s = this.pictures.get(part, color, scale, () => this.cut(part, color, scale));
    const d = Math.max(2.4 * scale, 1.2);
    // The shadow falls to the lower right on the screen, whichever way the sheet is turned.
    const lay = (sheet: HTMLCanvasElement, dx: number, dy: number): void => {
      ctx.setTransform(m[0], m[1], m[2], m[3], m[4] + dx, m[5] + dy);
      ctx.drawImage(sheet, x, y, w, h);
    };
    lay(s.shadow, d * 1.5, d * 1.7);
    lay(s.edge, d * 0.5, d * 0.6);
    lay(s.face, 0, 0);
  }

  private box(part: Part): [number, number, number, number] {
    const [x0, y0, x1, y1] = bounds(part.d);
    const pad = 4;
    return [x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad];
  }

  private cut(part: Part, color: string, scale: number): Sheet {
    const [x, y, w, h] = this.box(part);
    const path = pathOf(part);
    const k = scale * 1.5; // finer than needed: shapes are turned when drawn
    const sheet = (fill: string, line?: string): HTMLCanvasElement => {
      const { canvas, ctx } = makeCanvas(w * k, h * k);
      ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      ctx.translate(-x, -y);
      ctx.fillStyle = fill;
      ctx.fill(path);
      if (line) {
        ctx.lineWidth = Math.max(1, 0.7 / scale);
        ctx.strokeStyle = line;
        ctx.stroke(path);
      }
      return canvas;
    };
    return { shadow: sheet('rgba(16,28,30,0.34)'), edge: sheet(mix(color, INK, 0.4)), face: sheet(color, mix(color, WHITE, 0.4)) };
  }
}

class PaperView extends View {
  protected readonly bed = PLATE;
  protected readonly particleColors = [WHITE, ORANGE, PALETTE[3], PALETTE[0], PALETTE[6]];
  protected readonly bannerColors = { fill: '#ffffff', edge: INK };

  /** The plateau needs room above and to the left of the grid. */
  protected override placeGrid(w: number, h: number): void {
    const inner = Math.min(w, h) - 2 * BLEED * this.dpr;
    this.cell = Math.max(1, Math.floor(inner / (this.n + HIGH)));
    const size = this.cell * this.n;
    const rise = Math.round(this.cell * HIGH);
    this.oy = Math.floor((h - size - rise) / 2) + rise;
    this.ox = Math.floor((w - size - rise * LEAN) / 2) + Math.round(rise * LEAN);
  }

  /** The top that is seen at the point: the nearest block first. */
  protected override pick(px: number, py: number): number {
    const s = this.state!;
    const cx = Math.floor((px - this.ox) / this.cell);
    const cy = Math.floor((py - this.oy) / this.cell);
    for (const [dx, dy] of [[1, 1], [0, 1], [1, 0], [0, 0]] as const) {
      const [x, y] = [cx + dx, cy + dy];
      if (x < 0 || y < 0 || x >= this.n || y >= this.n) continue;
      const i = y * this.n + x;
      const rise = (s.owner[i] ? HIGH : LOW) * this.cell;
      const left = this.x(i) - rise * LEAN;
      const top = this.y(i) - rise;
      if (px >= left && px < left + this.cell && py >= top && py < top + this.cell) return i;
    }
    return super.pick(px, py);
  }

  protected drawGround(ctx: CanvasRenderingContext2D): void {
    const size = this.cell * this.n;
    const b = 3 * this.dpr;
    ctx.fillStyle = 'rgba(10,30,28,0.4)';
    ctx.fillRect(this.ox - b + b * 0.8, this.oy - b + b * 0.9, size + 2 * b, size + 2 * b);
    ctx.fillStyle = mix(PLATE, INK, 0.3);
    ctx.fillRect(this.ox - b, this.oy - b, size + 2 * b, size + 2 * b);
    ctx.fillStyle = mix(PLATE, INK, 0.16);
    ctx.fillRect(this.ox, this.oy, size, size);
  }

  protected wipeCell(): void {
    // Blocks live on the upper layer; the plate under them never changes.
  }

  /** All blocks at once: they overlap, so they are drawn together, back to front. */
  protected override redrawLand(s: GameState): void {
    this.clear(this.land);
    this.blocks(this.land, s, null);
    for (const p of [0, 1] as const) this.rim(this.land, s, p);
    this.tint(s);
  }

  protected drawLand(): void {
    // see redrawLand
  }

  /** `moving`: height (in cells) and colour of blocks on their way up. `area`: the only cells to draw, to the last row and column. */
  private blocks(ctx: CanvasRenderingContext2D, s: GameState, moving: Map<number, { h: number; color: string }> | null, grown?: (i: number) => number, area?: Area): void {
    const { n, cell } = this;
    const { x0, y0, x1, y1 } = area ?? { x0: 0, y0: 0, x1: n - 1, y1: n - 1 };
    const gap = Math.max(1, Math.round(cell * 0.07));
    const land = [facesOf(this.color(s.current[0])), facesOf(this.color(s.current[1]))];
    const lift = Math.round(cell * HIGH);
    const lean = Math.round(lift * LEAN);
    for (let y = y0; y <= y1; y++) {
      const by = this.oy + y * cell;
      for (let x = x0; x <= x1; x++) {
        const i = y * n + x;
        const o = s.owner[i]!;
        const m = moving?.get(i);
        const bx = this.ox + x * cell;
        if (o && !m) {
          // A plateau goes in one piece as far as it reaches in the row.
          const f = land[o - 1]!;
          let end = x;
          while (end < x1 && s.owner[y * n + end + 1] === o && !moving?.has(y * n + end + 1)) end++;
          for (let from = x; from <= end; from++) {
            const open = (c: number): boolean => y === n - 1 || s.owner[(y + 1) * n + c] !== o || !!moving?.has((y + 1) * n + c);
            if (!open(from)) continue;
            let to = from;
            while (to < end && open(to + 1)) to++;
            this.south(ctx, f.south, this.ox + from * cell, by, (to - from + 1) * cell, cell, lift, lean);
            from = to;
          }
          const next = y * n + end + 1;
          if (end === n - 1 || s.owner[next] !== o || moving?.has(next)) this.east(ctx, f.east, this.ox + end * cell, by, cell, lift, lean);
          ctx.fillStyle = f.top;
          ctx.fillRect(bx - lean, by - lift, (end - x + 1) * cell, cell);
          x = end;
          continue;
        }
        const index = s.cells[i]!;
        const g = m || !grown ? 1 : grown(i);
        if (g <= 0) continue;
        const height = m ? m.h : LOW * g;
        const w = m ? cell : cell - gap;
        const up = Math.round(cell * height);
        const side = Math.round(up * LEAN);
        if (m) this.block(ctx, bx, by, w, up, m.color);
        else {
          const shade = (noise(i, 5) < 0.5 ? -1 : 1) * Math.round(noise(i, 6) * SHADES);
          if (g === 1) {
            const [pw, ph] = [w + side, w + up];
            ctx.drawImage(this.lows(), (shade + SHADES) * pw, index * ph, pw, ph, bx - side, by - up, pw, ph);
          }
          else this.block(ctx, bx, by, w, up, this.shade(index, shade));
        }
        if (!m && !grown) {
          // The shadow of a plateau to the north or west.
          ctx.fillStyle = 'rgba(16,28,30,0.3)';
          const depth = Math.round(cell * 0.34);
          if (y > 0 && s.owner[i - n]) ctx.fillRect(bx - side, by - up, w, depth);
          if (x > 0 && s.owner[i - 1]) ctx.fillRect(bx - side, by - up, depth, w);
        }
        if (this.options.icons && !m) {
          ctx.fillStyle = contrast(this.color(index));
          ctx.globalAlpha = 0.7;
          drawGlyph(ctx, index, bx - side + w / 2, by - up + w / 2, cell * 0.44);
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  /** No two pieces of card are quite the same. */
  private shade(index: number, shade: number): string {
    return mix(this.color(index), shade < 0 ? INK : WHITE, (Math.abs(shade) / SHADES) * 0.07);
  }

  private sheet: { canvas: HTMLCanvasElement; cell: number } | null = null;
  /** Free blocks of every colour (down) and shade (across), ready to be put down: most of the board is made of them. */
  private lows(): HTMLCanvasElement {
    const { cell } = this;
    if (this.sheet?.cell === cell) return this.sheet.canvas;
    const w = cell - Math.max(1, Math.round(cell * 0.07));
    const up = Math.round(cell * LOW);
    const side = Math.round(up * LEAN);
    const { canvas, ctx } = makeCanvas((w + side) * (2 * SHADES + 1), (w + up) * PALETTE.length);
    for (let index = 0; index < PALETTE.length; index++) {
      for (let k = 0; k <= 2 * SHADES; k++) this.block(ctx, k * (w + side) + side, index * (w + up) + up, w, up, this.shade(index, k - SHADES));
    }
    this.sheet = { canvas, cell };
    return canvas;
  }

  /** One block standing on the square `w` wide at (x, y). */
  private block(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, up: number, color: string): void {
    const f = facesOf(color);
    const side = Math.round(up * LEAN);
    this.south(ctx, f.south, x, y, w, w, up, side);
    this.east(ctx, f.east, x, y, w, up, side);
    ctx.fillStyle = f.top;
    ctx.fillRect(x - side, y - up, w, w);
    if (this.cell < 12) return;
    const thin = Math.max(1, Math.round(this.cell * 0.05));
    ctx.fillStyle = f.lit;
    ctx.fillRect(x - side, y - up, w, thin);
    ctx.fillRect(x - side, y - up, thin, w);
  }

  /**
   * Draws again only what has changed. The board is divided into squares, and in each of them the smallest
   * box around the changed cells is cleared and laid anew, with every block that reaches into it.
   */
  private renew(changed: Iterable<number>, draw: (area: Area) => void): void {
    const { n, cell } = this;
    const boxes = new Map<number, Area>();
    for (const i of changed) {
      const [x, y] = [i % n, Math.floor(i / n)];
      const key = (y >> 3) * 8 + (x >> 3);
      const b = boxes.get(key);
      if (!b) boxes.set(key, { x0: x, y0: y, x1: x, y1: y });
      else {
        b.x0 = Math.min(b.x0, x);
        b.y0 = Math.min(b.y0, y);
        b.x1 = Math.max(b.x1, x);
        b.y1 = Math.max(b.y1, y);
      }
    }
    const ctx = this.land;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of boxes.values()) {
      const left = this.ox + b.x0 * cell - Math.ceil(cell * PEAK * LEAN) - 2;
      const top = this.oy + b.y0 * cell - Math.ceil(cell * PEAK) - 2;
      const w = this.ox + (b.x1 + 1) * cell + 2 - left;
      const h = this.oy + (b.y1 + 1) * cell + 2 - top;
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, w, h);
      ctx.clip();
      ctx.clearRect(left, top, w, h);
      draw({ x0: Math.max(0, b.x0 - 1), y0: Math.max(0, b.y0 - 2), x1: Math.min(n - 1, b.x1 + 1), y1: Math.min(n - 1, b.y1 + 2) });
      ctx.restore();
    }
  }

  /** The face towards the viewer of blocks `w` wide in all and `d` deep. */
  private south(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, d: number, up: number, side: number): void {
    if (up <= 0) return;
    // A slanted rectangle, not a path: a TV draws hundreds of those together, but paths one by one.
    ctx.fillStyle = color;
    ctx.setTransform(1, 0, side / up, 1, x, y + d);
    ctx.fillRect(0, -up, w, up);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private east(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, up: number, side: number): void {
    if (side <= 0) return;
    ctx.fillStyle = color;
    ctx.setTransform(1, up / side, 0, 1, x + w, y);
    ctx.fillRect(-side, 0, side, w);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** The territory's outline at the height of its top. */
  private top(inside: (i: number) => boolean, height: number): Path2D {
    const up = Math.round(this.cell * height);
    const moved = new Path2D();
    moved.addPath(this.path(inside, this.cell * 0.12), new DOMMatrix([1, 0, 0, 1, -Math.round(up * LEAN), -up]));
    return moved;
  }

  private rim(ctx: CanvasRenderingContext2D, s: GameState, p: Player): void {
    const { cell } = this;
    const shape = this.top((i) => s.owner[i] === p + 1, HIGH);
    const color = this.color(s.current[p]);
    ctx.save();
    ctx.clip(shape);
    // Compass lines around the player's corner.
    const size = cell * this.n;
    const [cx, cy] = p === 0 ? [this.ox, this.oy] : [this.ox + size, this.oy + size];
    ctx.strokeStyle = mix(color, contrast(color, INK, WHITE), 0.3);
    ctx.lineWidth = Math.max(1, cell * 0.05);
    ctx.setLineDash([cell * 0.4, cell * 0.28]);
    for (let r = cell * 2.5; r < size * 1.45; r += cell * 2.5) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (this.options.icons) {
      ctx.fillStyle = contrast(color);
      ctx.globalAlpha = 0.5;
      s.owner.forEach((o, i) => {
        if (o === p + 1 && ((i % this.n) + Math.floor(i / this.n) * 2) % 5 === 0) {
          drawGlyph(ctx, s.current[p], this.x(i) + cell * (0.5 - HIGH * LEAN), this.y(i) + cell * (0.5 - HIGH), cell * 0.5);
        }
      });
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, cell * 0.24);
    ctx.strokeStyle = p === 0 ? 'rgba(31,43,46,0.55)' : 'rgba(255,255,255,0.75)';
    ctx.stroke(shape);
    ctx.lineWidth = Math.max(2, cell * 0.13);
    ctx.strokeStyle = EDGES[p];
    ctx.stroke(shape);
  }

  protected drawPulse(ctx: CanvasRenderingContext2D, s: GameState, p: Player): void {
    const shape = this.top((i) => s.owner[i] === p + 1, HIGH);
    ctx.lineJoin = 'round';
    for (const [w, alpha] of [[0.62, 0.35], [0.26, 1]] as const) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = Math.max(3, this.cell * w);
      ctx.strokeStyle = ORANGE;
      ctx.stroke(shape);
    }
    ctx.globalAlpha = 1;
  }

  protected drawCell(): void {
    // see animateMove
  }

  protected override animateMove(e: MoveEvent, plan: Schedule): void {
    const { before, result } = e;
    const color = this.color(e.color);
    // The plateau is in the new colour at once; new blocks rise out of the low ones.
    const s: GameState = { ...before, current: result.state.current };
    const cells = new Map(plan.cells.map((c) => [c.cell, c]));
    this.tint(result.state);
    const moving = new Map<number, { h: number; color: string }>();
    const phases = new Map<number, number>();
    let begun = false;
    this.play(plan.total, (ms) => {
      const changed: number[] = [];
      for (const c of cells.values()) {
        const k = Math.min(1, Math.max(0, (ms - c.at) / CELL_TIME));
        if (k === (phases.get(c.cell) ?? 0)) continue;
        phases.set(c.cell, k);
        moving.set(c.cell, this.rising(k, c.kind, color));
        changed.push(c.cell);
      }
      if (begun) this.renew(changed, (area) => this.blocks(this.land, s, moving, undefined, area));
      else {
        this.clear(this.land); // the plateau has a new colour
        this.blocks(this.land, s, moving);
        begun = true;
      }
    }, () => this.commit(result.state, result));
  }

  /** Overshoots and settles; the cut-off part jumps higher, in white. */
  private rising(k: number, kind: CellKind, color: string): { h: number; color: string } {
    const peak = kind === 'enclosed' ? PEAK : 0.95;
    const h = k < 0.55 ? LOW + (peak - LOW) * Math.sin((k / 0.55) * (Math.PI / 2)) : HIGH + (peak - HIGH) * (1 - (k - 0.55) / 0.45) ** 2;
    const white = kind === 'enclosed' ? Math.max(0, 1 - k * 1.1) : Math.max(0, 0.5 - k);
    // Few shades, so that the faces' colours can be kept.
    return { h, color: mix(color, WHITE, Math.round(white * 8) / 8) };
  }

  protected override entrance(s: GameState): void {
    const { n } = this;
    const grown = new Float32Array(n * n).fill(-1);
    const rims = makeCanvas(this.width, this.height);
    for (const p of [0, 1] as const) this.rim(rims.ctx, s, p);
    this.play(700, (ms) => {
      const reach = (ms / 620) * (n + 4);
      const changed: number[] = [];
      for (let i = 0; i < n * n; i++) {
        const x = i % n;
        const y = Math.floor(i / n);
        const k = Math.min(1, Math.max(0, (reach - Math.min(x + y, 2 * (n - 1) - x - y)) / 4));
        const g = k === 1 ? 1 : k * (1 + Math.sin(k * Math.PI) * 1.6);
        if (Math.abs(g - grown[i]!) < 1e-6) continue;
        grown[i] = g;
        changed.push(i);
      }
      this.renew(changed, (area) => {
        this.blocks(this.land, s, null, (i) => grown[i]!, area);
        this.land.drawImage(rims.canvas, 0, 0);
      });
    }, () => this.redrawLand(s));
  }

  protected drawHint(ctx: CanvasRenderingContext2D, s: GameState, _p: Player, r: MoveResult): void {
    const { cell } = this;
    const taken = new Set(r.captured);
    const cut = new Set(r.enclosed);
    ctx.fillStyle = 'rgba(24,44,44,0.52)';
    const low = Math.round(cell * LOW);
    const side = Math.round(low * LEAN);
    for (let i = 0; i < s.owner.length; i++) {
      if (s.owner[i] === 0 && !taken.has(i) && !cut.has(i)) ctx.fillRect(this.x(i) - side, this.y(i) - low, cell, cell);
    }
    // Plateaus stay bright, their walls too.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = Math.max(2, cell * 0.12);
    for (let k = 0; k <= 4; k++) {
      const shape = this.top((i) => s.owner[i] !== 0, (HIGH * k) / 4);
      ctx.fill(shape);
      ctx.stroke(shape);
    }
    ctx.globalCompositeOperation = 'source-over';
    if (cut.size > 0) {
      const shape = this.top((i) => cut.has(i), LOW);
      ctx.save();
      ctx.clip(shape);
      ctx.strokeStyle = WHITE;
      ctx.lineWidth = Math.max(1.5, cell * 0.12);
      const size = cell * this.n;
      ctx.beginPath();
      for (let d = 0; d < size * 2; d += Math.max(6, cell * 0.5)) {
        ctx.moveTo(this.ox + d, this.oy - low);
        ctx.lineTo(this.ox + d - size, this.oy + size);
      }
      ctx.stroke();
      ctx.restore();
      this.mark(ctx, shape, ORANGE);
    }
    if (taken.size > 0) {
      const shape = this.top((i) => taken.has(i), LOW);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fill(shape);
      this.mark(ctx, shape, WHITE);
    }
  }

  private mark(ctx: CanvasRenderingContext2D, shape: Path2D, color: string): void {
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, this.cell * 0.28);
    ctx.strokeStyle = INK;
    ctx.stroke(shape);
    ctx.lineWidth = Math.max(2, this.cell * 0.15);
    ctx.strokeStyle = color;
    ctx.stroke(shape);
  }

  /** Confetti. */
  protected override drawParticle(ctx: CanvasRenderingContext2D, size: number, color: string): void {
    ctx.fillStyle = color;
    ctx.fillRect(-size / 2, -size / 4, size, size / 2);
  }

  /** A ruler; strips of card slide in from its ends. */
  protected drawStrip(ctx: CanvasRenderingContext2D, w: number, h: number, vertical: boolean, a: number, b: number, colors: [string, string]): void {
    const [long, thick] = vertical ? [h, w] : [w, h];
    if (vertical) ctx.setTransform(0, 1, 1, 0, 0, 0);
    ctx.fillStyle = '#fff6cf';
    ctx.fillRect(0, 0, long, thick);
    const strip = (from: number, to: number, color: string, end: number): void => {
      ctx.fillStyle = 'rgba(16,28,30,0.35)';
      ctx.fillRect(from, thick * 0.4, to - from + (end > 0 ? thick * 0.1 : 0), thick * 0.6);
      ctx.fillStyle = color;
      ctx.fillRect(from, thick * 0.34, to - from, thick * 0.6);
      ctx.fillStyle = INK;
      ctx.fillRect(end > 0 ? to - thick * 0.07 : from, thick * 0.34, thick * 0.07, thick * 0.6);
    };
    strip(0, a * long, colors[0], 1);
    strip(long * (1 - b), long, colors[1], -1);
    ctx.fillStyle = INK;
    for (let i = 0; i <= 40; i++) {
      const x = Math.min(long - 1, (i / 40) * long);
      ctx.fillRect(x - (i === 40 ? 0 : 0.5), 0, Math.max(1, thick * 0.045), thick * (i % 10 === 0 ? 0.3 : i % 5 === 0 ? 0.24 : 0.15));
    }
    // The half: a cut-out arrow across the ruler.
    const m = long / 2;
    ctx.beginPath();
    ctx.moveTo(m - thick * 0.44, 0);
    ctx.lineTo(m + thick * 0.44, 0);
    ctx.lineTo(m + thick * 0.09, thick * 0.55);
    ctx.lineTo(m + thick * 0.09, thick);
    ctx.lineTo(m - thick * 0.09, thick);
    ctx.lineTo(m - thick * 0.09, thick * 0.55);
    ctx.closePath();
    ctx.lineWidth = thick * 0.14;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    ctx.fillStyle = '#d3222a';
    ctx.fill();
  }
}

// ---- The desk ----

function wall(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, layout: Layout | null): void {
  ctx.fillStyle = MAT;
  ctx.fillRect(0, 0, w, h);
  const step = Math.max(9, Math.min(w, h) / 44);
  const line = (x0: number, y0: number, x1: number, y1: number, alpha: number): void => {
    ctx.strokeStyle = `rgba(225,240,205,${alpha})`;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  ctx.lineWidth = 1;
  for (let i = 1; i * step < Math.max(w, h); i++) {
    const at = Math.round(i * step) + 0.5;
    const alpha = i % 5 === 0 ? 0.3 : 0.09;
    line(at, 0, at, h, alpha);
    line(0, at, w, at, alpha);
  }
  // Protractor arcs printed around the two corners.
  const reach = Math.hypot(w, h) * 0.5;
  for (const side of [0, 1] as const) {
    const [cx, cy] = side === 0 ? [0, 0] : [w, h];
    const from = side === 0 ? 0 : Math.PI;
    for (let r = step * 10, k = 0; r < reach; r += step * 5, k++) {
      ctx.strokeStyle = `rgba(225,240,205,${k % 2 ? 0.16 : 0.34})`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, from, from + Math.PI / 2);
      ctx.stroke();
      if (k % 2) continue;
      for (let a = 0; a <= 90; a += 5) {
        const t = from + (a * Math.PI) / 180;
        const inner = r - step * (a % 15 === 0 ? 0.9 : 0.45);
        line(cx + Math.cos(t) * inner, cy + Math.sin(t) * inner, cx + Math.cos(t) * r, cy + Math.sin(t) * r, 0.34);
      }
    }
  }
  if (scene === 'home') {
    // Quarter circles of coloured paper, stacked in the two corners.
    const order = [[6, 1, 2, 3, 0, 1, 7, 3], [3, 1, 0, 7, 1, 6, 2, 4]];
    for (const side of [0, 1] as const) {
      const [cx, cy] = side === 0 ? [0, 0] : [w, h];
      const layers = order[side]!;
      const most = Math.min(reach * 0.72, Math.max(w, h) * 0.46);
      layers.forEach((c, i) => {
        const r = most * (1 - i / (layers.length + 0.6)) * (0.97 + noise(i, side) * 0.05);
        const disc = (dx: number, dy: number, style: string): void => {
          ctx.fillStyle = style;
          ctx.beginPath();
          ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
          ctx.fill();
        };
        disc(5, 7, 'rgba(8,26,24,0.2)');
        disc(3, 4, 'rgba(8,26,24,0.28)');
        disc(0, 1.5, mix(PALETTE[c]!, INK, 0.35));
        disc(0, 0, PALETTE[c]!);
      });
    }
  }
  if (layout) {
    // The sheet the model stands on.
    const { x, y, w: size } = layout.board;
    const room = Math.min(7, x - 1);
    ctx.fillStyle = 'rgba(8,26,24,0.35)';
    ctx.fillRect(x - room + 4, y - room + 5, size + 2 * room, size + 2 * room);
    ctx.fillStyle = PLATE;
    ctx.fillRect(x - room, y - room, size + 2 * room, size + 2 * room);
  }
}

function title(ctx: CanvasRenderingContext2D, w: number, h: number, text: string): void {
  const size = fitText(ctx, text, w * 0.94, h * 0.92);
  ctx.font = `${size}px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const d = size * 0.035;
  const y = h / 2 + size * 0.03;
  // Three sheets, each cut a little smaller than the one below.
  const sheet = (grow: number, color: string, at: number): void => {
    ctx.lineWidth = grow * size;
    ctx.fillStyle = ctx.strokeStyle = 'rgba(8,26,24,0.35)';
    if (grow > 0) ctx.strokeText(text, w / 2 + at + d, y + at + d * 1.2);
    ctx.fillText(text, w / 2 + at + d, y + at + d * 1.2);
    ctx.fillStyle = ctx.strokeStyle = color;
    if (grow > 0) ctx.strokeText(text, w / 2 + at, y + at);
    ctx.fillText(text, w / 2 + at, y + at);
  };
  sheet(0.24, PALETTE[2]!, d);
  sheet(0.12, PALETTE[3]!, 0);
  sheet(0, PALETTE[0]!, -d);
}

function stone(ctx: CanvasRenderingContext2D, w: number, h: number, color: number, s: StoneState): void {
  const hex = PALETTE[color]!;
  const m = Math.min(w, h);
  const pad = m * 0.07;
  if (s.taken !== null) {
    // The sheet has been cut out of the mat.
    ctx.setLineDash([m * 0.08, m * 0.06]);
    ctx.lineWidth = Math.max(2, m * 0.045);
    ctx.strokeStyle = mix(hex, WHITE, 0.25);
    ctx.strokeRect(pad * 1.5, pad * 1.5, w - pad * 3, h - pad * 3);
    ctx.setLineDash([]);
    ctx.fillStyle = mix(hex, WHITE, 0.12);
    const r = m * 0.42;
    ctx.beginPath();
    if (s.taken === 0) {
      ctx.moveTo(pad * 1.5, pad * 1.5);
      ctx.lineTo(pad * 1.5 + r, pad * 1.5);
      ctx.lineTo(pad * 1.5, pad * 1.5 + r);
    } else {
      ctx.moveTo(w - pad * 1.5, h - pad * 1.5);
      ctx.lineTo(w - pad * 1.5 - r, h - pad * 1.5);
      ctx.lineTo(w - pad * 1.5, h - pad * 1.5 - r);
    }
    ctx.fill();
    return;
  }
  // A block of card, as on the board.
  const up = m * (s.raised ? 0.2 : 0.12);
  const side = up * LEAN;
  const [x, y] = [pad + side, pad + up];
  const [bw, bh] = [w - 2 * pad - side, h - 2 * pad - up];
  ctx.fillStyle = 'rgba(8,26,24,0.35)';
  ctx.fillRect(x + pad * 0.5, y + pad * 0.6, bw, bh);
  const f = facesOf(hex);
  ctx.fillStyle = f.south;
  ctx.beginPath();
  ctx.moveTo(x, y + bh);
  ctx.lineTo(x + bw, y + bh);
  ctx.lineTo(x + bw - side, y + bh - up);
  ctx.lineTo(x - side, y + bh - up);
  ctx.fill();
  ctx.fillStyle = f.east;
  ctx.beginPath();
  ctx.moveTo(x + bw, y);
  ctx.lineTo(x + bw, y + bh);
  ctx.lineTo(x + bw - side, y + bh - up);
  ctx.lineTo(x + bw - side, y - up);
  ctx.fill();
  ctx.fillStyle = f.top;
  ctx.fillRect(x - side, y - up, bw, bh);
  ctx.fillStyle = f.lit;
  ctx.fillRect(x - side, y - up, bw, m * 0.03);
  ctx.fillRect(x - side, y - up, m * 0.03, bh);
  if (s.icon) {
    ctx.fillStyle = contrast(hex);
    ctx.globalAlpha = 0.8;
    drawGlyph(ctx, color, x - side + bw / 2, y - up + bh / 2, m * 0.34);
    ctx.globalAlpha = 1;
  }
}

export const paper: Skin = {
  id: 'paper',
  palette: PALETTE,
  voice: 'wood',
  ink: INK,
  cream: '#fdf8ea',
  gold: PALETTE[3]!,
  ground: MAT,
  actorPaint: () => new PaperPaint(),
  view: (host: HTMLElement, options: ViewOptions) => new PaperView(paper, host, options),
  wall,
  title,
  stone,
};
