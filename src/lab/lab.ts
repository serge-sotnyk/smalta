// The skin lab: one recorded game played in all skins at once. Every sample
// is a whole small game screen, drawn by the same View and HUD as in the
// game, so what is seen here is what the player gets.

import { applyMove, winner, type GameState, type MoveResult } from '../core/engine.ts';
import { openingState, SIZES, type BoardSize, type GameRecord } from '../core/record.ts';
import type { MatchEvent } from '../game/match.ts';
import { loadSettings, saveSettings, SKIN_IDS } from '../game/storage.ts';
import { SKINS } from '../skins/index.ts';
import type { Skin } from '../skins/skin.ts';
import type { View } from '../skins/view.ts';
import { h } from '../ui/dom.ts';
import { Hud } from '../ui/hud.ts';
import { pickLanguage, STRINGS } from '../ui/i18n.ts';
import { computeLayout } from '../ui/layout.ts';
import { action, choice, line, navigate } from '../ui/widgets.ts';
import { GAMES } from './games.ts';

const TEXT = {
  uk: {
    title: 'Лабораторія скінів', size: 'Поле', speed: 'Швидкість', icons: 'Значки', on: 'Так', off: 'Ні',
    play: 'Грати', pause: 'Пауза', back: 'Крок назад', next: 'Крок уперед', restart: 'Спочатку',
    move: (i: number, n: number) => `Хід ${i} з ${n}`, choose: 'Грати з цим скіном',
  },
  en: {
    title: 'Skin lab', size: 'Board', speed: 'Speed', icons: 'Marks', on: 'On', off: 'Off',
    play: 'Play', pause: 'Pause', back: 'Step back', next: 'Step forward', restart: 'Restart',
    move: (i: number, n: number) => `Move ${i} of ${n}`, choose: 'Play with this skin',
  },
};

/** One move with its pause at speed ×1, ms. */
const BEAT = 1500;
/** The finished game stays this many beats before it starts again. */
const REST_BEATS = 4;

interface Sample {
  skin: Skin;
  root: HTMLElement;
  wall: HTMLCanvasElement;
  stage: HTMLElement;
  hud: Hud;
  view: View;
}

