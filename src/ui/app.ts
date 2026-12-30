// The page: the title screen, the game screen and the menus over it, input,
// and the wiring between the match, the skin, the HUD, sound and storage.

import { legalColors, type Player } from '../core/engine.ts';
import { LEVELS, type BotLevel } from '../core/levels.ts';
import { COLOR_COUNTS, continues, SIZES, type GameRecord, type Side } from '../core/record.ts';
import { Actor, tonesOf } from '../actors/actor.ts';
import { BOT_FIGURES, HUMAN_FIGURES, type FigureId } from '../actors/cast.ts';
import { Sound } from '../audio/sound.ts';
import { boardAddress, parseAddress, randomSeed, type SharedBoard } from '../game/address.ts';
import { BotClient } from '../game/bot-client.ts';
import { Match, TIMING, type MatchEvent } from '../game/match.ts';
import { reachableGroup } from '../game/reach.ts';
import { FIRST_MOVES, GAME_KEY, loadGame, loadSettings, MODES, saveGame, saveSettings, SKIN_IDS, VOLUMES, type Pace, type Settings } from '../game/storage.ts';
import { applyUpdate, canInstall, fullscreenAvailable, install, packaged, PUBLIC_SITE, startApp, television, toggleFullscreen, updateReady } from '../platform/app.ts';
import { SKINS } from '../skins/index.ts';
import type { Skin } from '../skins/skin.ts';
import type { View } from '../skins/view.ts';
import { h } from './dom.ts';
import { Hud, type SoundKind } from './hud.ts';
import { pickLanguage, STRINGS, type Strings } from './i18n.ts';
import { computeLayout, screenKind, type Insets, type Layout } from './layout.ts';
import { action, choice, line, navigable, navigate, toggle, volume } from './widgets.ts';

type Panel = 'home' | 'settings' | 'rules' | 'pause';
type Point = Pick<MouseEvent, 'clientX' | 'clientY'>;

/** Watching two bots: pause between moves and speed of the animations for each pace. */
const PACE: Record<Pace, { pause: number; tempo: number }> = {
  1: { pause: 1900, tempo: 1 },
  2: { pause: 1000, tempo: 1 },
  3: { pause: 520, tempo: 1.5 },
  4: { pause: 240, tempo: 3.2 },
};

const MOVE_KEYS = ['ArrowLeft', 'ArrowRight'];

export class App {
  private settings: Settings = loadSettings();
  private skin: Skin = SKINS[this.settings.skin];
  private t: Strings = STRINGS[pickLanguage(this.settings.language)];
  private readonly wall = h('canvas.wall');
  private readonly stage = h('div.stage', { hidden: true });
  private readonly panel = h('div.panel');
  private readonly hud: Hud;
  private readonly sound = new Sound();
  private readonly bots = new BotClient();
  private match: Match | null = null;
  private view: View | null = null;
  private stack: Panel[] = ['home'];
  private layout: Layout | null = null;
  private shared: SharedBoard | null = parseAddress(location.search);
  private held = false; // a game of two bots, stopped by the viewer
  private cursor = 0;
  private keys = television; // the last input was a key or a remote
  private lastPointer = 'mouse';
  private mouse: Point | null = null; // where the mouse rests; null: outside the page, or a finger was used last
  private tapped = false; // the preview comes from a tap on the board
  private homeActors: Actor[] = [];
  private homeRaf = 0;
  private guarded = false;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly insetProbe = h('div.insets');

  constructor(private readonly root: HTMLElement) {
    this.hud = new Hud(this.skin, this.t, {
      menu: () => this.open('pause'),
      sound: (kind) => {
        this.toggleSound(kind);
        this.sound.ui('press');
      },
      again: () => this.newGame(),
      same: () => this.newGame(this.match?.record),
      home: () => this.goHome(),
      pace: (p) => this.setPace(p),
      hold: () => this.toggleHold(),
    });
    this.stage.append(this.hud.root);
    root.append(this.wall, this.stage, this.panel, this.insetProbe);
    this.applySettings();
    this.listen();
    startApp(() => {
      const top = this.stack[this.stack.length - 1];
      if (top === 'home' || top === 'settings') this.render();
    });
  }

