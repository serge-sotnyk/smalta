// The tile colours of each skin. Chosen by search, not by eye: the smallest
// CIEDE2000 distance between any two is made as large as possible at once for
// normal vision, protanopia, deuteranopia and tritanopia. palettes.test.ts
// holds the result. A game with fewer colours uses the first ones, which are
// also the ones farthest apart.

import type { SkinId } from '../game/storage.ts';

export type Palette = readonly [string, string, string, string, string, string, string, string];

export const PALETTES: Record<SkinId, Palette> = {
  // crimson, ivory, cobalt, gold, emerald, plum, sky, amber
  smalta: ['#a32f2f', '#f3f0e5', '#4059b8', '#ffcb01', '#3a9f85', '#510e49', '#44d7fb', '#d17327'],
  // madder, bleached, indigo, weld, fern, walnut, azure, marigold
  stitch: ['#a8261e', '#fbfbf9', '#2455ab', '#f9cf00', '#449678', '#291b25', '#3bc3fb', '#d57014'],
  // poster red, white, blue, yellow, green, ink, aqua, orange
  paper: ['#db282a', '#f8f8f7', '#2b6db7', '#fee26c', '#49a77c', '#4f3755', '#45d6f7', '#f08700'],
};
