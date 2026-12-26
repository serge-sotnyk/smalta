import { describe, expect, it } from 'vitest';
import { applyMove, winner } from './engine.ts';
import { opponent } from './levels.ts';
import { continues, moveRng, openingState, parseRecord, replay, type GameRecord } from './record.ts';

function playOut(seed: number): GameRecord {
  const r: GameRecord = {
    version: 2,
    seed,
    n: 8,
    colors: 7,
    first: 1,
    sides: [{ kind: 'bot', level: 1 }, { kind: 'bot', level: 4 }],
    moves: [],
  };
  let s = openingState(r);
  while (winner(s) === null) {
    const side = r.sides[s.turn];
    const color = opponent(side.kind === 'bot' ? side.level : 0)(s, moveRng(r));
    s = applyMove(s, color).state;
    r.moves.push(color);
  }
  return r;
}

describe('game record', () => {
  it('replays to the same position, and the same seed plays the same game', () => {
    const r = playOut(42);
    expect(winner(replay(r))).not.toBeNull();
    expect(playOut(42)).toEqual(r);
    expect(playOut(43).moves).not.toEqual(r.moves);
  });

  it('survives being stored', () => {
    const r = playOut(7);
    expect(parseRecord(JSON.parse(JSON.stringify(r)))).toEqual(r);
  });

  it('reads a game of the time when there were six levels: the same animals go on', () => {
    const r = playOut(7);
    const old = { ...r, version: 1, sides: [{ kind: 'human' }, { kind: 'bot', level: 5 }] };
    expect(parseRecord(old)).toEqual({ ...r, sides: [{ kind: 'human' }, { kind: 'bot', level: 9 }] });
    expect(parseRecord({ ...old, sides: [{ kind: 'human' }, { kind: 'bot', level: 6 }] })).toBeNull();
  });

  it('knows a later point of the same game from another game', () => {
    const r = playOut(7);
    const earlier = { ...r, moves: r.moves.slice(0, 5) };
    expect(continues(r, r)).toBe(true);
    expect(continues(r, earlier)).toBe(true);
    expect(continues(earlier, r)).toBe(false);
    expect(continues(r, { ...earlier, seed: 8 })).toBe(false);
    expect(continues(r, { ...earlier, moves: [...earlier.moves.slice(0, 4), (earlier.moves[4]! + 1) % 7] })).toBe(false);
  });

  it('refuses damaged records', () => {
    const r = playOut(7);
    expect(parseRecord(null)).toBeNull();
    expect(parseRecord('x')).toBeNull();
    expect(parseRecord({ ...r, version: 3 })).toBeNull();
    expect(parseRecord({ ...r, n: 9 })).toBeNull();
    expect(parseRecord({ ...r, sides: [{ kind: 'bot', level: 10 }, { kind: 'human' }] })).toBeNull();
    expect(parseRecord({ ...r, moves: [99] })).toBeNull();
    expect(parseRecord({ ...r, moves: [...r.moves, ...r.moves] })).toBeNull();
  });
});