  start(): void {
    this.resize();
    this.render();
  }

  // ---- Settings ----

  private set<K extends keyof Settings>(key: K, value: Settings[K]): void {
    this.settings = { ...this.settings, [key]: value };
    saveSettings(this.settings);
    this.applySettings();
  }

  private applySettings(): void {
    const s = this.settings;
    const language = pickLanguage(s.language);
    const skin = SKINS[s.skin];
    const changed = this.skin !== skin || this.t !== STRINGS[language];
    this.t = STRINGS[language];
    this.skin = skin;
    document.documentElement.lang = language;
    document.title = language === 'uk' ? 'Смальта' : 'Smalta';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', skin.ground);
    document.documentElement.style.background = skin.ground;
    this.root.dataset.skin = s.skin;
    this.root.classList.toggle('tv', television);
    this.root.classList.toggle('calm', this.calm.matches);
    skin.palette.forEach((c, i) => this.root.style.setProperty(`--c${i}`, c));
    this.sound.configure({ effects: s.effects, music: s.music, voice: skin.voice });
    this.hud.setIcons(s.icons);
    this.hud.setSound({ music: s.music.on, effects: s.effects.on });
    this.view?.setOptions(this.viewOptions());
    if (changed) {
      this.hud.setText(skin, this.t);
      this.paintWall();
      if (this.match) this.mountView();
    }
  }

  /** The volume stays as it was for when it is switched on again. */
  private toggleSound(kind: SoundKind): void {
    const now = this.settings[kind];
    this.set(kind, { ...now, on: !now.on });
    if (this.stack.length > 0) this.render(document.activeElement?.getAttribute('aria-label') ?? undefined);
  }

  private viewOptions() {
    const watching = this.match?.record.sides.every((s) => s.kind === 'bot') ?? false;
    return { icons: this.settings.icons, still: this.calm.matches, tempo: watching ? PACE[this.settings.pace].tempo : 1, wall: this.wall };
  }

  // ---- The game ----

  private sides(): [Side, Side] {
    const { mode, level, watch } = this.settings;
    const bot = (l: BotLevel): Side => ({ kind: 'bot', level: l });
    if (mode === 'watch') return [bot(watch[0]), bot(watch[1])];
    return [{ kind: 'human' }, mode === 'two' ? { kind: 'human' } : bot(level)];
  }

  /** Who moves first; null: draw lots, anew every time, on the same board too. Only a person against a bot may choose. */
  private chosenFirst(sides: readonly [Side, Side]): Player | null {
    const { first } = this.settings;
    const me = sides.findIndex((s) => s.kind === 'human');
    if (first === 'lot' || sides.every((s) => s.kind === 'human') || me < 0) return null;
    return (first === 'me' ? me : 1 - me) as Player;
  }

  /** A new game with the last settings; `like`: on the same board, against the same opponent. */
  private newGame(like?: GameRecord): void {
    const { shared, settings: s } = this;
    const sides = like?.sides ?? this.sides();
    const chosen = this.chosenFirst(sides);
    const record: GameRecord = {
      version: 2,
      seed: like?.seed ?? shared?.seed ?? randomSeed(),
      n: like?.n ?? shared?.n ?? s.n,
      colors: like?.colors ?? shared?.colors ?? s.colors,
      first: chosen ?? (Math.random() < 0.5 ? 0 : 1),
      sides,
      moves: [],
    };
    if (!like && shared) {
      this.shared = null; // the address counts once
      history.replaceState(history.state, '', location.pathname + (television ? '?tv=1' : ''));
    }
    this.startMatch(record, chosen === null);
  }

  /** `drawn`: the first move was decided by lot, and the draw is worth showing. */
  private startMatch(record: GameRecord, drawn = true): void {
    this.match?.destroy();
    this.view?.destroy(); // otherwise it draws the last game once more for the new screen
    this.view = null;
    this.held = false;
    const watching = record.sides.every((x) => x.kind === 'bot');
    const timing = { ...TIMING, lot: drawn ? TIMING.lot : 800, botPause: watching ? PACE[this.settings.pace].pause : TIMING.botPause };
    const match = new Match(record, this.bots, timing, undefined, drawn);
    this.match = match;
    this.stack = [];
    this.render();
    this.stage.hidden = false;
    this.resize();
    this.mountView(false);
    this.hud.setTransport(this.settings.pace, false);
    match.on((e) => this.onEvent(e));
    match.start();
    this.sound.startMusic();
    if (watching && this.keys) this.hud.transport.querySelector<HTMLElement>('[data-default]')?.focus();
  }

