// Asks the bot worker for moves, and does not wait forever: levels that
// search ahead first send a quick move, which is played if the full answer
// is not there in time (a TV is many times slower than a computer).

import type { GameState } from '../core/engine.ts';
import type { BotLevel } from '../core/levels.ts';
import type { BotPlayer } from './match.ts';
import { solve, type BotReply, type BotRequest } from './bot-solve.ts';

/** How long the full answer may take, ms. */
export const PATIENCE = 1500;

export interface WorkerLike {
  onmessage: ((e: MessageEvent<BotReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage(r: BotRequest): void;
  terminate(): void;
}

const spawn = (): WorkerLike => new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' });

export class BotClient implements BotPlayer {
  private worker: WorkerLike | null = null;
  private id = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly create: () => WorkerLike = spawn,
    private readonly patience = PATIENCE,
  ) {}

  choose(state: GameState, level: BotLevel, { seed, moves }: { seed: number; moves: number[] }): Promise<number> {
    this.cancel();
    const request: BotRequest = { id: ++this.id, state, level, seed, moves };
    return new Promise((resolve) => {
      let quick: number | null = null;
      let late = false;
      const done = (color: number, stop: boolean): void => {
        clearTimeout(this.timer);
        this.timer = undefined;
        if (stop) this.drop(); // still busy with the full answer: nobody needs it any more
        resolve(color);
      };
      const here = (): void => solve(request, (r) => r.final && done(r.color, true));
      try {
        this.worker ??= this.create();
      } catch {
        return here(); // no workers: think on the page itself
      }
      this.worker.onmessage = ({ data }) => {
        if (data.id !== request.id) return;
        if (data.final) done(data.color, false);
        else if (late) done(data.color, true);
        else quick = data.color;
      };
      this.worker.onerror = () => {
        this.drop();
        here();
      };
      this.worker.postMessage(request);
      this.timer = setTimeout(() => {
        late = true;
        if (quick !== null) done(quick, true);
      }, this.patience);
    });
  }

  /** Forgets the current request. */
  cancel(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.drop();
  }

  private drop(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
