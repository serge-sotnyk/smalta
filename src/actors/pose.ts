// How a figure holds itself: moods set targets, the figure eases towards
// them, and small habits of each animal are added on top.

import { around, times, type Affine } from './affine.ts';
import { FIGURES, type FigureId } from './cast.ts';

export type Mood =
  | 'idle' // the other player's turn
  | 'ready' // a person's turn: looks at the board
  | 'think' // a bot is thinking
  | 'act' // makes the move
  | 'joy' // a big capture
  | 'hurt' // a part of the board was cut off by the other player
  | 'win'
  | 'lose'
  | 'tie';

export interface Pose {
  jump: number; // px up
  squash: number; // -0.2..0.3
  lean: number; // rad
  head: number; // rad
  nod: number; // px down
  gazeX: number; // -1..1, 1 is towards the board
  gazeY: number; // -1..1, 1 is down
  lid: number; // 0 as usual .. 1 closed
  brow: number; // -1 sad .. 1 stern
  smile: number; // -1..1
  open: number; // 0..1, the mouth
  arms: number; // rad, raised
  reach: number; // rad, the arm on the board's side alone
  ears: number; // 0..1 drooping
  tail: number; // rad
  special: number; // 0..1: full cheeks, open claws, ruffled tuft
}

export const REST: Pose = {
  jump: 0, squash: 0, lean: 0, head: 0, nod: 0, gazeX: 0.35, gazeY: 0.1, lid: 0, brow: 0, smile: 0.25, open: 0, arms: 0, reach: 0, ears: 0, tail: 0, special: 0,
};

const { sin, abs, floor } = Math;

