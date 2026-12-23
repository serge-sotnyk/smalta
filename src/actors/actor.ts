// One figure on the screen: its mood, its pose and its canvas. What it is
// made of comes from the skin's ActorPaint.

import { mix } from '../skins/color.ts';
import { FIGURES, type Eye, type FigureId, type Mouth, type Part, type Tone } from './cast.ts';
import { times, type Affine } from './affine.ts';
import { ease, matrices, REST, target, type Mood, type Pose } from './pose.ts';

export type Tones = Record<Tone, string>;

/** Colours of a figure whose player holds `coat`; `ink` and `cream` belong to the skin. */
export function tonesOf(coat: string, ink: string, cream: string, gold: string): Tones {
  return { coat, dark: mix(coat, ink, 0.38), light: mix(coat, cream, 0.42), cream, gold, rose: '#d9777a', ink };
}

export interface ActorPaint {
  /** Draws one shape; `m` places it on the canvas. */
  part(ctx: CanvasRenderingContext2D, part: Part, m: Affine, tones: Tones, scale: number): void;
  /** Before every frame of a living figure: `gradual` lets a new colour come over it in several frames. */
  begin?(gradual: boolean): void;
  /** Overrides the drawing of the whole figure (thread: everything becomes stitches). The canvas still holds the last frame. */
  figure?(ctx: CanvasRenderingContext2D, size: number, draw: (ctx: CanvasRenderingContext2D, size: number) => void): void;
  /** Frames per second that suit the material. */
  fps: number;
  /** Clears cached pictures: the size or colours changed. */
  reset?(): void;
}

const paths = new Map<string, Path2D>();
export function pathOf(part: Part): Path2D {
  let path = paths.get(part.d);
  if (!path) paths.set(part.d, (path = new Path2D(part.d)));
  return path;
}

interface Placed {
  part: Part;
  joint: string;
  flip: boolean;
}
const placed = new Map<readonly Part[], Placed[]>();
/** A mirrored copy of every part with a twin, on its own joint, right after the original. */
export function expand(parts: readonly Part[]): Placed[] {
  let all = placed.get(parts);
  if (!all) {
    all = parts.flatMap((part) => [
      { part, joint: part.joint, flip: false },
      ...(part.twin ? [{ part, joint: part.twin, flip: true }] : []),
    ]);
    placed.set(parts, all);
  }
  return all;
}

const FLIP: Affine = [-1, 0, 0, 1, 200, 0];

