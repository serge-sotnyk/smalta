import { describe, expect, it } from 'vitest';
import { applyMove, winner } from '../core/engine.ts';
import { openingState, parseRecord, SIZES } from '../core/record.ts';
import { GAMES } from './games.ts';

describe('recorded games of the skin lab', () => {
  it.each(SIZES)('%i×%i is whole and shows cut-offs of both players', (n) => {
    const record = GAMES[n];
    expect(record.n).toBe(n);
    expect(parseRecord(record)).not.toBeNull();
    let state = openingState(record);
    const cuts = [0, 0];
    for (const color of record.moves) {
      const r = applyMove(state, color);
      if (r.enclosed.length > 0) cuts[state.turn]!++;
      state = r.state;
    }
    expect(winner(state)).not.toBeNull();
    expect(Math.min(...cuts)).toBeGreaterThan(0);
  });
});