/** The pose a mood asks for at time t, seconds; `age` is how long the mood lasts already. */
export function target(id: FigureId, mood: Mood, t: number, age: number): Pose {
  const p: Pose = { ...REST };
  const breath = sin(t * 2.1);
  p.squash = breath * 0.012;
  p.tail = sin(t * 1.3) * 0.08;
  // Looks around now and then: a new direction every couple of seconds.
  const glance = floor(t / 2.3);
  const look = (k: number): number => ((Math.imul(glance * 7 + k, 2654435761) >>> 0) / 4294967296) * 2 - 1;
  switch (mood) {
    case 'idle':
      p.gazeX = 0.3 + look(1) * 0.6;
      p.gazeY = look(2) * 0.5;
      p.head = look(3) * 0.05;
      p.smile = 0.15;
      break;
    case 'ready':
      p.gazeX = 0.9;
      p.gazeY = 0.35;
      p.lean = 0.03;
      p.head = 0.04 + sin(t * 1.6) * 0.02;
      p.smile = 0.4;
      p.nod = abs(sin(t * 1.6)) * 2;
      break;
    case 'think':
      p.gazeX = sin(t * 1.7) * 0.8;
      p.gazeY = -0.7;
      p.head = -0.08;
      p.brow = 0.45;
      p.smile = -0.1;
      p.reach = 0.35;
      break;
    case 'act':
      p.gazeX = 1;
      p.gazeY = 0.3;
      p.lean = 0.1;
      p.jump = 8 * sin(Math.min(1, age / 0.35) * Math.PI);
      p.reach = 1.5;
      p.brow = 0.3;
      p.smile = 0.6;
      p.open = 0.3;
      break;
    case 'joy':
    case 'win': {
      const beat = mood === 'win' ? t * 5 : t * 7.5;
      p.jump = abs(sin(beat)) * (mood === 'win' ? 16 : 20);
      p.squash = -0.05 * abs(sin(beat)) + 0.06 * (1 - abs(sin(beat)));
      p.arms = 1.5 + sin(beat * 2) * 0.35;
      p.lean = mood === 'win' ? sin(beat) * 0.07 : 0;
      p.smile = 1;
      p.open = 0.8;
      p.brow = -0.1;
      p.gazeY = -0.4;
      p.special = 1;
      p.tail = sin(beat) * 0.3;
      break;
    }
    case 'hurt':
      p.squash = 0.12;
      p.head = -0.12 + sin(t * 26) * 0.03 * Math.max(0, 1 - age * 1.5);
      p.nod = 8;
      p.gazeY = 0.6;
      p.brow = -1;
      p.smile = -0.9;
      p.open = age < 0.5 ? 0.7 : 0.1;
      p.ears = 1;
      break;
    case 'lose':
      p.squash = 0.14 + breath * 0.02;
      p.head = 0.14;
      p.nod = 14;
      p.gazeX = -0.2;
      p.gazeY = 1;
      p.lid = 0.4;
      p.brow = -0.9;
      p.smile = -0.8;
      p.ears = 1;
      p.tail = 0.25;
      break;
    case 'tie':
      p.arms = 0.7;
      p.head = 0.12;
      p.gazeX = 1;
      p.smile = 0;
      p.brow = -0.4;
      break;
  }
  const calm = mood === 'idle' || mood === 'ready' || mood === 'think';
  switch (id) {
    case 'crow': // absent-minded: looks anywhere but at the board
      p.head += sin(t * 0.9) * 0.14;
      if (calm) {
        p.gazeX = look(4);
        p.gazeY = look(5);
        p.lean += sin(t * 0.7) * 0.05;
      }
      if (mood === 'think') p.head = -0.3 + sin(t * 0.8) * 0.1;
      p.special = Math.max(p.special, abs(sin(t * 3.1)) * 0.3);
      break;
    case 'hamster': // chews all the time
      if (calm) p.special = 0.25 + 0.2 * sin(t * 9) * (floor(t / 1.7) % 2);
      if (mood === 'think') p.gazeY = 0.5;
      break;
    case 'hare': // cannot sit still: a quick hop now and then, one ear always listening
      if (calm) {
        const hop = (t * 0.55) % 1;
        if (hop < 0.12) p.jump += 7 * sin((hop / 0.12) * Math.PI);
        p.special = abs(sin(t * 0.8));
      }
      if (mood === 'think') p.head = (floor(t * 1.2) % 2 === 0 ? -1 : 1) * 0.12; // this way or that way
      break;
    case 'beaver': // slaps its tail, gnaws while thinking
      p.tail = calm ? -Math.max(0, sin(t * 1.9)) * 0.22 : p.tail * 0.3; // the tail is long: lower it would leave the picture
      if (mood === 'think') p.nod = abs(sin(t * 9)) * 3;
      break;
    case 'raccoon': // looks over its shoulder
      if (calm) p.gazeX = look(6) > 0.2 ? -0.9 : p.gazeX;
      p.tail = sin(t * 2.2) * 0.12;
      break;
    case 'bat': // wraps itself in its wings and dozes; wakes up to think
      p.arms = Math.max(p.arms, mood === 'think' ? 0.25 + sin(t * 6) * 0.12 : 0);
      if (mood === 'idle') p.lid = Math.max(p.lid, 0.15 + sin(t * 0.8) * 0.25);
      break;
    case 'owl': // turns its whole head; blinks slowly
      if (mood === 'think') p.head = sin(t * 1.1) * 0.42;
      p.lid = Math.max(p.lid, calm ? Math.max(0, sin(t * 0.9) - 0.75) * 3 : 0);
      break;
    case 'crab': // opens and shuts its claws, sways sideways
      p.lean += sin(t * 2.2) * 0.04;
      p.special = Math.max(p.special, abs(sin(t * (mood === 'think' ? 6 : 1.4))));
      p.arms = Math.max(p.arms, 0.12 + sin(t * 1.4) * 0.08);
      if (mood === 'act') p.special = age < 0.18 ? 1 : 0;
      break;
    case 'fox': // sure of itself
      if (calm) {
        p.smile = 0.7;
        p.head += 0.05;
        p.tail = sin(t * 1.8) * 0.2;
      }
      break;
    case 'dragon':
      if (mood === 'think') p.brow = 0.8;
      break;
    default:
      break;
  }
  return p;
}

/** Moves `pose` towards `to`; quick channels (blinks, jumps) follow closely, the rest softly. */
export function ease(pose: Pose, to: Pose, dt: number): void {
  const soft = 1 - Math.exp(-dt * 11);
  const quick = 1 - Math.exp(-dt * 30);
  for (const k of Object.keys(pose) as (keyof Pose)[]) {
    pose[k] += (to[k] - pose[k]) * (k === 'jump' || k === 'squash' || k === 'special' ? quick : soft);
  }
}

export interface JointMove {
  r?: number;
  dx?: number;
  dy?: number;
  sx?: number;
  sy?: number;
}

