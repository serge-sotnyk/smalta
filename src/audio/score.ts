// What is played, as data: the notes of every effect and the background
// music, bar by bar. All of it is in one pentatonic scale, so an effect never
// clashes with the music under it, and every colour has a note of its own.

/** D4, the first note of the scale. */
const TONIC = 62;
const PENTATONIC = [0, 2, 4, 7, 9];

/** A step of the scale as a MIDI number; steps may be negative. */
export function step(degree: number): number {
  const octave = Math.floor(degree / PENTATONIC.length);
  return TONIC + octave * 12 + PENTATONIC[degree - octave * PENTATONIC.length]!;
}

export interface Note {
  /** Seconds from the start of the effect or bar. */
  at: number;
  midi: number;
  /** 0..1 */
  gain: number;
}

export interface Effect {
  notes: Note[];
  /** Seconds at which the noises start, with their loudness. */
  thud?: { at: number; gain: number };
  glitter?: { at: number; gain: number };
}

// ---- Effects ----

const note = (at: number, degree: number, gain: number): Note => ({ at, midi: step(degree), gain });

/** The colour under the cursor. */
export const chosen = (color: number): Effect => ({ notes: [note(0, color + 2, 0.26)] });

const ZIGZAG = [0, 2, 1, 3, 2, 4, 3, 5, 4, 6];

/**
 * A capture: the more tiles, the longer and fuller the run. It climbs for one
 * side and descends for the other, so the ear knows whose move it was.
 */
export function capture(size: number, total: number, color: number, rising: boolean): Effect {
  if (size === 0) return { notes: [note(0, color - 5, 0.3)], thud: { at: 0, gain: 0.35 } };
  const count = Math.min(ZIGZAG.length, 1 + Math.round(1.7 * Math.log2(size)));
  const gap = Math.min(0.062, 0.43 / count);
  const share = Math.min(1, size / (total * 0.08));
  const start = rising ? color : color + 4;
  const notes = ZIGZAG.slice(0, count).map((d, i) => note(i * gap, start + (rising ? d : -d), (0.34 + 0.2 * share) * (1 - 0.03 * i)));
  if (share > 0.6) notes.push(note(0, color - 10, 0.45), note(count * gap, rising ? start + 5 : start - 5, 0.4));
  return share > 0.35 ? { notes, thud: { at: 0, gain: 0.3 * share } } : { notes };
}

/** A part cut off: a celebration for the one who did it, a stumble for the person who lost it. */
export function cutOff(size: number, total: number, glad: boolean): Effect {
  const share = Math.min(1, size / (total * 0.07));
  if (!glad) {
    const down = [6, 5, 3, 2, 0, -2].slice(0, 3 + Math.round(3 * share));
    return { notes: down.map((d, i) => note(i * 0.085, d - 2, 0.36 - i * 0.02)), thud: { at: 0.02, gain: 0.3 + 0.4 * share } };
  }
  if (size < 3) return { notes: [note(0, 10, 0.3), note(0.07, 12, 0.34)] };
  const up = [0, 2, 4, 5, 7, 9, 10, 12].slice(0, 5 + Math.round(3 * share));
  const end = up.length * 0.045 + 0.05;
  const chord = [5, 7, 9, 12];
  return {
    notes: [
      ...up.map((d, i) => note(i * 0.045, d, 0.36)),
      ...chord.map((d, i) => note(end + i * 0.018, d, 0.3 + 0.1 * share)),
      note(end, -5, 0.4),
    ],
    glitter: { at: 0.08, gain: 0.25 + 0.35 * share },
    thud: { at: 0, gain: 0.35 * share },
  };
}

export const won = (): Effect => ({
  notes: [
    ...[0, 2, 3, 5].map((d, i) => note(i * 0.13, d, 0.42)),
    ...[5, 7, 8, 10].map((d, i) => note(0.62 + i * 0.13, d, 0.42)),
    ...[-5, 0, 5, 7, 8, 10, 12].map((d, i) => note(1.3 + i * 0.03, d, 0.36)),
    ...[13, 12, 15].map((d, i) => note(1.75 + i * 0.16, d, 0.22)),
  ],
  glitter: { at: 1.3, gain: 0.55 },
  thud: { at: 1.3, gain: 0.5 },
});

export const lost = (): Effect => ({
  notes: [note(0, 5, 0.4), note(0.24, 4, 0.38), note(0.48, 2, 0.36), note(0.86, 1, 0.34), note(1.3, -1, 0.34), note(1.32, -6, 0.4)],
});

export const drawn = (): Effect => ({
  notes: [note(0, 3, 0.36), note(0.2, 5, 0.36), note(0.4, 3, 0.36), note(0.6, 5, 0.36), note(0.95, 0, 0.36), note(0.97, 3, 0.34), note(0.99, 5, 0.34)],
});

/** The token spins and falls. */
export const lots = (): Effect => ({
  notes: [0, 0.09, 0.19, 0.31, 0.45].map((at, i) => note(at, 7 - (i % 2) * 2, 0.16 + i * 0.02)).concat(note(0.64, 5, 0.36), note(0.65, 0, 0.36)),
});

export const refused = (): Effect => ({ notes: [], thud: { at: 0, gain: 0.55 } });

