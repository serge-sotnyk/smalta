import { describe, expect, it } from 'vitest';
import { createRng } from '../core/engine.ts';
import { BAR, BEAT, capture, Composer, cutOff, drawn, lost, step, won, type Effect } from './score.ts';
import { pad, strike } from './synth.ts';

const length = (e: Effect): number => Math.max(...e.notes.map((n) => n.at));

describe('effects', () => {
  it('uses one pentatonic scale', () => {
    expect([0, 1, 2, 3, 4, 5].map(step)).toEqual([62, 64, 66, 69, 71, 74]);
    expect(step(-1)).toBe(59);
    expect(step(-5)).toBe(50);
  });

  it('makes a bigger capture longer, up to the length of the wave', () => {
    const sizes = [1, 3, 9, 27, 81].map((s) => capture(s, 256, 3, true));
    const counts = sizes.map((e) => e.notes.length);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts[0]).toBeLessThan(counts[4]!);
    for (const e of sizes) expect(length(e)).toBeLessThan(0.7);
  });

  it('climbs for one side and descends for the other', () => {
    const run = (rising: boolean): number[] => capture(8, 256, 3, rising).notes.map((n) => n.midi);
    expect(run(true)[5]).toBeGreaterThan(run(true)[0]!);
    expect(run(false)[5]).toBeLessThan(run(false)[0]!);
  });

  it('stays between a low hum and a whistle for every colour and size', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((c) => [0, 1, 5, 60, 500].flatMap((s) => [capture(s, 1024, c, true), capture(s, 1024, c, false)]));
    const midi = [...all, cutOff(40, 256, true), cutOff(40, 256, false), won(), lost(), drawn()].flatMap((e) => e.notes.map((n) => n.midi));
    expect(Math.min(...midi)).toBeGreaterThanOrEqual(36);
    expect(Math.max(...midi)).toBeLessThanOrEqual(98);
  });
});

describe('music', () => {
  const bars = (count: number, seed: number) => {
    const c = new Composer(createRng(seed));
    return Array.from({ length: count }, () => c.next());
  };

  it('changes the chord every second bar and stays inside the bar', () => {
    const list = bars(200, 1);
    list.forEach((b, i) => expect(b.pad !== null).toBe(i % 2 === 0));
    for (const n of list.flatMap((b) => b.notes)) {
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at).toBeLessThan(BAR);
    }
  });

  it('is calm: few notes, with silence between phrases, in a singing range', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const list = bars(Math.round(300 / BAR), seed); // five minutes
      const melody = list.map((b) => b.notes.filter((n) => n.midi >= 62));
      const notes = melody.flat();
      expect(notes.length / 5).toBeLessThan(45); // a minute
      expect(notes.length / 5).toBeGreaterThan(12);
      const silent = melody.filter((m) => m.length === 0).length / melody.length;
      expect(silent).toBeGreaterThan(0.25);
      expect(Math.max(...notes.map((n) => n.midi))).toBeLessThanOrEqual(96);
    }
  });

  it('does not repeat itself bar after bar', () => {
    const list = bars(80, 9).map((b) => b.notes.map((n) => `${Math.round(n.at / BEAT / 0.5)}:${n.midi}`).join(' ')).filter((s) => s.includes(' '));
    expect(new Set(list).size).toBeGreaterThan(list.length * 0.6);
  });
});

describe('instruments', () => {
  const RATE = 44100;
  /** The strongest frequency near the expected one, by correlation. */
  const pitch = (data: Float32Array, expected: number): number => {
    let best = 0;
    let at = 0;
    for (let cents = -60; cents <= 60; cents += 2) {
      const f = expected * Math.pow(2, cents / 1200);
      let re = 0;
      let im = 0;
      for (let i = 2000; i < 22000; i++) {
        re += data[i]! * Math.cos((2 * Math.PI * f * i) / RATE);
        im += data[i]! * Math.sin((2 * Math.PI * f * i) / RATE);
      }
      const power = re * re + im * im;
      if (power > best) [best, at] = [power, cents];
    }
    return at;
  };

  it.each(['glass', 'string', 'wood'] as const)('%s is in tune, does not clip and dies away', (voice) => {
    for (const [midi, f] of [[62, 293.665], [74, 587.33]] as const) {
      const data = strike(voice, midi, RATE);
      expect(Math.abs(pitch(data, f))).toBeLessThanOrEqual(8);
      const peak = (from: number, to: number): number => data.subarray(from, to).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      expect(peak(0, data.length)).toBeLessThanOrEqual(1);
      expect(peak(data.length - 200, data.length)).toBeLessThan(0.02);
    }
  });

  it('has a background loop without a click at the seam', () => {
    const data = pad('string', RATE);
    let biggest = 0;
    for (let i = 1; i < data.length; i++) biggest = Math.max(biggest, Math.abs(data[i]! - data[i - 1]!));
    expect(Math.abs(data[0]! - data[data.length - 1]!)).toBeLessThanOrEqual(biggest);
  });
});
