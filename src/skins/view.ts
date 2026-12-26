// The part of a game screen that a skin draws: the board, the two figures
// and the score strip. This base class listens to the match, keeps the
// layers and runs the animations; a skin says how things look.
//
// The board is a stack of canvases. Free tiles are drawn once and only
// wiped where they are captured; territories are redrawn once per move; the
// moving parts have a layer of their own.

import type { MoveResult, GameState, Player } from '../core/engine.ts';
import type { Side } from '../core/record.ts';
import { Actor, tonesOf } from '../actors/actor.ts';
import { BOT_FIGURES, HUMAN_FIGURES, type FigureId } from '../actors/cast.ts';
import type { MatchEvent } from '../game/match.ts';
import type { Rect } from '../ui/layout.ts';
import { shapePath } from './geometry.ts';
import { makeCanvas, plainCanvas, type Skin } from './skin.ts';

export interface ViewOptions {
  icons: boolean;
  /** Reduced motion: no waves, figures change pose without moving. */
  still: boolean;
  /** 1 as usual, 2 twice as fast. */
  tempo: number;
  /** The painted wall behind the view, with the same top left corner. */
  wall?: HTMLCanvasElement;
}

export interface ViewLayout {
  board: Rect;
  actors: readonly [Rect, Rect];
  score: Rect & { vertical: boolean };
}

export type CellKind = 'captured' | 'enclosed';
export type MoveEvent = Extract<MatchEvent, { type: 'move' }>;

/** When each new cell of a move changes, ms from its start. */
export interface Schedule {
  cells: { cell: number; at: number; kind: CellKind }[];
  /** All cells have settled. */
  total: number;
  /** The cut-off part starts here (0 if there is none). */
  enclosedAt: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  spin: number;
  color: string;
}

export const figureOf = (side: Side, p: Player): FigureId => (side.kind === 'bot' ? BOT_FIGURES[side.level] : HUMAN_FIGURES[p]);

/** The whole move is shown in this time at most, ms. */
const MOVE_TIME = 700;
/** The board's canvases reach this far beyond the grid, CSS pixels: outlines at the edge are not cut off. */
export const BLEED = 6;
/** What lives by itself, the figures and the light, moves 30 times a second; a little less than two frames of 60. */
const IDLE_TIME = 1000 / 30 - 4;
/** One breath of the light in or out, ms. */
const BREATH = 1700;
/** One cell's change, ms. */
export const CELL_TIME = 190;

interface Kept {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  owner: Uint8Array;
  color: string;
}

/** Side of the picture of a flying bit, pixels, and how much of it the bit takes. */
const BIT = 48;
const BIT_SIZE = 20;