export const MENU: Record<'move' | 'press' | 'back', Effect> = {
  move: { notes: [note(0, 7, 0.14)] },
  press: { notes: [note(0, 5, 0.26), note(0.05, 7, 0.22)] },
  back: { notes: [note(0, 5, 0.24), note(0.05, 3, 0.2)] },
};

// ---- Music ----

/** Seconds of one beat: slower than a resting pulse. */
export const BEAT = 0.96;
export const BAR = BEAT * 4;

interface Chord {
  /** Semitones above the tonic, D3 and up. */
  pad: readonly number[];
  bass: number;
  /** Steps of the scale (mod 5) that belong to it. */
  home: readonly number[];
}
const D: Chord = { pad: [0, 7, 14, 16], bass: 0, home: [0, 2, 3] };
const Bm: Chord = { pad: [-3, 4, 9, 14], bass: -3, home: [0, 2, 4] };
const G: Chord = { pad: [-7, 2, 9, 12], bass: -7, home: [0, 1, 4] };
const A: Chord = { pad: [-5, 2, 7, 14], bass: -5, home: [1, 3, 0] };
const Em: Chord = { pad: [2, 5, 9, 14], bass: 2, home: [1, 4, 0] };

const TURNS: readonly (readonly Chord[])[] = [
  [D, Bm, G, A],
  [Bm, G, D, A],
  [G, D, Em, Bm],
  [D, G, Bm, G],
  [Em, G, D, D],
];
const RHYTHMS: readonly (readonly number[])[] = [
  [0, 1.5, 2, 3],
  [0, 1, 2.5],
  [0.5, 1.5, 3],
  [0, 0.5, 1, 2.5],
  [1, 2, 3.5],
  [0, 2],
];

export interface Bar {
  /** Set on the bars where the chord changes: MIDI notes of the background, held for two bars. */
  pad: number[] | null;
  notes: Note[];
}

/**
 * Endless calm music. Short phrases with silence between them over slowly
 * changing chords; a phrase often comes back changed a little, which is what
 * makes it a tune and not random notes. Every couple of minutes the key moves.
 */
export class Composer {
  /** Semitones the whole piece is shifted by; effects follow it. */
  key = 0;
  private bar = 0;
  private turn = 0;
  private turns = 0;
  private at = 7;
  private phrase: { rhythm: readonly number[]; moves: number[] }[] = [];
  private left = 0;
  private silence = 2;

  constructor(private readonly rng: () => number = Math.random) {}

  private pick<T>(list: readonly T[]): T {
    return list[Math.floor(this.rng() * list.length)]!;
  }

  next(): Bar {
    const half = this.bar % 2;
    const chord = TURNS[this.turn]![Math.floor(this.bar / 2) % 4]!;
    if (this.bar % 8 === 0 && this.bar > 0) this.nextTurn();
    const now = this.bar % 8 === 0 ? TURNS[this.turn]![0]! : chord;
    this.bar++;
    const notes: Note[] = [];
    const base = TONIC - 12 + this.key;
    if (half === 0) notes.push({ at: 0, midi: base + now.bass, gain: 0.34 });
    else if (this.rng() < 0.5) notes.push({ at: 2 * BEAT, midi: base + now.bass + 7, gain: 0.22 });
    notes.push(...this.melody(now));
    return { pad: half === 0 ? now.pad.map((p) => base + p) : null, notes };
  }

  private nextTurn(): void {
    this.turns++;
    let next = this.turn;
    while (next === this.turn) next = Math.floor(this.rng() * TURNS.length);
    this.turn = next;
    if (this.turns % 4 === 0) {
      const moves = [-5, -2, 2, 5].filter((m) => Math.abs(this.key + m) <= 5);
      this.key += this.pick(moves);
    }
  }

  private melody(chord: Chord): Note[] {
    if (this.silence > 0) {
      this.silence--;
      if (this.silence === 0) this.newPhrase();
      return [];
    }
    const part = this.phrase[this.phrase.length - this.left]!;
    this.left--;
    if (this.left === 0) this.silence = 1 + Math.floor(this.rng() * 3);
    return part.rhythm.map((beat, i) => {
      this.at += part.moves[i]!;
      // Stay in a singing range and rest on the chord where the bar leans.
      if (this.at > 12) this.at -= 3;
      if (this.at < 3) this.at += 3;
      if (beat % 2 === 0) while (!chord.home.includes(((this.at % 5) + 5) % 5)) this.at--;
      const lean = beat === 0 ? 0.07 : 0;
      return { at: beat * BEAT + this.rng() * 0.02, midi: step(this.at) + this.key, gain: 0.2 + lean + this.rng() * 0.07 };
    });
  }

  private newPhrase(): void {
    if (this.phrase.length === 0 || this.rng() < 0.55) {
      this.phrase = Array.from({ length: 2 + Math.floor(this.rng() * 2) }, () => {
        const rhythm = this.pick(RHYTHMS);
        return { rhythm, moves: rhythm.map(() => this.pick([-2, -1, -1, 1, 1, 2, 3])) };
      });
    } else {
      // The same phrase again with another ending.
      const last = this.phrase[this.phrase.length - 1]!;
      this.phrase = [...this.phrase.slice(0, -1), { rhythm: last.rhythm, moves: last.rhythm.map(() => this.pick([-2, -1, 1, 2])) }];
    }
    this.left = this.phrase.length;
  }
}