/** What the pose means for each joint of this figure. */
export function joints(id: FigureId, p: Pose, t: number): Record<string, JointMove> {
  const j: Record<string, JointMove> = {
    root: { r: p.lean, dy: -p.jump, sx: 1 + p.squash * 0.6, sy: 1 - p.squash },
    head: { r: p.head, dy: p.nod },
    armL: { r: p.arms },
    armR: { r: -Math.max(p.arms, p.reach) },
    earL: { r: -p.ears * 0.7 },
    earR: { r: p.ears * 0.7 },
    tail: { r: p.tail },
  };
  switch (id) {
    case 'goat':
      j.beard = { r: sin(t * 2.4) * 0.05 - p.head };
      j.earL = { r: -p.ears * 0.5 + sin(t * 1.9) * 0.05 };
      j.earR = { r: p.ears * 0.5 - sin(t * 1.9 + 1) * 0.05 };
      break;
    case 'crow':
      j.tuft = { r: sin(t * 7) * 0.12 * p.special - p.ears * 0.6, sy: 1 + p.special * 0.25 - p.ears * 0.3 };
      j.beak = { r: 0.06 - p.open * 0.25 };
      break;
    case 'hamster':
      j.cheekL = j.cheekR = { sx: 1 + p.special * 0.26, sy: 1 + p.special * 0.2 };
      j.armL = { r: p.arms * 0.5 };
      j.armR = { r: -Math.max(p.arms, p.reach) * 0.5 };
      j.seed = { dy: -p.arms * 34, r: p.arms * 0.2 };
      break;
    case 'hare':
      j.earL = { r: -p.ears * 1.5 - 0.04 };
      j.earR = { r: p.ears * 1.5 + 0.06 + p.special * 0.22 };
      break;
    case 'bat':
      j.earL = { r: -p.ears * 0.4 };
      j.earR = { r: p.ears * 0.4 };
      j.armL = { r: p.arms * 0.45 };
      j.armR = { r: -Math.max(p.arms, p.reach) * 0.45 };
      break;
    case 'crab':
      j.jawL = { r: p.special * 0.55 };
      j.jawR = { r: -p.special * 0.55 };
      j.clawL = { r: -p.arms * 0.3 };
      j.clawR = { r: p.arms * 0.3 };
      j.armL = { r: p.arms * 0.55 };
      j.armR = { r: -Math.max(p.arms, p.reach * 0.8) * 0.55 };
      j.eyeL = { r: -0.05 + sin(t * 1.7) * 0.06 - p.ears * 0.5 };
      j.eyeR = { r: 0.05 + sin(t * 1.7 + 1) * 0.06 + p.ears * 0.5 };
      j.legL = { r: sin(t * 2.2) * 0.03 };
      j.legR = { r: sin(t * 2.2) * 0.03 };
      j.head = { dy: p.nod };
      break;
    case 'dragon': // three heads, each with a mind of its own
      j.head = { r: p.head + sin(t * 1.5) * 0.06, dy: p.nod };
      j.headL = { r: -0.04 + p.head * 0.6 + sin(t * 1.9 + 2) * 0.09, dy: p.nod * 0.8 };
      j.headR = { r: 0.04 + p.head * 0.6 + sin(t * 1.7 + 4) * 0.09, dy: p.nod * 0.8 };
      j.armL = { r: p.arms * 0.7 + sin(t * 2.6) * 0.05 };
      j.armR = { r: -Math.max(p.arms, p.reach) * 0.7 - sin(t * 2.6) * 0.05 };
      break;
    default:
      break;
  }
  return j;
}

/** The matrix of every joint, parents applied. */
export function matrices(id: FigureId, p: Pose, t: number): Map<string, Affine> {
  const moves = joints(id, p, t);
  const { joints: list } = FIGURES[id];
  const out = new Map<string, Affine>();
  const get = (name: string): Affine => {
    const done = out.get(name);
    if (done) return done;
    const joint = list[name]!;
    const { r = 0, dx = 0, dy = 0, sx = 1, sy = 1 } = moves[name] ?? {};
    const [x, y] = joint.pivot;
    const own = around(x, y, r, dx, dy, sx, sy);
    const m = joint.parent ? times(get(joint.parent), own) : own;
    out.set(name, m);
    return m;
  };
  for (const name of Object.keys(list)) get(name);
  return out;
}
