import { neighbours, type GameState, type Player } from '../core/engine.ts';

/** The group of free same-coloured tiles around `cell`, if it borders p's territory; null otherwise. */
export function reachableGroup(s: GameState, p: Player, cell: number): { color: number; cells: Set<number> } | null {
  if (cell < 0 || s.owner[cell] !== 0) return null;
  const near = neighbours(s.n);
  const color = s.cells[cell]!;
  const cells = new Set([cell]);
  let borders = false;
  for (const i of cells) {
    for (const j of near[i]!) {
      if (s.owner[j] === p + 1) borders = true;
      else if (s.owner[j] === 0 && s.cells[j] === color) cells.add(j);
    }
  }
  return borders ? { color, cells } : null;
}
