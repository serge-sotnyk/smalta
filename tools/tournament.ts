// Plays the levels against each other: `npm run tournament`. About two minutes; half of the processor's cores work.
//
//   npm run tournament                 the whole table
//   npm run tournament -- 8 16         only these board sizes
//   npm run tournament -- 16 --games 40

import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { applyMove, createGame, createRng, randomCells, winner, type Player } from '../src/core/engine.ts';
import { LEVELS, opponent, type BotLevel } from '../src/core/levels.ts';

/** Boards `from`..`to` for one level against the one below; every board is played twice, with the sides swapped. */
interface Job {
  n: number;
  level: number;
  from: number;
  to: number;
}
interface Result {
  games: number;
  points: number;
  /** Games won by the player who moved first. */
  first: number;
  unfinished: number;
  moves: number;
  slowest: number;
}
const COLORS = 7;

export function duel({ n, level, from, to }: Job): Result {
  const r: Result = { games: 0, points: 0, first: 0, unfinished: 0, moves: 0, slowest: 0 };
  const [upper, lower] = [opponent(level as BotLevel), opponent((level - 1) as BotLevel)];
  for (let board = from; board < to; board++) {
    const cells = randomCells(n, COLORS, createRng(board * 7919 + n));
    for (const side of [0, 1] as Player[]) {
      const rng = createRng(board * 104729 + level * 1009 + side);
      let s = createGame(cells, n, COLORS);
      let m = 0;
      for (; winner(s) === null && m < 1000; m++) {
        const t = performance.now();
        const c = (s.turn === side ? upper : lower)(s, rng);
        if (s.turn === side) r.slowest = Math.max(r.slowest, performance.now() - t);
        s = applyMove(s, c).state;
      }
      const w = winner(s);
      r.games++;
      r.moves += m;
      if (w === null) r.unfinished++;
      r.points += w === side ? 1 : w === 'draw' || w === null ? 0.5 : 0;
      if (w === 0) r.first++;
    }
  }
  return r;
}

/** Games per pair of levels: enough to see a step that went wrong; the table in docs/decisions.md took twice as many. */
const GAMES: Record<number, number> = { 8: 1000, 16: 600, 32: 200 };
const CHUNK = 10; // boards at a time

async function main(args: string[]): Promise<void> {
  const at = args.indexOf('--games');
  const games = at >= 0 ? Number(args.splice(at, 2)[1]) : null;
  const sizes = args.length > 0 ? args.map(Number) : [8, 16, 32];
  const jobs: Job[] = [];
  for (const n of sizes) {
    const boards = Math.ceil((games ?? GAMES[n] ?? 100) / 2);
    for (let from = 0; from < boards; from += CHUNK) {
      for (let level = 1; level < LEVELS.length; level++) jobs.push({ n, level, from, to: Math.min(boards, from + CHUNK) });
    }
  }
  const table = new Map<string, Result>();
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() >> 1) }, () => new Promise<void>((resolve, reject) => {
    const child = fork(fileURLToPath(import.meta.url));
    let job: Job | undefined;
    const next = (): void => {
      job = jobs.shift();
      if (job) child.send(job);
      else child.disconnect();
    };
    child.on('message', (r: Result) => {
      const key = `${job!.n} ${job!.level}`;
      const sum = table.get(key);
      if (!sum) table.set(key, r);
      else {
        for (const k of ['games', 'points', 'first', 'unfinished', 'moves'] as const) sum[k] += r[k];
        sum.slowest = Math.max(sum.slowest, r.slowest);
      }
      next();
    });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`a player's process ended with ${code}`))));
    next();
  })));

  console.log(`Share of games each level wins against the one below it (${COLORS} colours, sides swapped)\n`);
  console.log(['board', 'games', ...LEVELS.slice(1), 'first', 'moves', 'slowest'].map((s) => s.padEnd(8)).join(''));
  for (const n of sizes) {
    const row = LEVELS.slice(1).map((_, i) => table.get(`${n} ${i + 1}`)!);
    const total = (k: 'games' | 'first' | 'moves'): number => row.reduce((sum, r) => sum + r[k], 0);
    const lost = row.reduce((sum, r) => sum + r.unfinished, 0);
    console.log([
      `${n}×${n}`, String(row[0]!.games), ...row.map((r) => `${Math.round((100 * r.points) / r.games)}%`),
      `${Math.round((100 * total('first')) / total('games'))}%`, (total('moves') / total('games')).toFixed(0), `${Math.max(...row.map((r) => r.slowest)).toFixed(0)} ms`,
    ].map((s) => s.padEnd(8)).join('') + (lost > 0 ? `${lost} unfinished` : ''));
  }
}

if (process.send) process.on('message', (job: Job) => process.send!(duel(job)));
else await main(process.argv.slice(2));
