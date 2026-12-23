import { expect, it } from 'vitest';
import { createGame } from '../core/engine.ts';
import { reachableGroup } from './reach.ts';

it('finds the whole group under a tile, only if it touches the territory', () => {
  const s = createGame(Uint8Array.from('0213023122131214', Number), 4, 5);
  expect(reachableGroup(s, 0, 13)).toEqual({ color: 2, cells: new Set([1, 5, 8, 9, 13]) });
  expect(reachableGroup(s, 0, 0)).toBeNull(); // own territory
  expect(reachableGroup(s, 0, 3)).toBeNull(); // far away
  expect(reachableGroup(s, 1, 14)).toEqual({ color: 1, cells: new Set([14, 10]) });
  expect(reachableGroup(s, 0, -1)).toBeNull();
});
