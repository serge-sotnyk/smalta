// What the bot worker does with one request.

import { BOTS } from '../core/bots.ts';
import type { GameState } from '../core/engine.ts';
import { mindOf, type BotLevel, type BotName } from '../core/levels.ts';
import { moveRng } from '../core/record.ts';

export interface BotRequest {
  id: number;
  state: GameState;
  level: BotLevel;
  seed: number;
  moves: number[];
}

export interface BotReply {
  id: number;
  color: number;
  /** false: a quick stand-in, the full answer follows. */
  final: boolean;
}

/** Bots that search ahead, and the quick bot that answers for them on a slow device. */
export const STAND_IN: Partial<Record<BotName, BotName>> = {
  lookahead: 'greedy',
  cutter: 'influence',
  influence3: 'influence',
  influence4: 'influence',
  influence5: 'influence',
  sprinter: 'influence',
};

/** Answers with the stand-in's move first (if it thinks for long), then with the real one. */
export function solve(r: BotRequest, reply: (r: BotReply) => void): void {
  const rng = moveRng(r);
  const name = mindOf(r.level, r.state.n, rng);
  const quick = STAND_IN[name];
  if (quick) reply({ id: r.id, color: BOTS[quick](r.state, moveRng(r)), final: false });
  reply({ id: r.id, color: BOTS[name](r.state, rng), final: true });
}