  private onEvent(e: MatchEvent): void {
    this.view?.handle(e);
    this.hud.handle(e);
    const { match } = this;
    if (!match) return;
    const people = match.record.sides.map((s) => s.kind === 'human');
    this.sound.handle(e, people[0] === people[1] ? null : people[0] ? 0 : 1);
    if ((e.type === 'start' || e.type === 'move') && match.outcome === null) saveGame(match.record);
    if (e.type === 'end') {
      // Another tab may have saved a game of its own meanwhile: that one stays.
      const saved = loadGame();
      if (saved && continues(match.record, saved)) saveGame(null);
    }
    if (e.type === 'move') this.tapped = false;
    if (e.type === 'turn') {
      if (e.human) this.offerCursor(e.player);
      else this.hud.setCursor(null);
    }
  }

  /**
   * With keys or a remote the cursor waits on a colour that can be taken, its capture shown.
   * A mouse may be waiting over the next tile already: a new turn shows its capture without another movement.
   */
  private offerCursor(p: Player): void {
    const { match } = this;
    if (!match) return;
    if (!match.legal(this.cursor)) this.moveCursor(1, false);
    this.hud.setCursor(this.keys ? this.cursor : null);
    if (!this.keys && !this.mouse) return;
    const turn = match.record.moves.length;
    setTimeout(() => {
      // After the other player's move has been shown, unless something else happened meanwhile.
      if (this.match !== match || !match.humanTurn || match.state.turn !== p || match.record.moves.length !== turn) return;
      if (this.keys) match.preview(this.cursor);
      else if (this.mouse) match.preview(this.colorUnder(this.mouse));
    }, turn === 0 ? 100 : 650);
  }

  private moveCursor(dir: -1 | 1, preview = true): void {
    const { match } = this;
    if (!match) return;
    const legal = legalColors(match.state);
    const { colors } = match.state;
    do this.cursor = (this.cursor + dir + colors) % colors;
    while (!legal.includes(this.cursor));
    this.hud.setCursor(this.cursor);
    if (preview) match.preview(this.cursor);
  }

  private mountView(resume = true): void {
    const { match, layout } = this;
    if (!match || !layout) return;
    this.view?.destroy();
    this.view = this.skin.view(this.stage, this.viewOptions());
    this.stage.prepend(this.stage.lastElementChild!); // under the HUD
    this.view.rest(this.stack.length > 0);
    this.view.resize(layout, this.dpr());
    if (!resume) return;
    const { turn } = match;
    this.view.show(match.state, match.record.sides, turn);
    if (match.outcome !== null) this.view.handle({ type: 'end', outcome: match.outcome, state: match.state });
    this.hud.show(match.state, match.record, turn);
    this.hud.setTransport(this.settings.pace, this.held);
  }

  private setPace(p: Pace): void {
    this.set('pace', p);
    if (this.match) this.match.timing.botPause = PACE[p].pause;
  }

  private toggleHold(): void {
    this.held = !this.held;
    this.match?.setPaused(this.held);
    const inside = this.hud.transport.contains(document.activeElement);
    this.hud.setTransport(this.settings.pace, this.held);
    if (inside) this.hud.transport.querySelector<HTMLElement>('button[data-nav]')?.focus();
  }

  private goHome(): void {
    this.match?.destroy(); // an unfinished game is saved already
    this.match = null;
    this.view?.destroy();
    this.view = null;
    this.stage.hidden = true;
    this.sound.stopMusic();
    this.stack = ['home'];
    this.resize();
    this.render();
  }

  // ---- Menus ----

  private open(panel: Panel): void {
    if (panel === 'pause') {
      if (!this.match || this.stack.length > 0) return;
      this.match.setPaused(true);
    }
    this.sound.ui('press');
    this.stack.push(panel);
    this.render();
  }