export abstract class View {
  protected n = 0;
  /** Side of a cell, device pixels (whole, so tiles are crisp). */
  protected cell = 0;
  /** The grid's corner on the canvases, device pixels. */
  protected ox = 0;
  protected oy = 0;
  protected width = 0;
  protected height = 0;
  protected dpr = 1;
  protected state: GameState | null = null;
  protected readonly root = document.createElement('div');
  /** Opaque where there is a wall, with a copy of the wall at its edges: the browser need not draw what is under it. */
  protected readonly ground: CanvasRenderingContext2D;
  protected readonly land = this.layer('land');
  protected readonly pulse = this.layer('pulse');
  protected readonly hint = this.layer('hint');
  protected readonly fx = this.layer('fx');
  protected readonly sparks = this.layer('sparks');
  protected readonly strip = this.layer('strip');
  private actors: [Actor, Actor] | null = null;
  private layout: ViewLayout | null = null;
  private raf = 0;
  private anim: { start: number; total: number; draw(ms: number): void; end(): void } | null = null;
  private particles: Particle[] = [];
  private banner: { picture: HTMLCanvasElement; x: number; y: number; size: number; start: number } | null = null;
  private shown: [number, number] = [0, 0]; // the score strip follows the score
  private stripMoving = false;
  private stripAt = 0;
  /** The territories as they were last drawn: a move changes only one of them. */
  private lands: [Kept | null, Kept | null] = [null, null];
  private was: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null; // the old colour, fading out
  private readonly bits = new Map<string, HTMLCanvasElement>();
  private frameAt = 0;
  private lag = 16; // time between the frames of a wave, smoothed, ms
  private slow = false;
  private due = 0; // on a slow screen: whose turn it is to be drawn
  private idleAt = 0; // the last frame that moved the figures and the breathing light
  private resting = false;
  private preview: MoveResult | null = null;
  private turnOf: Player | null = null;
  private pendingEnd: (() => void) | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    protected readonly skin: Skin,
    host: HTMLElement,
    protected options: ViewOptions,
  ) {
    this.root.className = 'view';
    host.append(this.root);
    this.ground = this.layer('ground', !options.wall);
    this.root.prepend(this.ground.canvas);
    for (const ctx of [this.pulse, this.fx, this.sparks]) this.reveal(ctx, false);
  }

  /**
   * A layer with nothing on it is taken out. A TV lays every one of them over the
   * screen, empty or not, sixty times a second, and that alone costs it a third of its frames.
   */
  private reveal(ctx: CanvasRenderingContext2D, on: boolean): void {
    ctx.canvas.style.visibility = on ? '' : 'hidden';
  }

  private layer(name: string, alpha = true): CanvasRenderingContext2D {
    const canvas = document.createElement('canvas');
    canvas.className = `layer ${name}`;
    this.root.append(canvas);
    return canvas.getContext('2d', { alpha })!;
  }

  // ---- What a skin draws ----

  /** Every free tile and the bed under them. */
  protected abstract drawGround(ctx: CanvasRenderingContext2D, s: GameState): void;
  /** Leaves the bare bed where a tile was taken. */
  protected abstract wipeCell(ctx: CanvasRenderingContext2D, cell: number): void;
  /** One player's territory in `color`: a single shape without seams. */
  protected abstract drawLand(ctx: CanvasRenderingContext2D, s: GameState, p: Player, color: string): void;
  /** Territory outline alone, for the breathing light around the player to move. */
  protected abstract drawPulse(ctx: CanvasRenderingContext2D, s: GameState, p: Player): void;
  /** A captured tile on its way to becoming territory, phase 0..1. */
  protected abstract drawCell(ctx: CanvasRenderingContext2D, cell: number, phase: number, color: string, kind: CellKind): void;
  /** What a move would take. */
  protected abstract drawHint(ctx: CanvasRenderingContext2D, s: GameState, p: Player, r: MoveResult): void;
  /** The score strip: `a` and `b` are the players' shares of the board, 0..1. */
  protected abstract drawStrip(ctx: CanvasRenderingContext2D, w: number, h: number, vertical: boolean, a: number, b: number, colors: [string, string]): void;
  /** One flying bit at the origin, `size` pixels wide. */
  protected drawParticle(ctx: CanvasRenderingContext2D, size: number, color: string): void {
    ctx.fillStyle = color;
    ctx.fillRect(-size / 2, -size / 2, size, size);
  }
  protected abstract readonly particleColors: readonly string[];
  /** Colour of the "+12" over a cut-off part. */
  protected abstract readonly bannerColors: { fill: string; edge: string };

  /** Where the grid goes on a canvas `w` × `h`. */
  protected placeGrid(w: number, h: number): void {
    this.cell = Math.max(1, Math.floor((Math.min(w, h) - 2 * BLEED * this.dpr) / this.n));
    this.ox = Math.floor((w - this.cell * this.n) / 2);
    this.oy = Math.floor((h - this.cell * this.n) / 2);
  }

  /** The cell at a point of the grid, device pixels; -1 outside. */
  protected pick(px: number, py: number): number {
    const x = Math.floor((px - this.ox) / this.cell);
    const y = Math.floor((py - this.oy) / this.cell);
    return x < 0 || y < 0 || x >= this.n || y >= this.n ? -1 : y * this.n + x;
  }

  // ---- Helpers for skins ----

  protected x(cell: number): number {
    return this.ox + (cell % this.n) * this.cell;
  }

  protected y(cell: number): number {
    return this.oy + Math.floor(cell / this.n) * this.cell;
  }

  protected path(inside: (cell: number) => boolean, radius = this.cell * 0.36): Path2D {
    return shapePath(this.n, inside, this.cell, this.ox, this.oy, radius);
  }

  protected owned(s: GameState, p: Player): Path2D {
    return this.path((i) => s.owner[i] === p + 1);
  }

  /** Wipes a shade drawn over free tiles off the territories and their outlines. */
  protected spareLands(ctx: CanvasRenderingContext2D, s: GameState): void {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, this.cell * 0.3);
    for (const p of [0, 1] as const) {
      const shape = this.owned(s, p);
      ctx.fill(shape);
      ctx.stroke(shape);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  protected color(index: number): string {
    return this.skin.palette[index]!;
  }

  // ---- Interface for the page ----

  resize(layout: ViewLayout, dpr: number): void {
    this.layout = layout;
    this.dpr = dpr;
    this.finish();
    const { board, score } = layout;
    const wide = { x: board.x - BLEED, y: board.y - BLEED, w: board.w + 2 * BLEED, h: board.h + 2 * BLEED };
    for (const ctx of [this.ground, this.land, this.pulse, this.hint, this.fx, this.sparks]) this.place(ctx, wide);
    this.width = this.ground.canvas.width;
    this.height = this.ground.canvas.height;
    this.place(this.strip, score);
    this.placeActors();
    if (this.state) this.redraw();
  }

  private place(ctx: CanvasRenderingContext2D, r: Rect): void {
    const { canvas } = ctx;
    canvas.width = Math.max(1, Math.round(r.w * this.dpr));
    canvas.height = Math.max(1, Math.round(r.h * this.dpr));
    Object.assign(canvas.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  }

  private placeActors(): void {
    if (!this.actors || !this.layout) return;
    for (const p of [0, 1] as const) {
      const r = this.layout.actors[p];
      const { canvas } = this.actors[p];
      Object.assign(canvas.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      this.actors[p].resize(r.w, Math.min(this.dpr, 2));
    }
  }

  setOptions(options: ViewOptions): void {
    const redraw = options.icons !== this.options.icons;
    const still = options.still !== this.options.still;
    const { wall } = this.options;
    this.options = wall ? { wall, ...options } : options;
    if (still) {
      for (const a of this.actors ?? []) a.still = options.still;
      this.placeActors();
    }
    this.root.classList.toggle('still', options.still);
    if (redraw && this.state) {
      this.finish();
      this.redraw();
    }
    this.wake();
  }

  /** Under a menu nothing moves: nobody sees it, and the menu has the whole processor. */
  rest(on: boolean): void {
    this.resting = on;
    if (!on) this.wake();
  }

  /** The cell under a point of the page; -1 outside the board. */
  cellAt(clientX: number, clientY: number): number {
    const { canvas } = this.ground;
    const r = canvas.getBoundingClientRect();
    if (r.width === 0 || this.n === 0) return -1;
    return this.pick(((clientX - r.left) / r.width) * canvas.width, ((clientY - r.top) / r.height) * canvas.height);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    for (const t of this.timers) clearTimeout(t);
    this.root.remove();
  }

  handle(e: MatchEvent): void {
    switch (e.type) {
      case 'start':
        this.begin(e.state, [figureOf(e.record.sides[0], 0), figureOf(e.record.sides[1], 1)], !e.resumed);
        break;
      case 'lot':
        this.later(e.drawn ? 700 : 200, () => this.actors?.[e.first].react('joy', 550));
        break;
      case 'turn':
        this.turnOf = e.player;
        this.actors?.[e.player].setMood(e.human ? 'ready' : 'think');
        this.actors?.[e.player === 0 ? 1 : 0].setMood('idle');
        if (!this.anim) this.showPulse();
        break;
      case 'preview':
        this.preview = e.preview?.result ?? null;
        this.showHint(e.player);
        break;
      case 'move':
        this.move(e);
        break;
      case 'end':
        this.turnOf = null;
        this.pendingEnd = () => {
          for (const p of [0, 1] as const) this.actors?.[p].setMood(e.outcome === 'draw' ? 'tie' : e.outcome === p ? 'win' : 'lose');
          if (e.outcome !== 'draw') this.celebrate(e.state, e.outcome);
          this.showPulse(e.outcome === 'draw' ? null : e.outcome);
        };
        if (!this.anim) this.runEnd();
        break;
      default:
        break;
    }
    this.wake();
  }

  /** Shows a position without its history (switching the skin in the middle of a game, jumping in the lab). */
  show(state: GameState, sides: readonly [Side, Side], turn: { player: Player; human: boolean } | null): void {
    this.begin(state, [figureOf(sides[0], 0), figureOf(sides[1], 1)], false);
    if (turn) this.handle({ type: 'turn', player: turn.player, state, human: turn.human });
  }

  // ---- Inside ----

  private begin(state: GameState, figures: [FigureId, FigureId], entrance: boolean): void {
    this.finish();
    this.pendingEnd = null;
    this.turnOf = null;
    this.preview = null;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.particles = [];
    this.banner = null;
    this.clear(this.sparks);
    this.reveal(this.sparks, false);
    this.reveal(this.fx, false);
    this.state = state;
    this.n = state.n;
    const total = state.n * state.n;
    this.shown = [state.score[0] / total, state.score[1] / total];
    if (!this.actors || this.actors.some((a, p) => a.id !== figures[p])) {
      for (const a of this.actors ?? []) a.canvas.remove();
      const make = (p: Player): Actor => new Actor(figures[p], p === 1, this.skin.actorPaint(), this.tones(state, p));
      this.actors = [make(0), make(1)];
      for (const a of this.actors) {
        a.still = this.options.still;
        this.root.append(a.canvas);
      }
      this.placeActors();
    }
    for (const a of this.actors) a.setMood('idle');
    this.root.classList.toggle('still', this.options.still);
    if (this.width > 0) this.redraw();
    if (entrance && !this.options.still && this.width > 0) this.entrance(state);
  }

  private tones(s: GameState, p: Player) {
    return tonesOf(this.color(s.current[p]), this.skin.ink, this.skin.cream, this.skin.gold);
  }

  protected redraw(): void {
    const s = this.state!;
    this.placeGrid(this.width, this.height);
    this.lands = [null, null];
    this.was = null;
    this.paintWall();
    const { canvas, ctx } = plainCanvas(this.width, this.height);
    this.drawGround(ctx, s);
    this.ground.drawImage(canvas, 0, 0);
    this.redrawLand(s);
    this.clear(this.fx);
    this.showPulse();
    this.showHint(s.turn);
    this.paintStrip();
  }

  /** What is behind the board, copied so that the ground has no see-through places. */
  private paintWall(): void {
    const { ground, layout } = this;
    const { wall } = this.options;
    this.clear(ground);
    if (!layout || !wall || wall.clientWidth === 0) return;
    const k = wall.width / wall.clientWidth;
    const x = layout.board.x - BLEED;
    const y = layout.board.y - BLEED;
    ground.drawImage(wall, x * k, y * k, (this.width / this.dpr) * k, (this.height / this.dpr) * k, 0, 0, this.width, this.height);
  }

  protected redrawLand(s: GameState): void {
    this.clear(this.land);
    for (const p of [0, 1] as const) this.land.drawImage(this.keptLand(s, p), 0, 0);
    this.tint(s);
  }

  private keptLand(s: GameState, p: Player): HTMLCanvasElement {
    const color = this.color(s.current[p]);
    const old = this.lands[p];
    if (old && old.color === color && s.owner.every((o, i) => (o === p + 1) === (old.owner[i] === p + 1))) return old.canvas;
    const { canvas, ctx } = old ?? makeCanvas(this.width, this.height);
    this.clear(ctx);
    this.drawLand(ctx, s, p, color);
    this.lands[p] = { canvas, ctx, owner: s.owner, color };
    return canvas;
  }

  /** The figures put on the colours of their territories. */
  protected tint(s: GameState): void {
    this.actors?.forEach((a, p) => a.setTones(this.tones(s, p as Player)));
  }

  protected clear(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  private showPulse(p: Player | null = this.turnOf): void {
    this.clear(this.pulse);
    const on = p !== null && this.state !== null;
    if (on) this.drawPulse(this.pulse, this.state!, p);
    this.breathe(performance.now());
    this.reveal(this.pulse, on);
  }

  /** The light around the player to move. In step with the figures, so that the screen is put together once for both. */
  private breathe(now: number): void {
    this.pulse.canvas.style.opacity = (this.options.still ? 0.7 : 0.535 - 0.415 * Math.cos((now / BREATH) * Math.PI)).toFixed(3);
  }

  private showHint(p: Player): void {
    const { canvas } = this.hint;
    if (this.anim) return; // once the wave has settled
    if (this.preview && this.state) {
      this.clear(this.hint);
      this.drawHint(this.hint, this.state, p, this.preview);
      canvas.classList.add('on');
    } else canvas.classList.remove('on'); // fades out in CSS
  }

  /** The wave runs from the old border; the cut-off part follows it. All of it fits into MOVE_TIME. */
  protected schedule(r: MoveResult, before: GameState): Schedule {
    const cells: Schedule['cells'] = [];
    const last = r.wave.length > 0 ? r.wave[r.wave.length - 1]! : 0;
    const cut = r.enclosed.length > 0;
    const span = (cut ? 300 : 430) - CELL_TIME * 0.4;
    const step = Math.min(48, span / Math.max(1, last));
    r.captured.forEach((cell, k) => cells.push({ cell, at: r.wave[k]! * step - step * 0.6, kind: 'captured' }));
    const captureEnd = last * step + CELL_TIME * 0.5;
    if (cut) {
      // The cut-off part folds in from its border.
      const dist = this.fromBorder(r, before);
      const deepest = Math.max(1, ...dist.values());
      const inStep = Math.min(40, (MOVE_TIME - CELL_TIME - captureEnd) / deepest);
      for (const cell of r.enclosed) cells.push({ cell, at: captureEnd + (dist.get(cell)! - 1) * inStep, kind: 'enclosed' });
    }
    const total = cells.reduce((m, c) => Math.max(m, c.at + CELL_TIME), 160);
    return { cells, total: Math.min(MOVE_TIME, total), enclosedAt: cut ? captureEnd : 0 };
  }

  /** Steps from the territory after the move to each cut-off cell. */
  private fromBorder(r: MoveResult, before: GameState): Map<number, number> {
    const inside = new Set(r.enclosed);
    const dist = new Map<number, number>();
    const { n } = before;
    const p = before.turn + 1;
    const around = (i: number): number[] => {
      const x = i % n;
      return [x > 0 ? i - 1 : -1, x < n - 1 ? i + 1 : -1, i - n, i + n < n * n ? i + n : -1].filter((j) => j >= 0);
    };
    let edge = r.enclosed.filter((i) => around(i).some((j) => !inside.has(j) && r.state.owner[j] === p));
    for (let d = 1; edge.length > 0; d++) {
      for (const i of edge) dist.set(i, d);
      edge = [...new Set(edge.flatMap(around))].filter((j) => inside.has(j) && !dist.has(j));
    }
    for (const i of r.enclosed) if (!dist.has(i)) dist.set(i, 1);
    return dist;
  }

  private move(e: MoveEvent): void {
    this.finish();
    const { before, result, player } = e;
    const s = result.state;
    this.state = s;
    this.clear(this.pulse);
    this.reveal(this.pulse, false);
    this.preview = null;
    this.hint.canvas.classList.remove('on');
    if (!this.stripMoving) this.stripAt = performance.now();
    this.stripMoving = true;

    const total = s.n * s.n;
    const gained = result.captured.length + result.enclosed.length;
    const actor = this.actors?.[player];
    const other = this.actors?.[player === 0 ? 1 : 0];
    const tempo = this.options.tempo;
    actor?.react('act', 520 / tempo);
    if (gained >= Math.max(5, total * 0.05)) this.later(480 / tempo, () => actor?.react('joy', 1300 / tempo));
    if (result.enclosed.length > Math.max(1, total * 0.01)) this.later(420 / tempo, () => other?.react('hurt', 1500 / tempo));

    if (this.options.still) {
      this.commit(s, result);
      this.flash(result);
      this.settled();
      return;
    }
    const plan = this.schedule(result, before);
    this.animateMove(e, plan);
    if (result.enclosed.length > 0) this.later(plan.enclosedAt / tempo, () => this.cutOff(result));
  }

  /** Redraws everything that a finished move changed for good. */
  protected commit(s: GameState, r: MoveResult): void {
    for (const cell of r.captured) this.wipeCell(this.ground, cell);
    for (const cell of r.enclosed) this.wipeCell(this.ground, cell);
    this.redrawLand(s);
  }

  /** The usual move: the territory takes the new colour, then the new cells change one by one. */
  protected animateMove(e: MoveEvent, plan: Schedule): void {
    const { before, result, player } = e;
    const color = this.color(e.color);
    const old = this.color(before.current[player]);
    // The old shape in the new colour at once; the old colour fades out above it.
    const recoloured: GameState = { ...before, current: result.state.current };
    this.redrawLand(recoloured);
    const { fx } = this;
    this.finish();
    const { canvas: shape, ctx } = (this.was ??= makeCanvas(this.width, this.height));
    this.clear(ctx);
    ctx.fillStyle = old;
    ctx.fill(this.owned(before, player));
    this.reveal(fx, true);
    this.play(plan.total, (ms) => {
      this.clear(fx);
      if (ms < 170) {
        fx.globalAlpha = 1 - ms / 170;
        fx.drawImage(shape, 0, 0);
        fx.globalAlpha = 1;
      }
      for (const c of plan.cells) {
        if (ms > c.at) this.drawCell(fx, c.cell, Math.min(1, (ms - c.at) / CELL_TIME), color, c.kind);
      }
    }, () => {
      this.commit(result.state, result);
      this.clear(fx);
      this.reveal(fx, false);
    });
  }

  /** Runs an animation; the previous one is finished at once. */
  protected play(total: number, draw: (ms: number) => void, end: () => void): void {
    this.finish();
    this.anim = { start: performance.now(), total, draw, end };
    this.wake();
  }

  /** Jumps to the end of the running animation. */
  protected finish(): void {
    const { anim } = this;
    if (!anim) return;
    this.anim = null;
    anim.end();
    this.settled();
  }

  private settled(): void {
    this.showPulse();
    if (this.state) this.showHint(this.state.turn);
    this.runEnd();
  }

  private runEnd(): void {
    const end = this.pendingEnd;
    this.pendingEnd = null;
    end?.();
  }

  /** Reduced motion: the new cells are outlined for a moment instead of a wave. */
  private flash(r: MoveResult): void {
    const cells = new Set([...r.captured, ...r.enclosed]);
    if (cells.size === 0) return;
    this.clear(this.fx);
    this.reveal(this.fx, true);
    this.fx.strokeStyle = this.bannerColors.fill;
    this.fx.lineWidth = Math.max(2, this.cell * 0.14);
    this.fx.stroke(this.path((i) => cells.has(i)));
    this.later(700, () => {
      if (this.anim) return;
      this.clear(this.fx);
      this.reveal(this.fx, false);
    });
  }

  /** Free tiles appear from the two corners towards the middle. */
  protected entrance(s: GameState): void {
    const { fx, n, cell } = this;
    const { canvas } = this.ground;
    canvas.classList.add('hidden');
    this.reveal(fx, true);
    this.play(620, (ms) => {
      canvas.classList.remove('hidden');
      this.clear(fx);
      const reach = (ms / 620) * (n + 2);
      for (let i = 0; i < n * n; i++) {
        if (s.owner[i] !== 0) continue;
        const x = i % n;
        const y = Math.floor(i / n);
        const d = Math.min(x + y, 2 * (n - 1) - x - y);
        if (d < reach - 2) continue;
        const k = Math.min(1, Math.max(0, (d - reach + 2) / 2));
        this.cover(fx, this.x(i), this.y(i), cell, k);
      }
    }, () => {
      canvas.classList.remove('hidden');
      this.clear(fx);
      this.reveal(fx, false);
    });
  }

  /** Hides a tile that has not been laid yet; k = 1 hides it all. */
  protected cover(ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, k: number): void {
    ctx.globalAlpha = k;
    ctx.fillStyle = this.bed;
    ctx.fillRect(x, y, cell, cell);
    ctx.globalAlpha = 1;
  }
  /** Colour of the bed under the tiles. */
  protected abstract readonly bed: string;

  /** Sparks and a "+12" over the part that was cut off. They outlive the move and hold nothing up. */
  private cutOff(r: MoveResult): void {
    const count = Math.min(46, 4 + r.enclosed.length * 2);
    for (let k = 0; k < count; k++) {
      const cell = r.enclosed[Math.floor((k / count) * r.enclosed.length)]!;
      this.spark(this.x(cell) + this.cell / 2, this.y(cell) + this.cell / 2);
    }
    const share = r.enclosed.length / (this.n * this.n);
    if (r.enclosed.length < 3) return this.wake(); // a tile or two: only a glint
    const mean = (f: (c: number) => number): number => r.enclosed.reduce((sum, c) => sum + f(c), 0) / r.enclosed.length;
    const size = this.width * (0.075 + 0.085 * Math.min(1, share / 0.07));
    this.banner = {
      picture: this.writing(`+${r.enclosed.length}`, size),
      x: mean((c) => this.x(c)) + this.cell / 2,
      y: mean((c) => this.y(c)) + this.cell / 2,
      size,
      start: performance.now(),
    };
    this.wake();
  }

  private writing(text: string, size: number): HTMLCanvasElement {
    const font = `${size}px 'Dela Gothic One', sans-serif`;
    this.sparks.font = font;
    const { canvas, ctx } = makeCanvas(this.sparks.measureText(text).width + size * 0.3, size * 1.4);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.2;
    ctx.strokeStyle = this.bannerColors.edge;
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2);
    ctx.fillStyle = this.bannerColors.fill;
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    return canvas;
  }

  /** The picture of a flying bit. */
  private bit(color: string): HTMLCanvasElement {
    let picture = this.bits.get(color);
    if (!picture) {
      const { canvas, ctx } = makeCanvas(BIT, BIT);
      ctx.translate(BIT / 2, BIT / 2);
      this.drawParticle(ctx, BIT_SIZE, color);
      this.bits.set(color, (picture = canvas));
    }
    return picture;
  }

  private spark(x: number, y: number, power = 1): void {
    const a = Math.random() * Math.PI * 2;
    const v = (0.3 + Math.random()) * this.width * 0.00032 * power;
    this.particles.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - this.width * 0.00022,
      born: performance.now() + Math.random() * 120,
      life: 650 + Math.random() * 500,
      size: Math.max(4 * this.dpr, this.width * 0.014) * (0.6 + Math.random() * 0.8),
      spin: (Math.random() - 0.5) * 0.012,
      color: this.particleColors[Math.floor(Math.random() * this.particleColors.length)]!,
    });
  }

  private celebrate(s: GameState, p: Player): void {
    if (this.options.still) return;
    const own: number[] = [];
    s.owner.forEach((o, i) => o === p + 1 && own.push(i));
    for (let k = 0; k < 60; k++) {
      this.later(k * 22, () => {
        const c = own[Math.floor(Math.random() * own.length)]!;
        this.spark(this.x(c) + this.cell / 2, this.y(c) + this.cell / 2, 1.4);
      });
    }
  }

  protected later(ms: number, run: () => void): void {
    this.timers.push(setTimeout(() => {
      run();
      this.wake();
    }, ms));
    if (this.timers.length > 200) this.timers.splice(0, 100);
  }

  // ---- Frames ----

  private wake(): void {
    if (this.raf === 0) this.raf = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    const { anim } = this;
    const passed = now - this.frameAt;
    this.frameAt = now;
    if (anim && passed < 200) this.lag += (passed - this.lag) * 0.06;
    if (this.lag > 22) this.slow = true;
    if (anim) {
      const ms = Math.max(0, now - anim.start) * this.options.tempo;
      if (ms >= anim.total) this.finish();
      else anim.draw(ms);
    }
    if (this.particles.length > 0 || this.banner) this.drawSparks(now);
    if (anim && this.slow) this.takeTurns(now);
    else {
      if (this.stripMoving) this.moveStrip(now);
      this.idle(now);
    }
    if ((!this.options.still && !this.resting) || this.anim || this.particles.length > 0 || this.banner || this.stripMoving) this.wake();
  };

  /** What lives by itself. */
  private idle(now: number): void {
    if (!this.resting && now - this.idleAt >= IDLE_TIME) {
      this.idleAt = now;
      for (const a of this.actors ?? []) a.frame(now);
      if (!this.options.still) this.breathe(now);
    }
  }

  /** While a wave runs on a slow screen, each frame has time for one more thing: a figure, the other one or the score. */
  private takeTurns(now: number): void {
    this.due = (this.due + 1) % 3;
    if (this.due < 2) this.actors?.[this.due as Player].frame(now);
    else if (this.stripMoving) this.moveStrip(now);
  }

  private drawSparks(now: number): void {
    const ctx = this.sparks;
    this.clear(ctx);
    this.reveal(ctx, true);
    this.particles = this.particles.filter((q) => now < q.born + q.life);
    const gravity = this.width * 0.0000009;
    for (const q of this.particles) {
      const t = now - q.born;
      if (t < 0) continue;
      const k = t / q.life;
      ctx.setTransform(1, 0, 0, 1, q.x + q.vx * t, q.y + q.vy * t + gravity * t * t);
      ctx.rotate(q.spin * t);
      ctx.globalAlpha = 1 - k * k;
      const side = (q.size * (1 - k * 0.4) * BIT) / BIT_SIZE;
      ctx.drawImage(this.bit(q.color), -side / 2, -side / 2, side, side);
    }
    ctx.globalAlpha = 1;
    const { banner } = this;
    if (banner) {
      const t = (now - banner.start) / 1250;
      if (t >= 1) this.banner = null;
      else {
        const grown = Math.min(1, 0.3 + t * 7) * (t < 0.14 ? 1.12 : 1);
        const size = banner.size * grown;
        const [w, h] = [banner.picture.width * grown, banner.picture.height * grown];
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const half = w / 2 - size * 0.05;
        const x = Math.max(half, Math.min(this.width - half, banner.x));
        const y = Math.max(size * 0.6, Math.min(this.height - size * 0.6, banner.y)) - t * this.height * 0.03;
        ctx.globalAlpha = t < 0.75 ? 1 : (1 - t) * 4;
        ctx.drawImage(banner.picture, x - w / 2, y - h / 2, w, h);
        ctx.globalAlpha = 1;
      }
    }
    if (this.particles.length === 0 && !this.banner) {
      this.clear(ctx);
      this.reveal(ctx, false);
    }
  }

  private moveStrip(now: number): void {
    const s = this.state;
    if (!s) return;
    const step = 1 - Math.exp(-Math.min(100, now - this.stripAt) / 95);
    this.stripAt = now;
    const total = s.n * s.n;
    let moving = false;
    for (const p of [0, 1] as const) {
      const to = s.score[p] / total;
      const d = to - this.shown[p];
      if (Math.abs(d) < 0.001 || this.options.still) this.shown[p] = to;
      else {
        this.shown[p] += d * step;
        moving = true;
      }
    }
    this.stripMoving = moving;
    this.paintStrip();
  }

  private paintStrip(): void {
    const s = this.state;
    if (!s || !this.layout) return;
    this.clear(this.strip);
    const { width, height } = this.strip.canvas;
    this.drawStrip(this.strip, width, height, this.layout.score.vertical, this.shown[0], this.shown[1], [this.color(s.current[0]), this.color(s.current[1])]);
  }
}
