// Everything on the game screen that is not drawn by the skin's View: names,
// numbers, whose turn it is, the palette, the draw for the first move and
// the result. It listens to the same events.

import { legalColors, winner, type GameState, type MoveResult, type Player } from '../core/engine.ts';
import type { GameRecord } from '../core/record.ts';
import type { MatchEvent } from '../game/match.ts';
import { figureOf } from '../skins/view.ts';
import { drawFigure, tonesOf } from '../actors/actor.ts';
import { REST } from '../actors/pose.ts';
import { mix } from '../skins/color.ts';
import { contrast } from '../skins/glyphs.ts';
import { makeCanvas, type Skin } from '../skins/skin.ts';
import type { Strings } from './i18n.ts';
import type { Layout } from './layout.ts';
import { h, place } from './dom.ts';
import { action, choice, line, soundIcon } from './widgets.ts';

export type SoundKind = 'music' | 'effects';
const SOUND_KINDS: readonly SoundKind[] = ['music', 'effects'];

export interface HudActions {
  menu(): void;
  sound(kind: SoundKind): void;
  again(): void;
  same(): void;
  home(): void;
  pace(p: 1 | 2 | 3 | 4): void;
  hold(): void;
}

const other = (p: Player): Player => (p === 0 ? 1 : 0);

