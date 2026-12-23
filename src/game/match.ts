// One game in progress: whose turn it is, what may be done now, the bots'
// timing. It knows nothing about the screen: everything that happens is
// reported as an event, and skins, the score, sound and storage listen.

import { applyMove, legalColors, winner, type GameState, type MoveResult, type Player } from '../core/engine.ts';
import { openingState, replay, type BotLevel, type GameRecord } from '../core/record.ts';

export type Outcome = Player | 'draw';

export type MatchEvent =
  /** The board is set. `resumed`: a saved game goes on, there is no draw for the first move. */
  | { type: 'start'; state: GameState; record: GameRecord; resumed: boolean }
  /** The draw for the first move is being shown. */
  | { type: 'lot'; first: Player }
  | { type: 'turn'; player: Player; state: GameState; human: boolean }
  /** What a colour would capture, for the player to move; null: nothing is being looked at. */
  | { type: 'preview'; player: Player; preview: { color: number; result: MoveResult } | null }
  | { type: 'move'; player: Player; color: number; before: GameState; result: MoveResult; human: boolean }
  /** The player to move pressed a colour that is taken. */
  | { type: 'refused'; color: number }
  | { type: 'end'; outcome: Outcome; state: GameState };

export type MatchListener = (event: MatchEvent) => void;

export interface BotPlayer {
  choose(state: GameState, level: BotLevel, rng: { seed: number; moves: number[] }): Promise<number>;
  cancel(): void;
}

export interface MatchTiming {
  /** How long the draw for the first move is shown, ms. */
  lot: number;
  /** A bot's move is shown no earlier than this after the previous move, ms. */
  botPause: number;
  /** Presses this soon after the turn passes to a person are ignored: they were meant for the turn before, ms. */
  settle: number;
}

export const TIMING: MatchTiming = { lot: 1300, botPause: 800, settle: 220 };

export class Match {
  state: GameState;
  readonly record: GameRecord;
  private listeners: MatchListener[] = [];
  private phase: 'idle' | 'lot' | 'human' | 'bot' | 'over' = 'idle';
  private paused = false;
  private ready: number | null = null; // the bot's colour, waiting for the pause to end
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private lastMoveAt = -Infinity;
  private turnAt = -Infinity;
  private previewed: number | null = null;
  private readonly resumed: boolean;

  constructor(
    record: GameRecord,
    private readonly bots: BotPlayer,
    readonly timing: MatchTiming = { ...TIMING },
    private readonly now: () => number = () => performance.now(),
  ) {
    this.record = { ...record, moves: [...record.moves] };
    this.resumed = record.moves.length > 0;
    this.state = replay(this.record);
  }

  on(listener: MatchListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(event: MatchEvent): void {
    for (const l of [...this.listeners]) l(event);
  }

  private after(ms: number, run: () => void): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, Math.max(0, ms));
    this.timers.add(timer);
  }

  start(): void {
    this.emit({ type: 'start', state: this.state, record: this.record, resumed: this.resumed });
    if (this.resumed) return this.nextTurn();
    this.phase = 'lot';
    this.emit({ type: 'lot', first: this.record.first });
    this.after(this.timing.lot, () => this.nextTurn());
  }

  /** A person may choose a colour now. */
  get humanTurn(): boolean {
    return this.phase === 'human' && !this.paused;
  }

  get over(): boolean {
    return this.phase === 'over';
  }

  get outcome(): Outcome | null {
    return winner(this.state);
  }

  isHuman(p: Player): boolean {
    return this.record.sides[p].kind === 'human';
  }

  legal(color: number): boolean {
    return color < this.state.colors && legalColors(this.state).includes(color);
  }

  /**
   * A person's move. Returns false when nothing happened: it is not their
   * turn, or the colour is taken. Presses out of turn are dropped, not kept.
   */
  play(color: number): boolean {
    if (!this.humanTurn || this.now() - this.turnAt < this.timing.settle) return false;
    if (!this.legal(color)) {
      this.emit({ type: 'refused', color });
      return false;
    }
    this.apply(color);
    return true;
  }

  /** Shows what a colour would capture; null hides it. Ignored out of turn. */
  preview(color: number | null): void {
    const wanted = color !== null && this.humanTurn && this.legal(color) ? color : null;
    if (wanted === this.previewed) return;
    this.previewed = wanted;
    this.emit({
      type: 'preview',
      player: this.state.turn,
      preview: wanted === null ? null : { color: wanted, result: applyMove(this.state, wanted) },
    });
  }

  get previewColor(): number | null {
    return this.previewed;
  }

  /** While the menu is open bots do not move (they may go on thinking). */
  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.preview(null);
    else if (this.ready !== null) {
      const color = this.ready;
      this.ready = null;
      this.after(200, () => this.botMove(color));
    }
  }

  destroy(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    this.bots.cancel();
    this.listeners = [];
    this.phase = 'idle';
  }

  private apply(color: number): void {
    this.preview(null);
    const before = this.state;
    const human = this.phase === 'human';
    const result = applyMove(before, color);
    this.state = result.state;
    this.record.moves.push(color);
    this.lastMoveAt = this.now();
    this.phase = 'idle';
    this.emit({ type: 'move', player: before.turn, color, before, result, human });
    this.nextTurn();
  }

  private nextTurn(): void {
    const outcome = winner(this.state);
    if (outcome !== null) {
      this.phase = 'over';
      this.emit({ type: 'end', outcome, state: this.state });
      return;
    }
    const player = this.state.turn;
    const side = this.record.sides[player];
    this.turnAt = this.now();
    this.phase = side.kind === 'human' ? 'human' : 'bot';
    this.emit({ type: 'turn', player, state: this.state, human: side.kind === 'human' });
    if (side.kind === 'human') return;
    const { seed, moves } = this.record;
    const turn = moves.length;
    void this.bots.choose(this.state, side.level, { seed, moves: [...moves] }).then((color) => {
      if (this.phase !== 'bot' || this.record.moves.length !== turn) return; // the game was left meanwhile
      this.after(this.lastMoveAt + this.timing.botPause - this.now(), () => this.botMove(color));
    });
  }

  private botMove(color: number): void {
    if (this.phase !== 'bot') return;
    if (this.paused) this.ready = color;
    else this.apply(color);
  }
}

/** Plays a finished record's moves as events, for the skin lab: the same events a live game gives. */
export function eventsOf(record: GameRecord): MatchEvent[] {
  let state = openingState(record);
  const events: MatchEvent[] = [
    { type: 'start', state, record: { ...record, moves: [] }, resumed: false },
    { type: 'turn', player: state.turn, state, human: false },
  ];
  for (const color of record.moves) {
    const result = applyMove(state, color);
    events.push({ type: 'move', player: state.turn, color, before: state, result, human: false });
    state = result.state;
    const outcome = winner(state);
    if (outcome === null) events.push({ type: 'turn', player: state.turn, state, human: false });
    else events.push({ type: 'end', outcome, state });
  }
  return events;
}
