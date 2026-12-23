export type Player = 0 | 1;

export interface GameState {
  readonly n: number; // the board is n × n, cells are indexed y * n + x
  readonly colors: number; // 6..8
  readonly cells: Uint8Array; // the colour each cell was dealt; territory is drawn in current[owner]
  readonly owner: Uint8Array; // 0 free, 1 player 0, 2 player 1
  readonly current: readonly [number, number]; // colour of each territory
  readonly score: readonly [number, number];
  readonly turn: Player;
}

export interface MoveResult {
  state: GameState;
  captured: number[]; // cells of the chosen colour, in breadth-first order
  wave: number[]; // for each captured cell, its distance from the old territory (1, 2, ...)
  enclosed: number[]; // cells cut off from the opponent and taken with this move
}

/** Seeded generator (mulberry32): the same seed gives the same board and the same bot choices. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const neighbourTables = new Map<number, number[][]>();
export function neighbours(n: number): number[][] {
  let table = neighbourTables.get(n);
  if (!table) {
    table = Array.from({ length: n * n }, (_, i) => {
      const x = i % n;
      const list: number[] = [];
      if (x > 0) list.push(i - 1);
      if (x < n - 1) list.push(i + 1);
      if (i >= n) list.push(i - n);
      if (i < n * (n - 1)) list.push(i + n);
      return list;
    });
    neighbourTables.set(n, table);
  }
  return table;
}

export function randomCells(n: number, colors: number, rng: () => number): Uint8Array {
  const cells = Uint8Array.from({ length: n * n }, () => Math.floor(rng() * colors));
  while (cells[0] === cells[n * n - 1]) cells[n * n - 1] = Math.floor(rng() * colors);
  return cells;
}

/** Player 0 starts in the top left corner, player 1 in the bottom right; each owns the corner's whole group. */
export function createGame(cells: Uint8Array, n: number, colors: number, first: Player = 0): GameState {
  const owner = new Uint8Array(n * n);
  const corners = [0, n * n - 1] as const;
  if (cells[corners[0]] === cells[corners[1]]) throw new Error('The corners must differ in colour');
  const score: [number, number] = [0, 0];
  for (const p of [0, 1] as const) {
    owner[corners[p]] = p + 1;
    score[p] = 1 + spread(cells, owner, n, p, cells[corners[p]]!).captured.length;
  }
  return { n, colors, cells, owner, current: [cells[corners[0]]!, cells[corners[1]]!], score, turn: first };
}

/** Adds to p's territory every free cell of `color` connected to it. Changes `owner`. */
function spread(cells: Uint8Array, owner: Uint8Array, n: number, p: Player, color: number) {
  const near = neighbours(n);
  const captured: number[] = [];
  const wave: number[] = [];
  const visit = (from: number, step: number): void => {
    for (const j of near[from]!) {
      if (owner[j] !== 0 || cells[j] !== color) continue;
      owner[j] = p + 1;
      captured.push(j);
      wave.push(step);
    }
  };
  const before: number[] = [];
  for (let i = 0; i < owner.length; i++) if (owner[i] === p + 1) before.push(i);
  for (const i of before) visit(i, 1);
  for (let k = 0; k < captured.length; k++) visit(captured[k]!, wave[k]! + 1);
  return { captured, wave };
}

/** Gives p every free cell the opponent can no longer reach through free cells. Changes `owner`. */
function enclose(owner: Uint8Array, n: number, p: Player): number[] {
  const near = neighbours(n);
  const reachable = new Uint8Array(owner.length);
  const queue: number[] = [];
  for (let i = 0; i < owner.length; i++) if (owner[i] === 2 - p) queue.push(i);
  for (let k = 0; k < queue.length; k++) {
    for (const j of near[queue[k]!]!) {
      if (owner[j] !== 0 || reachable[j]) continue;
      reachable[j] = 1;
      queue.push(j);
    }
  }
  const enclosed: number[] = [];
  for (let i = 0; i < owner.length; i++) {
    if (owner[i] === 0 && !reachable[i]) {
      owner[i] = p + 1;
      enclosed.push(i);
    }
  }
  return enclosed;
}

export function legalColors(s: GameState): number[] {
  const list: number[] = [];
  for (let c = 0; c < s.colors; c++) if (c !== s.current[0] && c !== s.current[1]) list.push(c);
  return list;
}

/** Does not change `s`, so it also serves as the preview of a move. */
export function applyMove(s: GameState, color: number): MoveResult {
  if (color < 0 || color >= s.colors || s.current.includes(color)) throw new Error(`Illegal colour ${color}`);
  const p = s.turn;
  const owner = s.owner.slice();
  const { captured, wave } = spread(s.cells, owner, s.n, p, color);
  const enclosed = enclose(owner, s.n, p);
  const score: [number, number] = [s.score[0], s.score[1]];
  score[p] += captured.length + enclosed.length;
  const current: [number, number] = [s.current[0], s.current[1]];
  current[p] = color;
  return { state: { ...s, owner, current, score, turn: p === 0 ? 1 : 0 }, captured, wave, enclosed };
}

/** null while the game goes on. It ends at more than half of the board, or when the board is full. */
export function winner(s: GameState): Player | 'draw' | null {
  const total = s.n * s.n;
  if (s.score[0] * 2 > total) return 0;
  if (s.score[1] * 2 > total) return 1;
  return s.score[0] + s.score[1] === total ? 'draw' : null;
}
