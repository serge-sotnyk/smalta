// Plays the bot levels against each other: `npm run tournament`.
//
//   npm run tournament                 the whole table (32×32 takes a few minutes)
//   npm run tournament -- 8 16         only these board sizes
//   npm run tournament -- 16 --games 40

import { pathToFileURL } from 'node:url';
import { applyMove, createGame, createRng, randomCells, winner, type Player } from '../src/core/engine.ts';
import { BOTS, type Bot } from '../src/core/bots.ts';

/** Every board is played twice, with the sides swapped. */
export function duel(a: Bot, b: Bot, o: { n: number; colors: number; boards: number; seed?: number }) {
  const rng = createRng(o.seed ?? 1);
  const r = { win: 0, loss: 0, draw: 0, unfinished: 0, moves: 0, slowest: 0 };
  for (let g = 0; g < o.boards; g++) {
    const cells = randomCells(o.n, o.colors, rng);
    for (const side of [0, 1] as Player[]) {
      let s = createGame(cells, o.n, o.colors);
      let m = 0;
      for (; winner(s) === null && m < 1000; m++) {
        const t = performance.now();
        const c = (s.turn === side ? a : b)(s, rng);
        if (s.turn === side) r.slowest = Math.max(r.slowest, performance.now() - t);
        s = applyMove(s, c).state;
      }
      r.moves += m;
      const w = winner(s);
      if (w === null) r.unfinished++;
      else if (w === 'draw') r.draw++;
      else if (w === side) r.win++;
      else r.loss++;
    }
  }
  return r;
}

/** Games per pair of levels, as measured for the table in docs/decisions.md. */
const GAMES: Record<number, number> = { 8: 400, 16: 300, 32: 30 };

function main(args: string[]): void {
  const at = args.indexOf('--games');
  const games = at >= 0 ? Number(args.splice(at, 2)[1]) : null;
  const sizes = args.length > 0 ? args.map(Number) : [8, 16, 32];
  const levels = Object.entries(BOTS) as [string, Bot][];
  console.log('Share of games each level wins against the one below it (7 colours, sides swapped)\n');
  console.log(['board', 'games', ...levels.slice(1).map(([name], i) => `${i + 2}>${i + 1} ${name}`), 'moves', 'slowest'].join('\t'));
  for (const n of sizes) {
    const count = games ?? GAMES[n] ?? 100;
    const row: string[] = [];
    let moves = 0;
    let slowest = 0;
    for (let i = 1; i < levels.length; i++) {
      const r = duel(levels[i]![1], levels[i - 1]![1], { n, colors: 7, boards: Math.ceil(count / 2) });
      const total = r.win + r.loss + r.draw + r.unfinished;
      row.push(`${Math.round((100 * r.win) / total)}%${r.unfinished > 0 ? ` (${r.unfinished} unfinished)` : ''}`.padEnd(levels[i]![0].length + 4));
      moves += r.moves / total / (levels.length - 1);
      slowest = Math.max(slowest, r.slowest);
    }
    console.log([`${n}×${n}`, count, ...row, moves.toFixed(0), `${slowest.toFixed(0)} ms`].join('\t'));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
