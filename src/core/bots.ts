import { applyMove, legalColors, neighbours, winner, type GameState, type Player } from './engine.ts';

export type Bot = (s: GameState, rng: () => number) => number;
type Evaluate = (s: GameState, p: Player) => number;

const other = (p: Player): Player => (p === 0 ? 1 : 0);
const lead: Evaluate = (s, p) => s.score[p] - s.score[other(p)];

/** How many of p's moves each free cell is away: a same-colour neighbour is free, any other costs one move. */
export function movesToReach(s: GameState, p: Player): Int16Array {
  const near = neighbours(s.n);
  const dist = new Int16Array(s.n * s.n).fill(999);
  let now: number[] = [];
  let later: number[] = [];
  for (let i = 0; i < dist.length; i++) {
    if (s.owner[i] === p + 1) {
      dist[i] = 0;
      now.push(i);
    }
  }
  for (let step = 0; now.length > 0; step++) {
    while (now.length > 0) {
      const i = now.pop()!;
      if (dist[i] !== step) continue;
      for (const j of near[i]!) {
        if (s.owner[j] !== 0) continue;
        const cost = s.owner[i] === 0 && s.cells[i] === s.cells[j] ? 0 : 1;
        if (step + cost >= dist[j]!) continue;
        dist[j] = step + cost;
        (cost === 0 ? now : later).push(j);
      }
    }
    [now, later] = [later, now];
  }
  return dist;
}

/** Territory plus the free cells p gets to no later than the opponent, minus the opponent's share. */
const influence: Evaluate = (s, p) => {
  if (winner(s) !== null) return 1000 * Math.sign(lead(s, p)) + lead(s, p);
  const mine = movesToReach(s, p);
  const theirs = movesToReach(s, other(p));
  let value = lead(s, p);
  for (let i = 0; i < mine.length; i++) if (s.owner[i] === 0) value += mine[i]! <= theirs[i]! ? 1 : -1;
  return value;
};

function negamax(s: GameState, depth: number, alpha: number, beta: number, evaluate: Evaluate): number {
  const p = s.turn;
  if (depth === 0 || winner(s) !== null) return evaluate(s, p);
  const next = legalColors(s).map((c) => applyMove(s, c).state);
  next.sort((a, b) => b.score[p] - a.score[p]);
  for (const t of next) {
    alpha = Math.max(alpha, -negamax(t, depth - 1, -beta, -alpha, evaluate));
    if (alpha >= beta) break;
  }
  return alpha;
}

/** Looks `depth` moves ahead (1 = only its own move); equal moves are chosen between at random. */
export function search(depth: number, evaluate: Evaluate): Bot {
  return (s, rng) => {
    let best = -Infinity;
    let choice: number[] = [];
    for (const c of legalColors(s)) {
      const value = -negamax(applyMove(s, c).state, depth - 1, -Infinity, Infinity, evaluate);
      if (value > best) {
        best = value;
        choice = [c];
      } else if (value === best) choice.push(c);
    }
    return choice[Math.floor(rng() * choice.length)]!;
  };
}

const random: Bot = (s, rng) => {
  const list = legalColors(s);
  return list[Math.floor(rng() * list.length)]!;
};

const greedy = search(1, lead);

/** Territory plus the free cells within easy reach: one move away counts 1, two moves away 1/2. */
const prospects: Evaluate = (s, p) => {
  const dist = movesToReach(s, p);
  let value = s.score[p];
  for (let i = 0; i < dist.length; i++) if (s.owner[i] === 0 && dist[i]! <= 2) value += 1 / dist[i]!;
  return value;
};

type Goal = (x: number, y: number, n: number, p: Player) => boolean;
const centre: Goal = (x, y, n) => x >= (n >> 1) - 1 && x <= n >> 1 && y >= (n >> 1) - 1 && y <= n >> 1;
const farEdge = (p: Player, n: number): number => (p === 0 ? n - 1 : 0);

/** Races to one goal after another, then goes on as `finish`. */
const race = (goals: readonly Goal[], finish: Bot): Bot => (s, rng) => {
  const { n, turn: p } = s;
  for (const goal of goals) {
    const target: number[] = [];
    for (let i = 0; i < n * n; i++) if (goal(i % n, Math.floor(i / n), n, p)) target.push(i);
    if (target.some((i) => s.owner[i] === p + 1)) continue;
    let best = { distance: 999, value: -1, color: -1 };
    for (const c of legalColors(s)) {
      const t = applyMove(s, c).state;
      const dist = movesToReach(t, p);
      const distance = Math.min(...target.map((i) => dist[i]!)); // own cells are at distance 0
      const value = prospects(t, p);
      if (distance < best.distance || (distance === best.distance && value > best.value)) {
        best = { distance, value, color: c };
      }
    }
    if (best.distance < 999) return best.color; // otherwise the opponent has closed the way
  }
  return finish(s, rng);
};

/** To the centre, then to the two far edges to cut the side corners off, then fight for what is left. */
const cutter = race([centre, (x, _, n, p) => x === farEdge(p, n), (_, y, n, p) => y === farEdge(p, n)], search(3, lead));

/** The ways of thinking; `levels.ts` makes the opponents out of them. */
export const BOTS = {
  random,
  greedy,
  lookahead: search(4, lead),
  cutter,
  influence: search(1, influence),
  influence3: search(3, influence),
  influence4: search(4, influence),
  influence5: search(5, influence),
  /** For a small board, where the corners are not worth cutting off: only the centre, then a long look ahead. */
  sprinter: race([centre], search(6, lead)),
} satisfies Record<string, Bot>;