const nothing = (): void => undefined;
const icon = (path: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
const ICONS = {
  restart: icon('M5 5h3v14H5zM20 5v14L9 12z'),
  back: icon('M17 5v14L6 12z'),
  play: icon('M7 4v16l13-8z'),
  pause: icon('M6 5h4v14H6zM14 5h4v14h-4z'),
  next: icon('M7 5v14l11-7z'),
};

export class Lab {
  private readonly language = pickLanguage(loadSettings().language);
  private readonly t = TEXT[this.language];
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly bar = h('div.lab-bar');
  private readonly row = h('div.samples', { 'data-line': true });
  private readonly counter = h('span.counter', { 'aria-live': 'off' });
  private readonly track = h('div.track', null, h('i'));
  private toggle!: HTMLButtonElement;
  private samples: Sample[] = [];
  private record: GameRecord = GAMES[16];
  /** positions[i] is the board after i moves; steps[i] leads from it to the next one. */
  private positions: GameState[] = [];
  private steps: MoveResult[] = [];
  private at = 0;
  private playing = true;
  private speed = 1;
  private icons = false;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private readonly root: HTMLElement) {
    document.documentElement.lang = this.language;
    document.title = `Smalta: ${this.t.title}`;
    root.dataset.skin = 'smalta';
    root.append(this.bar, this.row);
    this.buildBar();
  }

  start(): void {
    this.samples = SKIN_IDS.map((id) => this.sample(SKINS[id]));
    this.load(16);
    this.resize();
    addEventListener('resize', () => this.resize());
    this.calm.addEventListener('change', () => this.options());
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (navigate(this.root, e.key)) e.preventDefault();
    });
    // Nobody watches a hidden page.
    document.addEventListener('visibilitychange', () => this.schedule());
    this.toggle.focus();
  }

  // ---- Controls ----

  private buildBar(): void {
    const { t } = this;
    const button = (label: string, svg: string, run: () => void): HTMLButtonElement => {
      const b = action('', run);
      b.classList.add('icon');
      b.setAttribute('aria-label', label);
      b.title = label;
      b.querySelector('.label')!.innerHTML = svg;
      return b;
    };
    this.toggle = button(t.pause, ICONS.pause, () => this.setPlaying(!this.playing));
    this.toggle.classList.add('primary');
    this.toggle.dataset.default = '';
    const yesNo = [{ value: true, label: t.on }, { value: false, label: t.off }];
    this.bar.append(
      h('h1', null, t.title),
      line(
        button(t.restart, ICONS.restart, () => this.jump(0)),
        button(t.back, ICONS.back, () => this.stepBy(-1)),
        this.toggle,
        button(t.next, ICONS.next, () => this.stepBy(1)),
      ),
      h('div.progress', null, this.counter, this.track),
      choice(t.size, SIZES.map((n) => ({ value: n, label: `${n}×${n}` })), 16 as BoardSize, (n) => this.load(n)),
      choice(t.speed, [0.5, 1, 2, 4].map((v) => ({ value: v, label: v === 0.5 ? '×½' : `×${v}` })), 1, (v) => {
        this.speed = v;
        this.options();
        this.schedule();
      }),
      choice(t.icons, yesNo, false, (v) => {
        this.icons = v;
        this.options();
      }),
    );
    const seek = (e: PointerEvent): void => {
      const r = this.track.getBoundingClientRect();
      this.jump(Math.round(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * this.steps.length));
    };
    this.track.addEventListener('pointerdown', (e) => {
      this.track.setPointerCapture(e.pointerId);
      seek(e);
    });
    this.track.addEventListener('pointermove', (e) => e.buttons > 0 && seek(e));
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.toggle.setAttribute('aria-label', playing ? this.t.pause : this.t.play);
    this.toggle.title = playing ? this.t.pause : this.t.play;
    this.toggle.querySelector('.label')!.innerHTML = playing ? ICONS.pause : ICONS.play;
    this.schedule(200);
  }

  /** A step by hand stops the playing. */
  private stepBy(dir: -1 | 1): void {
    this.setPlaying(false);
    if (dir > 0) this.forward();
    else if (this.at > 0) this.show(this.at - 1);
  }

  private jump(i: number): void {
    this.show(i);
    this.schedule();
  }

  // ---- Samples ----

  private sample(skin: Skin): Sample {
    const wall = h('canvas.wall');
    const stage = h('div.stage', { inert: true, 'aria-hidden': 'true' });
    const hud = new Hud(skin, STRINGS[this.language], { menu: nothing, sound: nothing, again: nothing, same: nothing, home: nothing, pace: nothing, hold: nothing });
    const name = STRINGS[this.language].skins[skin.id];
    const link = h('a.pick', {
      href: './', title: this.t.choose, 'data-nav': true,
      onclick: () => saveSettings({ ...loadSettings(), skin: skin.id }),
    }, name);
    const root = h('section.sample', { 'data-skin': skin.id, 'aria-label': name }, wall, stage, link);
    skin.palette.forEach((c, i) => root.style.setProperty(`--c${i}`, c));
    this.row.append(root);
    const view = skin.view(stage, { ...this.viewOptions(), wall });
    stage.append(hud.root);
    return { skin, root, wall, stage, hud, view };
  }

  private viewOptions() {
    return { icons: this.icons, still: this.calm.matches, tempo: Math.max(1, this.speed * 0.8) };
  }

  private options(): void {
    this.root.classList.toggle('calm', this.calm.matches);
    for (const s of this.samples) {
      s.view.setOptions(this.viewOptions());
      s.hud.setIcons(this.icons);
    }
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: hgt } = this.row;
    // All three side by side where they fit, otherwise one after another in a sliding row.
    const third = Math.floor((w - 2 * 8) / SKIN_IDS.length);
    const together = third >= 240 && hgt >= 400;
    const width = together ? third : Math.floor(w * 0.9);
    const height = Math.min(hgt, Math.max(together ? width * 1.9 : 0, 0) || hgt);
    this.root.classList.toggle('sliding', !together);
    const dpr = Math.min(devicePixelRatio || 1, 3);
    for (const s of this.samples) {
      const layout = computeLayout(width, height, this.record.colors);
      Object.assign(s.root.style, { width: `${width}px`, height: `${height}px`, fontSize: `${layout.unit}px` });
      s.root.dataset.kind = layout.kind;
      s.wall.width = Math.round(width * Math.min(dpr, 2));
      s.wall.height = Math.round(height * Math.min(dpr, 2));
      const ctx = s.wall.getContext('2d', { alpha: false })!;
      ctx.scale(Math.min(dpr, 2), Math.min(dpr, 2));
      s.skin.wall(ctx, width, height, 'game', layout);
      s.hud.place(layout);
      s.view.resize(layout, dpr);
    }
  }

  // ---- The recorded game ----

  private load(n: BoardSize): void {
    this.record = GAMES[n];
    this.positions = [openingState(this.record)];
    this.steps = this.record.moves.map((color) => {
      const step = applyMove(this.positions[this.positions.length - 1]!, color);
      this.positions.push(step.state);
      return step;
    });
    this.show(0);
    this.schedule();
  }

  /** The same event for every skin at the same moment. */
  private send(e: MatchEvent): void {
    const focused = document.activeElement as HTMLElement | null;
    for (const s of this.samples) {
      s.view.handle(e);
      s.hud.handle(e);
    }
    if (document.activeElement !== focused) focused?.focus(); // the result asks for the focus
  }

  private turnAt(i: number) {
    const state = this.positions[i]!;
    return winner(state) !== null ? null : { player: state.turn, human: this.record.sides[state.turn].kind === 'human' };
  }

  /** Jumps to the position after `i` moves without the way there. */
  private show(i: number): void {
    this.at = i;
    const state = this.positions[i]!;
    const outcome = winner(state);
    const focused = document.activeElement as HTMLElement | null;
    for (const s of this.samples) {
      s.view.show(state, this.record.sides, this.turnAt(i));
      s.hud.show(state, this.record, this.turnAt(i));
      if (outcome !== null) s.view.handle({ type: 'end', outcome, state });
    }
    if (document.activeElement !== focused) focused?.focus();
    this.count();
  }

  private forward(): void {
    const step = this.steps[this.at];
    if (!step) return;
    const before = this.positions[this.at]!;
    this.at++;
    this.send({ type: 'move', player: before.turn, color: this.record.moves[this.at - 1]!, before, result: step, human: true });
    const outcome = winner(step.state);
    const turn = this.turnAt(this.at);
    if (outcome !== null) this.send({ type: 'end', outcome, state: step.state });
    else if (turn) this.send({ type: 'turn', ...turn, state: step.state });
    this.count();
  }

  /** What the player would see with the colour under the cursor. */
  private preview(): void {
    const result = this.steps[this.at];
    const { turn } = this.positions[this.at]!;
    if (result && this.record.sides[turn].kind === 'human') this.send({ type: 'preview', player: turn, preview: { color: this.record.moves[this.at]!, result } });
  }

  private schedule(first = BEAT / this.speed): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    if (!this.playing || document.hidden) return;
    const beat = BEAT / this.speed;
    const over = this.at >= this.steps.length;
    if (!over) this.timers.push(setTimeout(() => this.preview(), first * 0.5));
    this.timers.push(setTimeout(() => {
      if (over) this.show(0);
      else this.forward();
      this.schedule();
    }, over ? beat * REST_BEATS : first));
  }

  private count(): void {
    this.counter.textContent = this.t.move(this.at, this.steps.length);
    (this.track.firstElementChild as HTMLElement).style.width = `${(this.at / Math.max(1, this.steps.length)) * 100}%`;
  }
}