  /** Esc, Back. Returns false when there is nothing to go back from. */
  private back(): boolean {
    if (this.stack.length === 0) {
      if (this.match?.over) this.goHome();
      else this.open('pause');
      return true;
    }
    if (this.stack.length === 1 && this.stack[0] === 'home') return false;
    this.sound.ui('back');
    this.stack.pop();
    if (this.stack.length === 0) this.closeMenus();
    this.render();
    return true;
  }

  private closeMenus(): void {
    const { match } = this;
    if (!match) return;
    match.setPaused(this.held);
    if (match.humanTurn) this.offerCursor(match.state.turn);
    if (match.over) requestAnimationFrame(() => this.hud.result.querySelector<HTMLElement>('[data-default]')?.focus());
  }

  private render(focusLabel?: string): void {
    const top = this.stack[this.stack.length - 1];
    cancelAnimationFrame(this.homeRaf);
    this.homeActors = [];
    this.root.dataset.screen = top ?? 'game';
    this.panel.className = `panel ${top ?? 'none'}`;
    this.panel.hidden = !top;
    this.panel.replaceChildren(...(top ? this.contents(top) : []));
    this.view?.rest(top !== undefined);
    this.guardHistory();
    if (!top) {
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    if (top === 'home') this.startHome();
    const items = navigable(this.panel);
    const start = items.find((el) => focusLabel !== undefined && el.getAttribute('aria-label') === focusLabel) ?? items.find((el) => 'default' in el.dataset) ?? items[0];
    start?.focus();
  }

  private contents(panel: Panel): HTMLElement[] {
    switch (panel) {
      case 'home':
        return this.homePanel();
      case 'settings':
        return this.settingsPanel();
      case 'rules':
        return this.rulesPanel();
      case 'pause':
        return this.pausePanel();
    }
  }

  private homePanel(): HTMLElement[] {
    const { t, settings: s } = this;
    const saved = loadGame();
    const figures = this.sides().map((side, p) => (side.kind === 'bot' ? BOT_FIGURES[side.level] : HUMAN_FIGURES[p]!));
    const alone = s.mode === 'bot';
    const title = h('canvas.title', { role: 'img', 'aria-label': t.title });
    const cast = h('div.cast', null, ...figures.map((id, p) => this.card(id, p as Player, alone && p === 0 ? t.you : t.names[id])));
    const levels = LEVELS.map((_, i) => ({ value: i as BotLevel, label: `${i + 1}. ${t.names[BOT_FIGURES[i as BotLevel]]}` }));
    const again = (label: string): void => this.render(label);
    const play = action(this.shared ? t.sharedBoard(this.shared.seed) : t.play, () => this.newGame(), 'primary play');
    const resume = saved && saved.moves.length > 0 && action(t.resume, () => this.startMatch(loadGame() ?? saved), 'primary play'); // it may have gone on in another tab
    (resume || play).dataset.default = '';
    if (resume) play.classList.remove('primary');
    const menu = h('div.menu', null,
      line(resume, play),
      choice(t.mode, MODES.map((m) => ({ value: m, label: t.modes[m] })), s.mode, (m) => { this.set('mode', m); again(t.mode); }),
      s.mode === 'bot' && choice(t.opponent, levels, s.level, (l) => { this.set('level', l); again(t.opponent); }, true),
      s.mode === 'bot' && choice(t.firstMove, FIRST_MOVES.map((f) => ({ value: f, label: t.firstMoves[f] })), s.first, (f) => this.set('first', f)),
      s.mode === 'watch' && choice(t.leftBot, levels, s.watch[0], (l) => { this.set('watch', [l, this.settings.watch[1]]); again(t.leftBot); }, true),
      s.mode === 'watch' && choice(t.rightBot, levels, s.watch[1], (l) => { this.set('watch', [this.settings.watch[0], l]); again(t.rightBot); }, true),
      choice(t.size, SIZES.map((n) => ({ value: n, label: `${n}×${n}` })), s.n, (n) => this.set('n', n)),
      line(action(t.settings, () => this.open('settings')), action(t.rules, () => this.open('rules'))),
    );
    return [title, cast, menu];
  }

  private card(id: FigureId, p: Player, name: string): HTMLElement {
    const { skin } = this;
    const tones = tonesOf(skin.palette[p === 0 ? 3 : 6]!, skin.ink, skin.cream, skin.gold);
    const actor = new Actor(id, p === 1, skin.actorPaint(), tones);
    actor.still = this.calm.matches;
    actor.setMood('ready');
    this.homeActors.push(actor);
    return h(`figure.p${p}`, null, actor.canvas, h('figcaption', null, h('b', null, name), h('span', null, this.t.about[id])));
  }

  private startHome(): void {
    const title = this.panel.querySelector<HTMLCanvasElement>('.title')!;
    const dpr = this.dpr();
    const paint = (): void => {
      const { clientWidth: w, clientHeight: hgt } = title;
      if (w === 0) return;
      title.width = Math.round(w * dpr);
      title.height = Math.round(hgt * dpr);
      const ctx = title.getContext('2d')!;
      ctx.scale(dpr, dpr);
      this.skin.title(ctx, w, hgt, this.t.title);
    };
    paint();
    for (const a of this.homeActors) a.resize(a.canvas.clientWidth, Math.min(dpr, 2));
    const tick = (now: number): void => {
      for (const a of this.homeActors) a.frame(now);
      this.homeRaf = requestAnimationFrame(tick);
    };
    if (!this.calm.matches) this.homeRaf = requestAnimationFrame(tick);
  }

  private settingsPanel(): HTMLElement[] {
    const { t, settings: s } = this;
    const yesNo = [{ value: true, label: t.on }, { value: false, label: t.off }];
    return [
      h('h2', null, t.settings),
      h('div.menu.columns', null,
        choice(t.skin, SKIN_IDS.map((id) => ({ value: id, label: t.skins[id] })), s.skin, (v) => { this.set('skin', v); this.render(this.t.skin); }),
        choice(t.icons, yesNo, s.icons, (v) => this.set('icons', v)),
        volume('effects', t.effects, VOLUMES, s.effects, (v) => { this.set('effects', v); this.sound.ui('press'); }),
        volume('music', t.music, VOLUMES, s.music, (v) => this.set('music', v)),
        choice(t.colors, COLOR_COUNTS.map((n) => ({ value: n, label: String(n) })), s.colors, (v) => this.set('colors', v)),
        choice(t.language, (['auto', 'uk', 'en'] as const).map((v) => ({ value: v, label: t.languages[v] })), s.language, (v) => { this.set('language', v); this.render(this.t.language); }),
        line(
          fullscreenAvailable() && action(t.fullscreen, () => void toggleFullscreen()),
          canInstall() && action(t.install, () => void install().then(() => this.render())),
          updateReady() && action(t.update, applyUpdate),
        ),
        line(action(t.back, () => this.back(), 'primary')),
      ),
    ];
  }

  private rulesPanel(): HTMLElement[] {
    const { t } = this;
    const back = action(t.back, () => this.back(), 'primary');
    return [
      h('h2', null, t.rules),
      h('ol.rule-list', null, ...t.rulesText.map((r) => h('li', null, r))),
      h('p.note', null, television ? t.rulesKeys : `${t.rulesTouch} ${t.rulesKeys}`),
      h('div.menu', null, line(back)),
    ];
  }

  private pausePanel(): HTMLElement[] {
    const { t, match } = this;
    if (!match) return [];
    const { seed, n, colors } = match.record;
    const resume = action(t.resume, () => this.back(), 'primary');
    resume.dataset.default = '';
    const share = action(t.share, () => {
      const url = boardAddress(packaged ? PUBLIC_SITE : location.href, { seed, n, colors });
      void this.share(url).then((copied) => {
        if (copied) share.querySelector('.label')!.textContent = t.shared;
      });
    });
    return [
      h('h2', null, t.pause),
      h('div.menu', null,
        resume,
        line(...(['music', 'effects'] as const).map((kind) => toggle(kind, t[kind], this.settings[kind].on, () => this.toggleSound(kind)))),
        line(action(t.newGame, () => this.newGame()), action(t.same, () => this.newGame(match.record))),
        line(action(t.settings, () => this.open('settings')), action(t.rules, () => this.open('rules'))),
        line(!television && share, action(t.toMenu, () => this.goHome())),
      ),
      h('p.note', null, `${t.board(seed)} · ${n}×${n} · ${colors}`),
    ];
  }

  private async share(url: string): Promise<boolean> {
    try {
      if (this.lastPointer === 'touch' && navigator.share) {
        await navigator.share({ url });
        return false;
      }
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      return false; // cancelled or not allowed
    }
  }

  // ---- Input ----

  private listen(): void {
    addEventListener('resize', () => this.resize());
    this.calm.addEventListener('change', () => this.applySettings());
    addEventListener('keydown', (e) => this.onKey(e));
    const press = (): void => this.sound.unlock();
    addEventListener('pointerdown', (e) => {
      this.lastPointer = e.pointerType;
      this.hud.setTouch(e.pointerType !== 'mouse');
      this.usePointer();
      press();
    }, true);
    const follow = (e: PointerEvent): void => {
      this.mouse = e.pointerType === 'mouse' ? { clientX: e.clientX, clientY: e.clientY } : null;
    };
    addEventListener('pointermove', follow, true);
    addEventListener('pointerdown', follow, true);
    document.documentElement.addEventListener('pointerleave', () => (this.mouse = null));
    addEventListener('pointerup', press, true);
    addEventListener('contextmenu', (e) => e.preventDefault());
    // A game played in another tab changes what "Continue" means here.
    addEventListener('storage', (e) => {
      if (e.key === GAME_KEY && this.stack[this.stack.length - 1] === 'home') this.render(document.activeElement?.getAttribute('aria-label') ?? undefined);
    });
    // A game of two bots waits for its viewer.
    document.addEventListener('visibilitychange', () => {
      const { match } = this;
      if (document.hidden) this.mouse = null; // it goes on to other windows unseen
      if (!match) return;
      match.setPaused(document.hidden || this.held || this.stack.length > 0);
      if (match.humanTurn) this.offerCursor(match.state.turn);
    });

    const { board, palette } = this.hud;
    board.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.usePointer();
      this.match?.preview(this.groupAt(e)?.color ?? null);
    });
    board.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.match?.preview(null));
    board.addEventListener('click', (e) => this.onBoard(e));

    const colorOf = (e: Event): number | null => {
      const stone = (e.target as Element).closest<HTMLElement>('.stone');
      return stone ? Number(stone.dataset.color) : null;
    };
    palette.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.usePointer();
      this.match?.preview(colorOf(e));
    });
    palette.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.match?.preview(null));
    palette.addEventListener('click', (e) => {
      const color = colorOf(e);
      if (color !== null) this.match?.play(color);
    });
    // A press on a menu control sounds, whatever it does.
    this.panel.addEventListener('click', () => this.sound.ui('move'));
    // The phone's Back button in a browser: close the menu or open it instead of leaving the page.
    addEventListener('popstate', () => {
      if (!this.guarded) return;
      this.guarded = false;
      this.back();
      this.guardHistory();
    });
  }

  private guardHistory(): void {
    const inside = !(this.stack.length === 1 && this.stack[0] === 'home');
    if (inside && !this.guarded) {
      this.guarded = true;
      history.pushState('inside', '');
    }
  }

  private usePointer(): void {
    if (!this.keys) return;
    this.keys = false;
    this.hud.setCursor(null);
  }

  /** The colour that the board or the palette offers at this point of the page. */
  private colorUnder(at: Point): number | null {
    const top = document.elementFromPoint(at.clientX, at.clientY);
    const stone = top?.closest<HTMLElement>('.stone');
    if (stone) return Number(stone.dataset.color);
    return top === this.hud.board ? (this.groupAt(at)?.color ?? null) : null;
  }

  private groupAt(e: Point) {
    const { match, view } = this;
    if (!match || !view || !match.humanTurn) return null;
    const group = reachableGroup(match.state, match.state.turn, view.cellAt(e.clientX, e.clientY));
    return group;
  }

  private onBoard(e: MouseEvent): void {
    const { match, view } = this;
    if (!match || !view || !match.humanTurn) return;
    const group = this.groupAt(e);
    if (this.lastPointer === 'mouse') {
      if (group) match.play(group.color);
      return;
    }
    // Touch: the first tap shows, the second one on the lit tiles moves, anywhere else hides.
    if (!group) {
      match.preview(null);
      this.tapped = false;
    } else if (this.tapped && match.previewColor === group.color) match.play(group.color);
    else if (match.legal(group.color)) {
      match.preview(group.color);
      this.tapped = true;
    } else {
      match.preview(null);
      match.play(group.color); // taken: says so
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    this.sound.unlock();
    if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') {
      if (!e.repeat && this.back()) e.preventDefault();
      return;
    }
    const { match } = this;
    // By the place on the keyboard: the letters there depend on the language.
    if (match && (e.code === 'KeyM' || e.code === 'KeyS')) {
      if (e.repeat) return;
      this.toggleSound(e.code === 'KeyM' ? 'music' : 'effects');
      return this.sound.ui('press');
    }
    if (this.stack.length > 0) return this.menuKey(this.panel, e);
    if (!match) return;
    if (!this.hud.result.hidden) return this.menuKey(this.hud.result, e);
    if (!this.hud.transport.hidden) return this.menuKey(this.hud.transport, e);
    if (/^[1-8]$/.test(e.key)) {
      if (!e.repeat && Number(e.key) <= match.state.colors) match.play(Number(e.key) - 1);
      return;
    }
    if (MOVE_KEYS.includes(e.key)) {
      e.preventDefault();
      if (!match.humanTurn) return;
      const first = !this.keys && match.previewColor === null;
      this.keys = true;
      // The first press only shows where the cursor is.
      if (first && match.legal(this.cursor)) {
        this.hud.setCursor(this.cursor);
        match.preview(this.cursor);
      } else {
        if (match.previewColor !== null) this.cursor = match.previewColor;
        this.moveCursor(e.key === 'ArrowLeft' ? -1 : 1);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat || !match.humanTurn) return;
      const chosen = match.previewColor;
      if (chosen !== null) {
        this.cursor = chosen;
        this.keys = true;
        match.play(chosen);
      } else {
        // Nothing is shown yet: show first, so that no move is made blindly.
        this.keys = true;
        if (!match.legal(this.cursor)) this.moveCursor(1);
        this.hud.setCursor(this.cursor);
        match.preview(this.cursor);
      }
    }
  }

  private menuKey(root: HTMLElement, e: KeyboardEvent): void {
    if (e.repeat && e.key === 'Enter') return e.preventDefault();
    this.keys = true;
    const before = document.activeElement;
    if (!navigate(root, e.key)) return;
    e.preventDefault();
    if (e.key !== 'Enter' && e.key !== ' ' && before !== document.activeElement) this.sound.ui('move');
  }

  // ---- Size ----

  private dpr(): number {
    return Math.min(devicePixelRatio || 1, 3);
  }

  private insets(): Insets {
    const s = getComputedStyle(this.insetProbe);
    const v = (side: string): number => parseFloat(s.getPropertyValue(`padding-${side}`)) || 0;
    return { top: v('top'), right: v('right'), bottom: v('bottom'), left: v('left') };
  }

  private resize(): void {
    const { innerWidth: w, innerHeight: hgt } = window;
    const insets = this.insets();
    this.root.dataset.kind = screenKind(w, hgt);
    this.layout = computeLayout(w, hgt, this.match?.state.colors ?? this.settings.colors, { tv: television, insets });
    document.documentElement.style.fontSize = `${this.layout.unit}px`;
    this.paintWall();
    this.hud.place(this.layout);
    this.view?.resize(this.layout, this.dpr());
    if (this.stack[this.stack.length - 1] === 'home') this.render(document.activeElement?.getAttribute('aria-label') ?? undefined);
  }

  private paintWall(): void {
    const { innerWidth: w, innerHeight: hgt } = window;
    const dpr = Math.min(this.dpr(), 2);
    this.wall.width = Math.round(w * dpr);
    this.wall.height = Math.round(hgt * dpr);
    const ctx = this.wall.getContext('2d', { alpha: false, willReadFrequently: true })!; // opaque: nothing behind it to mix with; by the processor: see `plainCanvas`
    ctx.scale(dpr, dpr);
    this.skin.wall(ctx, w, hgt, this.match ? 'game' : 'home', this.match ? this.layout : null);
  }
}
