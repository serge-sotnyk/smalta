// The sound of the game: listens to the match like a skin does, and keeps
// the music going. The audio context starts at the first press, as browsers
// require, and sleeps while the page is hidden.

import type { MatchEvent } from '../game/match.ts';
import { VOLUMES, type SoundSetting } from '../game/storage.ts';
import { Band } from './band.ts';
import { BAR, capture, chosen, Composer, cutOff, drawn, lost, lots, MENU, refused, won, type Effect } from './score.ts';
import type { Voice } from './voices.ts';

/** The ear hears loudness roughly as a power of the gain. */
const loudness = (s: SoundSetting): number => (s.on ? Math.pow(s.volume / VOLUMES, 1.7) : 0);
const EFFECTS_FULL = 0.95;
const MUSIC_FULL = 1.9; // measured: some 12 dB under the effects at the usual settings
/** A sound of the player on the left comes a little from the left. */
const SIDE = 0.35;

export class Sound {
  private ctx: AudioContext | null = null;
  private band: Band | null = null;
  private voice: Voice = 'glass';
  private effects: SoundSetting = { on: true, volume: VOLUMES };
  private music: SoundSetting = { on: true, volume: VOLUMES };
  private composer = new Composer();
  private wanted = false; // a game is on, so music should play if it is not switched off
  private timer: ReturnType<typeof setInterval> | undefined;
  private nextBar = 0;
  private fanfare: AudioParam | null = null;
  private lastMove = -Infinity;
  private lastTurn = -Infinity;
  private lastChosen = -Infinity;

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  configure(o: { effects: SoundSetting; music: SoundSetting; voice: Voice }): void {
    this.effects = o.effects;
    this.music = o.music;
    this.voice = o.voice;
    this.band?.prepare(o.voice);
    this.level();
    this.tend();
  }

  /** Call from a press: browsers allow sound only then. */
  unlock(): void {
    if (!this.ctx) {
      const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return;
      try {
        this.ctx = new Context({ latencyHint: 'interactive' });
      } catch {
        return; // no audio device
      }
      this.band = new Band(this.ctx);
      this.band.prepare(this.voice);
      this.band.effects.gain.value = loudness(this.effects) * EFFECTS_FULL;
      this.band.music.gain.value = 0;
      this.tend();
    }
    if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume();
  }

  startMusic(): void {
    this.wanted = true;
    this.level();
    this.tend();
  }

  /** The end of the last game is not heard in the next one. */
  private hush(): void {
    if (this.ctx) this.fanfare?.setTargetAtTime(0, this.ctx.currentTime, 0.06);
    this.fanfare = null;
  }

  stopMusic(): void {
    this.hush();
    this.wanted = false;
    this.level(0.5);
    this.tend();
  }

  /** Moves both volumes to where they should be; `slow` is the time the music takes, s. */
  private level(slow = 0.25): void {
    const { ctx, band } = this;
    if (!ctx || !band) return;
    const now = ctx.currentTime;
    band.effects.gain.setTargetAtTime(loudness(this.effects) * EFFECTS_FULL, now, 0.03);
    band.music.gain.cancelScheduledValues(now);
    band.music.gain.setTargetAtTime(this.wanted ? loudness(this.music) * MUSIC_FULL : 0, now, slow);
  }

  /** Keeps a bar or so written ahead while music is wanted. */
  private tend(): void {
    const on = this.wanted && this.music.on && this.ctx !== null;
    if (!on) {
      clearInterval(this.timer);
      this.timer = undefined;
      return;
    }
    if (this.timer !== undefined) return;
    this.nextBar = Math.max(this.nextBar, this.ctx!.currentTime + 0.3);
    const write = (): void => {
      const { ctx, band } = this;
      if (!ctx || !band || ctx.state !== 'running') return;
      if (this.nextBar < ctx.currentTime) this.nextBar = ctx.currentTime + 0.1; // the page slept
      while (this.nextBar < ctx.currentTime + 1.5) {
        const bar = this.composer.next();
        if (bar.pad) band.pad(this.voice, bar.pad, this.nextBar);
        for (const n of bar.notes) band.note(this.voice, n.midi, this.nextBar + n.at, n.gain, n.midi < 62 ? 0 : (n.midi - 74) * 0.025, band.music);
        this.nextBar += BAR;
      }
    };
    this.timer = setInterval(write, 400);
    write();
  }

  private play(e: Effect, delay = 0, pan = 0, loud = 1): AudioParam | null {
    const { ctx, band } = this;
    if (!ctx || !band || !this.effects.on || ctx.state === 'closed') return null;
    return band.effect(this.voice, e, ctx.currentTime + 0.005 + delay, pan, this.composer.key, loud);
  }

  ui(kind: 'move' | 'press' | 'back'): void {
    this.play(MENU[kind]);
  }

  /** `person`: the only human player, or null when there are two of them or none. */
  handle(e: MatchEvent, person: 0 | 1 | null): void {
    const now = performance.now();
    switch (e.type) {
      case 'start':
        this.hush();
        break;
      case 'lot':
        if (e.drawn) this.play(lots());
        break;
      case 'turn':
        this.lastTurn = now;
        break;
      case 'preview':
        // Silent right after a move: with a remote the first preview comes by itself.
        if (!e.preview || now - this.lastTurn < 750 || now - this.lastChosen < 70) break;
        this.lastChosen = now;
        this.play(chosen(e.preview.color), 0, e.player === 0 ? -SIDE : SIDE);
        break;
      case 'refused':
        this.play(refused());
        break;
      case 'move': {
        const { captured, enclosed, state } = e.result;
        const total = state.n * state.n;
        const pan = e.player === 0 ? -SIDE : SIDE;
        const mine = person === null ? e.player === 0 : e.player === person;
        const hurried = now - this.lastMove < 450; // two bots at full speed: half the notes
        this.lastMove = now;
        const run = capture(captured.length, total, e.color, mine);
        if (hurried) run.notes = run.notes.filter((_, i) => i % 2 === 0);
        this.play(run, 0, pan, hurried ? 0.7 : 1);
        if (enclosed.length > 0) this.play(cutOff(enclosed.length, total, person === null || mine), 0.3, pan * 0.6);
        break;
      }
      case 'end': {
        const result = e.outcome === 'draw' ? drawn() : person === null || e.outcome === person ? won() : lost();
        this.fanfare = this.play(result, 0.95);
        // The music makes room for it and comes back.
        const { ctx, band } = this;
        if (ctx && band && this.wanted) {
          const full = loudness(this.music) * MUSIC_FULL;
          band.music.gain.setTargetAtTime(full * 0.25, ctx.currentTime + 0.4, 0.3);
          band.music.gain.setTargetAtTime(full, ctx.currentTime + 4.5, 1.2);
        }
        break;
      }
      default:
        break;
    }
  }
}
