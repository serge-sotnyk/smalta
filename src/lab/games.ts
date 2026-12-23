// The games shown on skins.html, one for every board size. They were picked
// by tools/record-games.ts: close, not long, and both players cut parts of
// the board off, so every event a skin draws can be seen.

import type { BoardSize, GameRecord } from '../core/record.ts';

const game = (seed: number, n: BoardSize, moves: string): GameRecord => ({
  version: 1, seed, n, colors: 7, first: 0,
  sides: [{ kind: 'human' }, { kind: 'bot', level: 5 }],
  moves: [...moves].map(Number),
});

export const GAMES: Record<BoardSize, GameRecord> = {
  8: game(194, 8, '4612602635034052136024'),
  16: game(41, 16, '32453451361356153043640254214360136546302410'),
  32: game(19, 32, '5316324365025125103156054152412345342632563164254216045214352014653604503621430453254216'),
};
