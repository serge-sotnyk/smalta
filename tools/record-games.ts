// Picks the recorded games for the skin lab (skins.html): `npx tsx tools/record-games.ts`
// prints the contents of GAMES in src/lab/games.ts. A good game for looking at
// skins is close, not long, and both players cut something off in it.

import { applyMove, winner } from '../src/core/engine.ts';
import { BOTS } from '../src/core/bots.ts';
import { moveRng, openingState, type BoardSize, type GameRecord } from '../src/core/record.ts';

const PLAYERS = [BOTS.influence, BOTS.cutter] as const;

function record(seed: number, n: BoardSize): { game: GameRecord; worth: number } {
  const game: GameRecord = { version: 1, seed, n, colors: 7, first: 0, sides: [{ kind: 'human' }, { kind: 'bot', level: 3 }], moves: [] };
  let s = openingState(game);
  const cut = [0, 0];
  while (winner(s) === null && game.moves.length < 300) {
    const color = PLAYERS[s.turn](s, moveRng(game));
    const r = applyMove(s, color);
    if (r.enclosed.length > n / 8) cut[s.turn]!++;
    game.moves.push(color);
    s = r.state;
  }
  const margin = Math.abs(s.score[0] - s.score[1]) / (n * n);
  return { game, worth: winner(s) === null ? -9 : Math.min(cut[0]!, 3) + Math.min(cut[1]!, 3) - margin * 8 };
}

for (const [n, tries] of [[8, 400], [16, 160], [32, 24]] as const) {
  let best = record(1, n);
  for (let seed = 2; seed <= tries; seed++) {
    const next = record(seed, n);
    if (next.worth > best.worth) best = next;
  }
  console.log(`  ${n}: game(${best.game.seed}, ${n}, '${best.game.moves.join('')}'),`);
}
