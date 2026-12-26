import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legalColors, winner, type GameState } from '../core/engine.ts';
import type { BotLevel } from '../core/levels.ts';
import { parseRecord, replay, type GameRecord } from '../core/record.ts';
import { BotClient, type WorkerLike } from './bot-client.ts';
import { solve, type BotRequest } from './bot-solve.ts';
import { Match, TIMING, type BotPlayer, type MatchEvent } from './match.ts';

const record = (over: Partial<GameRecord> = {}): GameRecord => ({
  version: 2, seed: 5, n: 8, colors: 7, first: 0, sides: [{ kind: 'human' }, { kind: 'bot', level: 1 }], moves: [], ...over,
});
const firstLegal: BotPlayer = { choose: (s) => Promise.resolve(legalColors(s)[0]!), cancel: () => undefined };

const answerOf = (state: GameState, level: BotLevel, r: { seed: number; moves: number[] }): number => {
  let color = -1;
  solve({ id: 1, state, level, ...r }, (reply) => (color = reply.color));
  return color;
};

function watch(r: GameRecord, bots = firstLegal) {
  const match = new Match(r, bots, { ...TIMING }, () => Date.now());
  const events: MatchEvent[] = [];
  match.on((e) => events.push(e));
  match.start();
  return { match, events, types: () => events.map((e) => e.type) };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('match', () => {
  it('shows the draw, then lets the person who goes first move', async () => {
    const { match, types } = watch(record());
    expect(types()).toEqual(['start', 'lot']);
    expect(match.play(legalColors(match.state)[0]!)).toBe(false); // too early, and not remembered
    await vi.advanceTimersByTimeAsync(TIMING.lot + TIMING.settle + 1);
    expect(types()).toEqual(['start', 'lot', 'turn']);
    expect(match.humanTurn).toBe(true);
  });

  it('drops presses out of turn and shows the bot move after a pause', async () => {
    const { match, types } = watch(record());
    await vi.advanceTimersByTimeAsync(TIMING.lot + 500);
    expect(match.play(legalColors(match.state)[0]!)).toBe(true);
    const mine = match.record.moves.length;
    expect(match.play(legalColors(match.state)[1]!)).toBe(false);
    match.preview(legalColors(match.state)[1]!);
    expect(types()).not.toContain('preview');
    await vi.advanceTimersByTimeAsync(499);
    expect(match.record.moves.length).toBe(mine); // the spec asks for at least 0.5 s
    await vi.advanceTimersByTimeAsync(TIMING.botPause);
    expect(match.record.moves.length).toBe(mine + 1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(match.record.moves.length).toBe(mine + 1); // the dropped press did not come back
  });

  it('refuses taken colours', async () => {
    const { match, events } = watch(record());
    await vi.advanceTimersByTimeAsync(TIMING.lot + 500);
    expect(match.play(match.state.current[1])).toBe(false);
    expect(events[events.length - 1]).toEqual({ type: 'refused', color: match.state.current[1] });
  });

  it('holds the bot while paused', async () => {
    const { match } = watch(record({ first: 1 }));
    match.setPaused(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(match.record.moves.length).toBe(0);
    match.setPaused(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(match.record.moves.length).toBe(1);
  });

  it('says whose turn it is while paused too', async () => {
    const { match } = watch(record());
    expect(match.turn).toBeNull(); // the draw
    await vi.advanceTimersByTimeAsync(TIMING.lot + 500);
    match.setPaused(true);
    expect(match.humanTurn).toBe(false);
    expect(match.turn).toEqual({ player: 0, human: true });
  });

  it('goes on from a saved record without a new draw', async () => {
    const { match } = watch(record());
    await vi.advanceTimersByTimeAsync(TIMING.lot + 500);
    match.play(legalColors(match.state)[0]!);
    await vi.advanceTimersByTimeAsync(2000);
    const saved = parseRecord(JSON.parse(JSON.stringify(match.record)))!;
    const again = watch(saved);
    expect(again.types()).toEqual(['start', 'turn']);
    expect(again.match.state).toEqual(match.state);
  });

  it('says whether the first move was drawn by lot', () => {
    const lots = [true, false].map((drawn) => {
      const events: MatchEvent[] = [];
      const match = new Match(record({ first: 1 }), { choose: () => new Promise(() => undefined), cancel: () => undefined }, undefined, undefined, drawn);
      match.on((e) => events.push(e));
      match.start();
      match.destroy();
      return events.find((e) => e.type === 'lot');
    });
    expect(lots).toEqual([{ type: 'lot', first: 1, drawn: true }, { type: 'lot', first: 1, drawn: false }]);
  });

  it('two bots play to the end, and the record replays to the same position', async () => {
    const greedy: BotPlayer = { choose: (s, level, r) => Promise.resolve(answerOf(s, level, r)), cancel: () => undefined };
    const { match, events } = watch(record({ sides: [{ kind: 'bot', level: 1 }, { kind: 'bot', level: 0 }] }), greedy);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(match.over).toBe(true);
    expect(replay(match.record)).toEqual(match.state);
    expect(winner(match.state)).toBe(match.outcome);
    expect(events.filter((e) => e.type === 'move')).toHaveLength(match.record.moves.length);
    expect(events[events.length - 1]!.type).toBe('end');
  });
});

describe('bot client', () => {
  const state = replay(record());
  const answer = (level: BotLevel): number => answerOf(state, level, { seed: 5, moves: [] });

  /** A worker that sends the quick move at once and the full one after `ms`. */
  function slow(ms: number) {
    const log = { created: 0, terminated: 0 };
    const create = (): WorkerLike => {
      log.created++;
      const w: WorkerLike = {
        onmessage: null,
        onerror: null,
        postMessage: (r: BotRequest) =>
          solve(r, (reply) => setTimeout(() => w.onmessage?.({ data: reply } as MessageEvent), reply.final ? ms : 1)),
        terminate: () => log.terminated++,
      };
      return w;
    };
    return { create, log };
  }

  it('waits for the full answer when it comes in time', async () => {
    const { create, log } = slow(1000);
    const choice = new BotClient(create).choose(state, 9, { seed: 5, moves: [] });
    await vi.advanceTimersByTimeAsync(1001);
    expect(await choice).toBe(answer(9));
    expect(log.terminated).toBe(0);
  });

  it('plays the quick move when the full answer is late, and stops the search', async () => {
    const { create, log } = slow(60_000);
    const client = new BotClient(create);
    let color: number | null = null;
    void client.choose(state, 9, { seed: 5, moves: [] }).then((c) => (color = c));
    await vi.advanceTimersByTimeAsync(1499);
    expect(color).toBeNull();
    await vi.advanceTimersByTimeAsync(2);
    expect(legalColors(state)).toContain(color);
    expect(log.terminated).toBe(1);
    void client.choose(state, 0, { seed: 5, moves: [] });
    expect(log.created).toBe(2);
  });

  it('thinks on the page when there are no workers', async () => {
    const client = new BotClient(() => {
      throw new Error('no workers');
    });
    expect(await client.choose(state, 0, { seed: 5, moves: [] })).toBe(answer(0));
  });
});
