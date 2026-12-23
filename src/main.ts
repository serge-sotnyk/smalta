// Stage 1 placeholder: two bots play on a bare board.
import { applyMove, winner } from './core/engine.ts';
import { BOTS } from './core/bots.ts';
import { moveRng, openingState, type GameRecord } from './core/record.ts';

const record: GameRecord = { version: 1, seed: 1, n: 16, colors: 7, first: 0, sides: [{ kind: 'bot', level: 4 }, { kind: 'bot', level: 1 }], moves: [] };
const ctx = (document.getElementById('board') as HTMLCanvasElement).getContext('2d')!;
let state = openingState(record);
const timer = setInterval(() => {
  state.owner.forEach((owner, i) => {
    ctx.fillStyle = `hsl(${(owner ? state.current[owner - 1]! : state.cells[i]!) * 51} 70% ${owner ? 50 : 70}%)`;
    ctx.fillRect((i % 16) * 32, Math.floor(i / 16) * 32, owner ? 32 : 30, owner ? 32 : 30);
  });
  if (winner(state) !== null) return clearInterval(timer);
  const color = (state.turn === 0 ? BOTS.influence : BOTS.greedy)(state, moveRng(record));
  record.moves.push(color);
  state = applyMove(state, color).state;
}, 300);
