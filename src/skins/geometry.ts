// The shape of a territory: its outline on the grid, and that outline with
// rounded corners as a canvas path.

export type Point = readonly [number, number];

/**
 * Outlines of the cells where `inside` holds, as closed loops of grid corners.
 * Outer loops run clockwise, holes counterclockwise (y points down). Cells
 * that touch only at a corner are not joined, as in the rules.
 */
export function outline(n: number, inside: (cell: number) => boolean): Point[][] {
  const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < n && y < n && inside(y * n + x);
  // Directions: 0 right, 1 down, 2 left, 3 up. An edge keeps the shape on its right-hand side.
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  const edges = new Map<number, number>(); // corner → bit set of the directions that start there
  const key = (x: number, y: number): number => y * (n + 1) + x;
  const add = (x: number, y: number, d: number): void => void edges.set(key(x, y), (edges.get(key(x, y)) ?? 0) | (1 << d));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) add(x, y, 0);
      if (!at(x + 1, y)) add(x + 1, y, 1);
      if (!at(x, y + 1)) add(x + 1, y + 1, 2);
      if (!at(x - 1, y)) add(x, y + 1, 3);
    }
  }
  const loops: Point[][] = [];
  const used = new Map<number, number>();
  for (const [start, bits] of edges) {
    for (let first = 0; first < 4; first++) {
      if (!(bits & (1 << first)) || (used.get(start) ?? 0) & (1 << first)) continue;
      const loop: Point[] = [];
      let x = start % (n + 1);
      let y = Math.floor(start / (n + 1));
      let d = first;
      let last = -1;
      for (;;) {
        const k = key(x, y);
        if ((used.get(k) ?? 0) & (1 << d)) break; // back at the first edge
        used.set(k, (used.get(k) ?? 0) | (1 << d));
        if (d !== last) loop.push([x, y]);
        last = d;
        x += DX[d]!;
        y += DY[d]!;
        const next = edges.get(key(x, y))!;
        // Turn right first: around the same cell, so cells joined at a corner stay apart.
        d = [(d + 1) % 4, d, (d + 3) % 4].find((t) => next & (1 << t))!;
      }
      if (last === first) loop.shift(); // it started in the middle of a straight side
      loops.push(loop);
    }
  }
  return loops;
}

/** Adds the loops to a path: scaled by `cell`, moved by (ox, oy), with corners rounded to `radius` pixels. */
export function traceLoops(path: Path2D | CanvasRenderingContext2D, loops: readonly Point[][], cell: number, ox: number, oy: number, radius: number): void {
  for (const loop of loops) {
    const m = loop.length;
    const px = (i: number): number => ox + loop[(i + m) % m]![0] * cell;
    const py = (i: number): number => oy + loop[(i + m) % m]![1] * cell;
    path.moveTo((px(m - 1) + px(0)) / 2, (py(m - 1) + py(0)) / 2);
    for (let i = 0; i < m; i++) {
      const mx = (px(i) + px(i + 1)) / 2;
      const my = (py(i) + py(i + 1)) / 2;
      const before = (Math.abs(px(i) - px(i - 1)) + Math.abs(py(i) - py(i - 1))) / 2;
      const after = (Math.abs(px(i) - px(i + 1)) + Math.abs(py(i) - py(i + 1))) / 2;
      path.arcTo(px(i), py(i), mx, my, Math.min(radius, before, after));
      path.lineTo(mx, my);
    }
    path.closePath();
  }
}

export function shapePath(n: number, inside: (cell: number) => boolean, cell: number, ox: number, oy: number, radius: number): Path2D {
  const path = new Path2D();
  traceLoops(path, outline(n, inside), cell, ox, oy, radius);
  return path;
}

/** A small deterministic random number 0..1 for a pair of integers: the same tile always looks the same. */
export function noise(a: number, b = 0): number {
  let h = Math.imul(a + 1, 374761393) + Math.imul(b + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
