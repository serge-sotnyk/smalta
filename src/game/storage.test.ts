import { describe, expect, it } from 'vitest';
import { boardAddress, parseAddress } from './address.ts';
import { DEFAULTS, parseSettings } from './storage.ts';

describe('settings', () => {
  it('start from the defaults: 16×16, 7 colours, the greedy bot', () => {
    expect(parseSettings(null)).toEqual(DEFAULTS);
    expect(DEFAULTS).toMatchObject({ mode: 'bot', level: 1, n: 16, colors: 7 });
  });

  it('keep the good fields of a damaged record', () => {
    const s = parseSettings({ version: 2, n: 32, colors: 12, level: 10, first: 'nobody', skin: 'paper', music: { on: false, volume: 99 }, watch: [5] });
    expect(s).toEqual({ ...DEFAULTS, n: 32, skin: 'paper', music: { on: false, volume: DEFAULTS.music.volume }, watch: [5, DEFAULTS.watch[1]] });
  });
});

describe('settings of the time of six levels', () => {
  it('keep the same animals', () => {
    expect(parseSettings({ level: 2, watch: [5, 0] })).toEqual({ ...DEFAULTS, level: 3, watch: [9, 0] });
    expect(parseSettings({ level: 6 }).level).toBe(DEFAULTS.level);
    const now = parseSettings({ level: 2 });
    expect(parseSettings(JSON.parse(JSON.stringify(now)))).toEqual(now);
  });
});

describe('address', () => {
  it('carries a board there and back', () => {
    const url = boardAddress('https://example.org/smalta/?x=1#y', { seed: 42, n: 32, colors: 8 });
    expect(url).toBe('https://example.org/smalta/?seed=42&n=32&colors=8');
    expect(parseAddress(new URL(url).search)).toEqual({ seed: 42, n: 32, colors: 8 });
  });

  it('ignores what makes no sense', () => {
    expect(parseAddress('')).toBeNull();
    expect(parseAddress('?seed=abc')).toBeNull();
    expect(parseAddress('?seed=99999999999')).toBeNull();
    expect(parseAddress('?seed=5&n=9&colors=3')).toEqual({ seed: 5 });
  });
});
