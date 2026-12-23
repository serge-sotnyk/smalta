// Plays notes in an audio context: the live one, or an offline one when the
// sound is being measured.

import { BAR, type Effect } from './score.ts';
import { glitter, pad, PAD_LOOP, PAD_MIDI, room, strike, thud } from './synth.ts';
import type { Voice } from './voices.ts';

/** Instruments are sampled at these notes; the ones between are shifted by half an octave at most. */
const SAMPLED = [38, 50, 62, 74, 86];

export class Band {
  readonly effects: GainNode;
  readonly music: GainNode;
  private readonly out: DynamicsCompressorNode;
  private readonly room: ConvolverNode;
  private readonly buffers = new Map<string, AudioBuffer>();

  constructor(private readonly ctx: BaseAudioContext) {
    // Many notes at once are held together instead of cracking.
    this.out = ctx.createDynamicsCompressor();
    this.out.threshold.value = -12;
    this.out.ratio.value = 6;
    this.out.attack.value = 0.004;
    this.out.release.value = 0.18;
    this.out.connect(ctx.destination);
    this.room = ctx.createConvolver();
    const answer = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.5), ctx.sampleRate);
    for (const ear of [0, 1]) answer.getChannelData(ear).set(room(ear, ctx.sampleRate).subarray(0, answer.length));
    this.room.buffer = answer;
    this.room.connect(this.out);
    this.effects = this.bus(0.14);
    this.music = this.bus(0.34);
  }

  private bus(wet: number): GainNode {
    const bus = this.ctx.createGain();
    const send = this.ctx.createGain();
    send.gain.value = wet;
    bus.connect(this.out);
    bus.connect(send);
    send.connect(this.room);
    return bus;
  }

  private buffer(key: string, make: (rate: number) => Float32Array): AudioBuffer {
    let b = this.buffers.get(key);
    if (!b) {
      const data = make(this.ctx.sampleRate);
      b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
      b.getChannelData(0).set(data);
      this.buffers.set(key, b);
    }
    return b;
  }

  /**
   * Computes the instruments ahead, one at a time between frames: together
   * they would hold a slow TV for a third of a second. A note that comes
   * earlier computes its own.
   */
  prepare(voice: Voice): void {
    const jobs: (() => void)[] = [62, 74, 50, 86, 38].map((m) => () => this.strikeBuffer(voice, m));
    jobs.push(() => this.padBuffer(voice), () => this.buffer('thud', thud), () => this.buffer('glitter', glitter));
    const next = (): void => {
      jobs.shift()?.();
      if (jobs.length > 0) setTimeout(next, 20);
    };
    setTimeout(next, 0);
  }

  private padBuffer(voice: Voice): AudioBuffer {
    return this.buffer(`${voice}-pad`, (rate) => pad(voice, rate));
  }

  private strikeBuffer(voice: Voice, midi: number): AudioBuffer {
    return this.buffer(`${voice}${midi}`, (rate) => strike(voice, midi, rate));
  }

  private start(buffer: AudioBuffer, when: number, gain: number, pan: number, bus: AudioNode, rate = 1): AudioBufferSourceNode {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    source.connect(g);
    if (pan !== 0 && typeof this.ctx.createStereoPanner === 'function') {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      p.connect(bus);
    } else g.connect(bus);
    source.start(when);
    return source;
  }

  note(voice: Voice, midi: number, when: number, gain: number, pan: number, bus: AudioNode): void {
    const base = SAMPLED.reduce((best, m) => (Math.abs(m - midi) < Math.abs(best - midi) ? m : best));
    this.start(this.strikeBuffer(voice, base), when, gain, pan, bus, Math.pow(2, (midi - base) / 12));
  }

  /** Returns the effect's own volume, to fade it out before its end. */
  effect(voice: Voice, e: Effect, when: number, pan: number, key: number, loud = 1): AudioParam {
    const all = this.ctx.createGain();
    all.gain.value = loud;
    all.connect(this.effects);
    for (const n of e.notes) this.note(voice, n.midi + key, when + n.at, n.gain, pan, all);
    if (e.thud) this.start(this.buffer('thud', thud), when + e.thud.at, e.thud.gain, pan, all);
    if (e.glitter) this.start(this.buffer('glitter', glitter), when + e.glitter.at, e.glitter.gain * 0.6, pan, all);
    return all.gain;
  }

  /** The chord in the background for two bars, swelling in and out over its neighbours. */
  pad(voice: Voice, notes: readonly number[], when: number): void {
    const { ctx } = this;
    const length = 2 * BAR;
    const swell = ctx.createGain();
    swell.gain.setValueAtTime(0.0001, when);
    swell.gain.linearRampToValueAtTime(0.13, when + 3);
    swell.gain.setValueAtTime(0.13, when + length - 0.5);
    swell.gain.linearRampToValueAtTime(0.0001, when + length + 3);
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 900;
    swell.connect(soft);
    soft.connect(this.music);
    notes.forEach((midi, i) => {
      const s = this.start(this.padBuffer(voice), when, i === 0 ? 0.9 : 0.62, (i - 1.5) * 0.4, swell, Math.pow(2, (midi - PAD_MIDI) / 12));
      s.loop = true;
      s.loopEnd = PAD_LOOP;
      s.stop(when + length + 3.1);
    });
  }
}