function drawEye(ctx: CanvasRenderingContext2D, eye: Eye, p: Pose, tones: Tones, side: number, blink: number): void {
  const { x, y, r } = eye;
  const lid = Math.min(1, Math.max(blink, (eye.lid ?? 0) + p.lid + Math.max(0, p.brow) * 0.18));
  // The rim is a dark disc under a smaller white one: some TVs leave cracks where a thin circle is stroked.
  const rim = Math.max(2.4, r * 0.22) / 2;
  const disc = (radius: number, color: string): void => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  ctx.save();
  disc(r + rim, tones.ink);
  disc(r - rim, '#fffdf6');
  ctx.save();
  ctx.clip();
  const px = x + p.gazeX * r * 0.38;
  const py = y + p.gazeY * r * 0.34;
  ctx.fillStyle = tones.ink;
  ctx.beginPath();
  ctx.arc(px, py, r * 0.56, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fffdf6';
  ctx.beginPath();
  ctx.arc(px + r * 0.2, py - r * 0.22, r * 0.17, 0, Math.PI * 2);
  ctx.fill();
  // The lid: level when calm, slanted by the brows.
  if (lid > 0.02 || p.brow !== 0) {
    const slant = p.brow * r * 0.55 * side;
    const edge = y - r + lid * 2 * r;
    ctx.fillStyle = tones.dark;
    ctx.beginPath();
    ctx.moveTo(x - r - 2, y - r - 6);
    ctx.lineTo(x + r + 2, y - r - 6);
    ctx.lineTo(x + r + 2, edge - slant - (p.brow < 0 ? r * 0.1 : 0));
    ctx.lineTo(x - r - 2, edge + slant - (p.brow < 0 ? r * 0.1 : 0));
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = tones.ink;
  // Brows show the mood from afar.
  if (Math.abs(p.brow) > 0.15) {
    const rise = p.brow * r * 0.5 * side;
    const by = y - r * (p.brow > 0 ? 1.15 : 1.5);
    ctx.lineWidth = Math.max(4, r * 0.4);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.85, by + rise);
    ctx.lineTo(x + r * 0.85, by - rise);
    ctx.stroke();
  }
  ctx.restore();
}

/** A line `w` thick with round ends along a quadratic curve, filled for the same reason as the rim of an eye. */
function lip(ctx: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w: number): void {
  const steps = 14;
  const side = (from: number, dir: 1 | -1): void => {
    for (let i = 0; i <= steps; i++) {
      const t = from + (dir * i) / steps;
      const [dx, dy] = [(1 - t) * (cx - x0) + t * (x1 - cx), (1 - t) * (cy - y0) + t * (y1 - cy)];
      const k = ((w / 2) * dir) / (Math.hypot(dx, dy) || 1);
      const u = 1 - t;
      ctx.lineTo(u * u * x0 + 2 * u * t * cx + t * t * x1 + dy * k, u * u * y0 + 2 * u * t * cy + t * t * y1 - dx * k);
    }
  };
  ctx.beginPath();
  side(0, 1);
  const out = Math.atan2(y1 - cy, x1 - cx);
  ctx.arc(x1, y1, w / 2, out - Math.PI / 2, out + Math.PI / 2);
  side(1, -1);
  const back = Math.atan2(y0 - cy, x0 - cx);
  ctx.arc(x0, y0, w / 2, back - Math.PI / 2, back + Math.PI / 2);
  ctx.fill();
}

function drawMouth(ctx: CanvasRenderingContext2D, mouth: Mouth, p: Pose, tones: Tones): void {
  const { x, y, w } = mouth;
  const upper = y + p.smile * w * 0.42 * 1.4;
  const lower = upper + p.open * w * 1.1;
  if (p.open > 0.08) {
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.quadraticCurveTo(x, upper, x + w / 2, y);
    ctx.quadraticCurveTo(x, lower, x - w / 2, y);
    ctx.fillStyle = '#6d1f2c';
    ctx.fill();
  }
  ctx.fillStyle = tones.ink;
  lip(ctx, x - w / 2, y, x, upper, x + w / 2, y, 3.4);
  if (p.open > 0.08) lip(ctx, x - w / 2, y, x, lower, x + w / 2, y, 3.4);
}

/** Draws a figure in its 200×200 box scaled to `size` pixels. */
export function drawFigure(
  ctx: CanvasRenderingContext2D, size: number, id: FigureId, pose: Pose, t: number, tones: Tones, paint: ActorPaint, mirrored: boolean, blink = 0,
): void {
  const figure = FIGURES[id];
  const at = matrices(id, pose, t);
  // A little air above the head for jumps.
  const k = (size / 200) * 0.88;
  const frame: Affine = [mirrored ? -k : k, 0, 0, k, mirrored ? size / 2 + 100 * k : size / 2 - 100 * k, size - 197 * k];
  for (const { part, joint, flip: flipped } of expand(figure.parts)) {
    let m = times(frame, at.get(joint)!);
    if (flipped) m = times(m, FLIP);
    paint.part(ctx, part, m, tones, k);
  }
  for (const [i, eye] of figure.eyes.entries()) {
    ctx.setTransform(...times(frame, at.get(eye.joint)!));
    // The crow's eyes look different ways.
    const own = id === 'crow' && i === 1 ? { ...pose, gazeX: -pose.gazeX * 0.8, gazeY: pose.gazeY * 0.3 - 0.3 } : pose;
    drawEye(ctx, eye, own, tones, i % 2 === 0 ? -1 : 1, blink);
  }
  for (const mouth of figure.mouths) {
    ctx.setTransform(...times(frame, at.get(mouth.joint)!));
    drawMouth(ctx, mouth, pose, tones);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export class Actor {
  readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d')!;
  private mood: Mood = 'idle';
  private next: Mood = 'idle';
  private since = 0;
  private until = Infinity;
  private pose: Pose = { ...REST };
  private last = 0;
  private size = 0;
  private readonly offset = Math.random() * 40; // two figures never move in step
  still = false; // reduced motion

  constructor(
    readonly id: FigureId,
    private readonly mirrored: boolean,
    private readonly paint: ActorPaint,
    private tones: Tones,
  ) {
    this.canvas.className = 'actor';
  }

  resize(css: number, dpr: number): void {
    this.size = Math.max(1, Math.round(css * dpr));
    this.canvas.width = this.canvas.height = this.size;
    this.paint.reset?.();
    this.draw(true);
  }

  setTones(tones: Tones): void {
    this.tones = tones;
    if (this.still) this.draw(true);
  }

  /** A lasting mood. A short reaction that is still playing finishes first. */
  setMood(mood: Mood): void {
    this.next = mood;
    if (this.until === Infinity) this.change(mood);
  }

  /** A reaction for `ms`, then back to the lasting mood. */
  react(mood: Mood, ms: number): void {
    this.change(mood);
    this.until = performance.now() + ms;
  }

  private change(mood: Mood): void {
    this.until = Infinity;
    if (mood === this.mood) return;
    this.mood = mood;
    this.since = performance.now();
    if (this.still) this.draw(true);
  }

  /** Call every animation frame; it draws as often as its material needs. */
  frame(now: number): void {
    if (now >= this.until) this.change(this.next);
    if (this.still || now - this.last < 1000 / this.paint.fps - 4) return;
    this.draw(false, now);
  }

  private draw(settle: boolean, now = performance.now()): void {
    if (this.size === 0) return;
    const t = settle ? 0.6 : now / 1000 + this.offset;
    const age = settle ? 0.2 : (now - this.since) / 1000;
    const to = target(this.id, this.mood, t, age);
    if (settle && this.still) Object.assign(this.pose, to, { jump: 0 });
    else ease(this.pose, to, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    const phase = t % 3.7;
    const blink = !this.still && phase < 0.13 ? 1 : 0;
    const { ctx, size } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.paint.begin?.(!settle);
    if (!this.paint.figure) ctx.clearRect(0, 0, size, size);
    const draw = (c: CanvasRenderingContext2D, s: number): void =>
      drawFigure(c, s, this.id, this.pose, t, this.tones, this.paint, this.mirrored, blink);
    if (this.paint.figure) this.paint.figure(ctx, size, draw);
    else draw(ctx, size);
  }
}
