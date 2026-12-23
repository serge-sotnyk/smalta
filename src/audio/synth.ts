// The instruments as samples computed at start: a note while playing is then
// one buffer and one gain, which a TV can afford a dozen at a time.

import type { Voice } from './voices.ts';

/** A small generator for noise, so the same instrument always sounds the same. */
function noise(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = Math.imul(a ^ (a >>> 15), 0x2c1b3c6d) + 0x6d2b79f5;
    a ^= a >>> 13;
    return ((a >>> 0) / 4294967296) * 2 - 1;
  };
}

interface Partial {
  ratio: number;
  amp: number;
  /** Seconds to fall by 60 dB at A4; lower notes ring longer. */
  ring: number;
}

const GLASS: Partial[] = [
  { ratio: 1, amp: 1, ring: 2.1 },
  { ratio: 2.003, amp: 0.2, ring: 1.4 },
  { ratio: 2.76, amp: 0.3, ring: 1 },
  { ratio: 5.4, amp: 0.13, ring: 0.45 },
  { ratio: 8.93, amp: 0.05, ring: 0.2 },
];
const WOOD: Partial[] = [
  { ratio: 1, amp: 1, ring: 0.95 },
  { ratio: 3.93, amp: 0.26, ring: 0.28 },
  { ratio: 9.2, amp: 0.1, ring: 0.09 },
];

function struck(partials: readonly Partial[], knock: number, freq: number, rate: number): Float32Array {
  const longer = Math.sqrt(440 / freq);
  const data = new Float32Array(Math.ceil(rate * Math.min(2.6, partials[0]!.ring * longer)));
  for (const { ratio, amp, ring } of partials) {
    const f = freq * ratio;
    if (f > rate * 0.45) continue;
    const w = (2 * Math.PI * f) / rate;
    const fall = Math.exp(-6.9 / (ring * longer * rate));
    let a = amp;
    for (let i = 0; i < data.length; i++) {
      data[i]! += Math.sin(w * i) * a;
      a *= fall;
    }
  }
  // The touch itself: a few milliseconds of soft noise.
  const next = noise(7);
  let low = 0;
  for (let i = 0; i < rate * 0.012; i++) {
    low += (next() - low) * 0.35;
    data[i]! += low * knock * (1 - i / (rate * 0.012));
  }
  return data;
}

/** A plucked string (Karplus and Strong): a loop of noise that softens on every turn. */
function plucked(freq: number, rate: number): Float32Array {
  const data = new Float32Array(Math.ceil(rate * Math.min(2.2, 1.5 * Math.sqrt(440 / freq))));
  const period = rate / freq - 0.5; // the averaging below delays by half a sample
  const whole = Math.floor(period);
  const part = period - whole;
  const next = noise(23);
  const loop = new Float32Array(whole + 2);
  // A finger, not a plectrum: the noise is smoothed before it starts to run.
  let low = 0;
  for (let i = 0; i < loop.length; i++) {
    low += (next() - low) * 0.42;
    loop[i] = low;
  }
  const mean = loop.reduce((s, v) => s + v, 0) / loop.length;
  const keep = Math.pow(0.001, 1 / (freq * 1.15 * Math.sqrt(440 / freq)));
  for (let i = 0; i < data.length; i++) {
    if (i < loop.length) data[i] = loop[i]! - mean;
    else {
      const a = data[i - whole]! * (1 - part) + data[i - whole - 1]! * part;
      const b = data[i - whole - 1]! * (1 - part) + (data[i - whole - 2] ?? 0) * part;
      data[i] = (a + b) * 0.5 * keep;
    }
  }
  return data;
}

/** Fades the first and the last moments and brings the note to the common loudness. */
function finish(data: Float32Array, freq: number, rate: number): Float32Array {
  // Low notes start softer: a steep start of a slow wave is heard as a click.
  const attack = Math.floor(rate * Math.max(0.0015, Math.min(0.007, 0.7 / freq)));
  const release = Math.floor(rate * 0.12);
  let peak = 0;
  let sum = 0;
  const heard = Math.min(data.length, Math.floor(rate * 0.25));
  for (let i = 0; i < data.length; i++) {
    if (i < attack) data[i]! *= i / attack;
    if (i > data.length - release) data[i]! *= (data.length - i) / release;
    peak = Math.max(peak, Math.abs(data[i]!));
    if (i < heard) sum += data[i]! * data[i]!;
  }
  const loud = Math.sqrt(sum / heard);
  const gain = Math.min(0.2 / loud, 0.95 / peak);
  for (let i = 0; i < data.length; i++) data[i]! *= gain;
  return data;
}

export const midiToFreq = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

/** One note of an instrument, mono. */
export function strike(voice: Voice, midi: number, rate: number): Float32Array {
  const f = midiToFreq(midi);
  const data = voice === 'glass' ? struck(GLASS, 0.12, f, rate) : voice === 'wood' ? struck(WOOD, 0.5, f, rate) : plucked(f, rate);
  return finish(data, f, rate);
}

/** Seconds of the pad's loop. */
export const PAD_LOOP = 4;
/** The note the pad's loop is made at: A3. */
export const PAD_MIDI = 57;

/** Harmonics of the quiet background chord of each skin: rubbed glass, bowed strings, a wooden flute. */
const PAD: Record<Voice, readonly number[]> = {
  glass: [1, 0.12, 0.2, 0.03],
  string: [1, 0.5, 0.32, 0.2, 0.12, 0.08],
  wood: [1, 0.08, 0.26, 0.02, 0.09],
};

/**
 * A long tone without a seam: every component makes a whole number of turns
 * in the loop. Neighbours a turn or two apart beat slowly, which makes it alive.
 */
export function pad(voice: Voice, rate: number): Float32Array {
  const data = new Float32Array(rate * PAD_LOOP);
  const turns = Math.round(midiToFreq(PAD_MIDI) * PAD_LOOP);
  PAD[voice].forEach((amp, h) => {
    for (const [shift, share, phase] of [[0, 0.5, 0], [1, 0.3, 1.9], [-2, 0.2, 4.1]] as const) {
      const w = (2 * Math.PI * (turns * (h + 1) + shift * (h + 1))) / data.length;
      for (let i = 0; i < data.length; i++) data[i]! += Math.sin(w * i + phase + h) * amp * share * 0.3;
    }
  });
  return data;
}

/** The answer of a small room, for one ear. */
export function room(ear: number, rate: number): Float32Array {
  const data = new Float32Array(Math.floor(rate * 1.5));
  const next = noise(101 + ear * 37);
  let low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / data.length;
    low += (next() - low) * (0.5 - 0.38 * t); // the tail is darker
    data[i] = low * Math.pow(1 - t, 3.2);
  }
  return data;
}

/** A breath of high noise for the glitter of a cut-off. */
export function glitter(rate: number): Float32Array {
  const data = new Float32Array(Math.floor(rate * 0.7));
  const next = noise(5);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / data.length;
    const v = next();
    data[i] = (v - last) * 0.3 * Math.min(1, t * 9) * Math.pow(1 - t, 2.5) * (0.55 + 0.45 * Math.sin(t * 130));
    last = v;
  }
  return data;
}

/** A soft low knock. */
export function thud(rate: number): Float32Array {
  const data = new Float32Array(Math.floor(rate * 0.28));
  let phase = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (62 + 95 * Math.exp(-t * 38))) / rate;
    data[i] = Math.sin(phase) * Math.exp(-t * 17) * 0.8;
  }
  return data;
}
