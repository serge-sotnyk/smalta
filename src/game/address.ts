// A board in the page's address: ?seed=123&n=16&colors=7. Anyone who opens
// it gets the same board; size and colours apply to that game only.

import { COLOR_COUNTS, SIZES, type BoardSize, type ColorCount } from '../core/record.ts';

export interface SharedBoard {
  seed: number;
  n?: BoardSize;
  colors?: ColorCount;
}

export function parseAddress(search: string): SharedBoard | null {
  const q = new URLSearchParams(search);
  const raw = q.get('seed');
  if (raw === null || !/^\d{1,10}$/.test(raw)) return null;
  const seed = Number(raw);
  if (seed > 0xffffffff) return null;
  const board: SharedBoard = { seed };
  const n = SIZES.find((v) => v === Number(q.get('n')));
  const colors = COLOR_COUNTS.find((v) => v === Number(q.get('colors')));
  if (n) board.n = n;
  if (colors) board.colors = colors;
  return board;
}

export function boardAddress(base: string, b: Required<SharedBoard>): string {
  const url = new URL(base);
  url.search = new URLSearchParams({ seed: String(b.seed), n: String(b.n), colors: String(b.colors) }).toString();
  url.hash = '';
  return url.href;
}

/** Six digits: easy to read out loud, and a million boards per size are enough. */
export const randomSeed = (): number => Math.floor(Math.random() * 1_000_000);