export class Hud {
  readonly root = h('div.hud');
  private readonly info: [HTMLElement, HTMLElement];
  private readonly parts: { name: HTMLElement; score: HTMLElement; gain: HTMLElement; left: HTMLElement; status: HTMLElement; first: HTMLElement }[] = [];
  readonly palette = h('div.palette', { role: 'group' });
  readonly stones: HTMLButtonElement[] = [];
  readonly board = h('div.board-touch', { role: 'img' });
  readonly result = h('div.result', { hidden: true });
  readonly transport = h('div.transport', { hidden: true });
  private readonly lot = h('div.lot', { hidden: true });
  private readonly menuButton: HTMLButtonElement;
  private readonly soundButtons: HTMLButtonElement[];
  private audible = { music: true, effects: true };
  private state: GameState | null = null;
  private record: GameRecord | null = null;
  private layout: Layout | null = null;
  private turn: { player: Player; human: boolean } | null = null;
  private outcome: Player | 'draw' | null = null;
  private preview: { color: number; result: MoveResult } | null = null;
  private cursor: number | null = null;
  private icons = false;
  private touch = false;
  private refusal: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private skin: Skin,
    private t: Strings,
    private readonly actions: HudActions,
  ) {
    const block = (p: Player): HTMLElement => {
      const part = { name: h('div.name'), score: h('b.score'), gain: h('span.gain'), left: h('div.left'), status: h('div.status'), first: h('span.first') };
      this.parts[p] = part;
      return h(`div.info.p${p}`, null, h('div.who', null, part.name, part.first), h('div.count', null, part.score, part.gain), part.left, part.status);
    };
    this.info = [block(0), block(1)];
    this.menuButton = h('button.menu-button', { type: 'button', tabindex: -1, onclick: () => actions.menu() });
    this.menuButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M4 12h16M4 17.5h16"/></svg>';
    this.soundButtons = SOUND_KINDS.map((kind) => h('button.menu-button.sound-button', { type: 'button', tabindex: -1, onclick: () => actions.sound(kind) }));
    this.root.append(...this.info, this.palette, this.board, this.transport, this.result, this.lot, ...this.soundButtons, this.menuButton);
    this.setText(skin, t);
  }

  /** A new language or skin. */
  setText(skin: Skin, t: Strings): void {
    this.skin = skin;
    this.t = t;
    this.menuButton.setAttribute('aria-label', t.menu);
    this.menuButton.title = `${t.menu} (Esc)`;
    this.setSound(this.audible);
    this.board.setAttribute('aria-label', t.boardLabel);
    this.palette.setAttribute('aria-label', t.paletteLabel);
    if (this.outcome !== null) this.showResult();
    if (this.state) this.refresh();
  }

  setIcons(icons: boolean): void {
    this.icons = icons;
    this.paintStones();
  }

  /** Shows what is switched off. */
  setSound(audible: Record<SoundKind, boolean>): void {
    this.audible = audible;
    this.soundButtons.forEach((b, i) => {
      const kind = SOUND_KINDS[i]!;
      const on = audible[kind];
      b.innerHTML = soundIcon(kind, on);
      b.classList.toggle('off', !on);
      b.setAttribute('aria-label', this.t[kind]);
      b.setAttribute('aria-pressed', String(on));
      b.title = `${this.t[kind]}: ${on ? this.t.on : this.t.off} (${kind === 'music' ? 'M' : 'S'})`;
    });
  }

  /** Touch says "tap again" where a mouse needs no hint. */
  setTouch(touch: boolean): void {
    this.touch = touch;
  }

  place(l: Layout): void {
    this.layout = l;
    this.root.dataset.kind = l.kind;
    for (const p of [0, 1] as const) {
      place(this.info[p], l.info[p]);
      // Five lines, the score twice as big: the text shrinks where the block is low or narrow.
      const lines = l.kind === 'wide' ? 7.4 : 6.2;
      const size = Math.min(l.unit, l.info[p].h / lines, l.info[p].w / (l.kind === 'low' ? 6.4 : 8));
      this.info[p].style.fontSize = `${Math.max(9, size)}px`;
    }
    place(this.palette, l.palette);
    place(this.transport, l.palette);
    place(this.board, l.board);
    place(this.menuButton, l.menu);
    this.soundButtons.forEach((b, i) => place(b, l.sound[i]!));
    place(this.lot, l.board);
    // The result takes the palette's place: the final board stays in sight.
    // On a wide screen it may reach under the figures, so that the buttons keep to one line.
    const wide = l.kind === 'wide' ? Math.min(l.width * 0.9, l.palette.w * 1.45) : l.palette.w;
    place(this.result, { ...l.palette, x: l.palette.x + (l.palette.w - wide) / 2, w: wide });
    this.palette.style.gridTemplateColumns = `repeat(${l.palette.columns}, 1fr)`;
    this.paintStones();
  }

  handle(e: MatchEvent): void {
    switch (e.type) {
      case 'start':
        this.begin(e.state, e.record);
        break;
      case 'lot':
        this.showLot(e.first, e.drawn);
        break;
      case 'turn':
        this.lot.hidden = true;
        this.turn = { player: e.player, human: e.human };
        this.state = e.state;
        this.refresh();
        break;
      case 'preview':
        this.preview = e.preview;
        this.refresh();
        break;
      case 'move':
        this.preview = null;
        this.state = e.result.state;
        this.turn = null;
        this.refresh();
        break;
      case 'refused':
        this.shake(e.color);
        break;
      case 'end':
        this.turn = null;
        this.outcome = e.outcome;
        this.refresh();
        this.showResult();
        break;
    }
  }

  /** Shows a running game at once: after a change of skin or language. */
  show(state: GameState, record: GameRecord, turn: { player: Player; human: boolean } | null): void {
    this.begin(state, record);
    this.turn = turn;
    this.outcome = winner(state);
    this.refresh();
    if (this.outcome !== null) this.showResult();
  }

  setCursor(color: number | null): void {
    this.cursor = color;
    this.paintStones();
  }

  private begin(state: GameState, record: GameRecord): void {
    this.state = state;
    this.record = record;
    this.outcome = null;
    this.turn = null;
    this.preview = null;
    this.result.hidden = true;
    this.lot.hidden = true;
    const watching = record.sides.every((s) => s.kind === 'bot');
    this.transport.hidden = !watching;
    this.palette.hidden = watching;
    if (this.stones.length !== state.colors) {
      this.stones.length = 0;
      for (let c = 0; c < state.colors; c++) {
        this.stones.push(h('button.stone', { type: 'button', tabindex: -1, 'data-color': c }, h('canvas'), h('span.plus'), h('kbd', null, String(c + 1))));
      }
      this.palette.replaceChildren(...this.stones);
    }
    this.refresh();
  }

  /** Speed and pause for a game of two bots, in place of the palette nobody needs. */
  setTransport(pace: 1 | 2 | 3 | 4, held: boolean): void {
    const focused = this.transport.contains(document.activeElement);
    const speed = choice(this.t.speed, ([1, 2, 3, 4] as const).map((v) => ({ value: v, label: ['×½', '×1', '×2', '×4'][v - 1]! })), pace, (v) => this.actions.pace(v));
    speed.dataset.default = '';
    this.transport.replaceChildren(line(action(held ? this.t.go : this.t.stop, () => this.actions.hold(), held ? 'primary' : ''), speed));
    if (focused) speed.focus();
  }

  /** The only person of the game: "you", not a name. */
  private isYou(p: Player): boolean {
    const { sides } = this.record!;
    return sides[p].kind === 'human' && sides.filter((s) => s.kind === 'human').length === 1;
  }

  private name(p: Player): string {
    return this.isYou(p) ? this.t.you : this.t.names[figureOf(this.record!.sides[p], p)];
  }

  private refresh(): void {
    const { state: s, record, t } = this;
    if (!s || !record) return;
    const need = Math.floor((s.n * s.n) / 2) + 1;
    for (const p of [0, 1] as const) {
      const part = this.parts[p]!;
      const mine = this.turn?.player === p;
      const el = this.info[p];
      el.classList.toggle('active', mine);
      el.style.setProperty('--coat', this.skin.palette[s.current[p]]!);
      part.name.textContent = this.name(p);
      part.first.textContent = record.first !== p ? '' : this.isYou(p) ? t.youFirstMark : t.firstMark;
      part.score.textContent = String(s.score[p]);
      part.left.textContent = this.outcome === null ? t.left(Math.max(0, need - s.score[p])) : '';
      const gain = mine && this.preview ? this.preview.result.captured.length + this.preview.result.enclosed.length : null;
      part.gain.textContent = gain === null ? '' : t.gain(gain);
      let status = '';
      if (mine && !this.turn!.human) status = t.thinks;
      else if (mine && this.preview && this.preview.result.enclosed.length > 0) status = t.cut(this.preview.result.enclosed.length);
      else if (mine && this.preview && this.touch) status = t.tapAgain;
      else if (mine) status = record.sides[other(p)].kind === 'human' ? t.turn : t.yourTurn;
      part.status.textContent = status;
    }
    this.palette.classList.toggle('waiting', !this.turn?.human);
    this.paintStones();
  }

  private paintStones(): void {
    const { state: s, layout: l } = this;
    if (!s || !l || this.palette.hidden) return;
    const legal = legalColors(s);
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const rows = Math.ceil(s.colors / l.palette.columns);
    const gap = 4;
    const w = Math.min(l.palette.w / l.palette.columns - gap, 150);
    const hgt = Math.min(l.palette.h / rows - gap, w * 1.25);
    this.stones.forEach((b, c) => {
      const taken = s.current[0] === c ? 0 : s.current[1] === c ? 1 : null;
      const raised = this.preview?.color === c;
      const canvas = b.firstElementChild as HTMLCanvasElement;
      const key = [w, hgt, dpr, taken, raised, this.icons, this.skin.id].join();
      b.style.width = `${w}px`;
      b.style.height = `${hgt}px`;
      if (canvas.dataset.key !== key) {
        canvas.dataset.key = key;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(hgt * dpr);
        const ctx = canvas.getContext('2d')!;
        ctx.scale(dpr, dpr);
        this.skin.stone(ctx, w, hgt, c, { taken, raised, icon: this.icons });
      }
      b.classList.toggle('taken', !legal.includes(c));
      b.classList.toggle('cursor', this.cursor === c && !!this.turn?.human);
      b.classList.toggle('raised', raised);
      b.setAttribute('aria-label', this.t.colorLabel(c + 1));
      b.setAttribute('aria-disabled', String(!legal.includes(c)));
      const plus = b.children[1] as HTMLElement;
      plus.textContent = raised ? `+${this.preview!.result.captured.length + this.preview!.result.enclosed.length}` : '';
    });
  }

  private shake(color: number): void {
    const b = this.stones[color];
    if (!b) return;
    b.classList.remove('refused');
    void b.offsetWidth; // restarts the CSS animation
    b.classList.add('refused');
    const p = this.turn?.player;
    if (p === undefined) return;
    this.parts[p]!.status.textContent = this.t.taken;
    clearTimeout(this.refusal);
    this.refusal = setTimeout(() => this.refresh(), 1200);
  }

  private showLot(first: Player, drawn: boolean): void {
    const s = this.state!;
    const [a, b] = [0, 1].map((p) => this.skin.palette[s.current[p as Player]]!) as [string, string];
    const face = (p: Player): HTMLCanvasElement => {
      const { canvas, ctx } = makeCanvas(220, 220);
      const { ink, cream, gold } = this.skin;
      const pose = { ...REST, smile: 0.9, gazeX: 0 };
      const paint = this.skin.actorPaint();
      const tones = tonesOf(mix(this.skin.palette[s.current[p]]!, contrast(this.skin.palette[s.current[p]]!, ink, cream), 0.3), ink, cream, gold);
      const draw = (c: CanvasRenderingContext2D, size: number): void => drawFigure(c, size, figureOf(this.record!.sides[p], p), pose, 0, tones, paint, p === 1);
      if (paint.figure) paint.figure(ctx, 220, draw);
      else draw(ctx, 220);
      return canvas;
    };
    const token = h('div.token', { style: `--a:${a};--b:${b}` }, h('i.a', null, face(0)), h('i.b', null, face(1)));
    token.classList.add(first === 0 ? 'to-a' : 'to-b');
    token.classList.toggle('settled', !drawn);
    const verdict = this.isYou(first) ? this.t.youFirst : this.t.first(this.name(first));
    const caption = h('div.lot-text', null, drawn ? this.t.lot : verdict);
    this.lot.replaceChildren(token, caption);
    this.lot.hidden = false;
    if (drawn) setTimeout(() => (caption.textContent = verdict), 640);
  }

  private showResult(): void {
    const { outcome, record, t, state: s } = this;
    if (outcome === null || !record || !s) return;
    const humans = record.sides.filter((x) => x.kind === 'human').length;
    let text = t.draw;
    if (outcome !== 'draw') {
      if (humans === 1) text = record.sides[outcome].kind === 'human' ? t.youWon : t.youLost;
      else text = t.won(this.name(outcome));
    }
    const again = action(t.again, () => this.actions.again(), 'primary');
    again.dataset.default = '';
    this.result.replaceChildren(
      h('div.verdict', null, text, h('span', null, ` ${s.score[0]} : ${s.score[1]}`)),
      line(again, action(t.same, () => this.actions.same()), action(t.menu, () => this.actions.home())),
    );
    this.palette.hidden = true;
    this.transport.hidden = true;
    this.result.hidden = false;
    again.focus();
  }
}
