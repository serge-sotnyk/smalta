// Plain arithmetic for the joints of a figure. DOMMatrix does the same, but
// every step of it crosses into the browser, which a TV feels.

/** The six numbers that `setTransform` takes. */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** `n` first, then `m`. */
export function times(m: Affine, n: Affine): Affine {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

/** Scaled, turned by `r` radians around (x, y) and moved by (dx, dy). */
export function around(x: number, y: number, r: number, dx: number, dy: number, sx: number, sy: number): Affine {
  const [cos, sin] = [Math.cos(r), Math.sin(r)];
  const [a, b, c, d] = [cos * sx, sin * sx, -sin * sy, cos * sy];
  return [a, b, c, d, x + dx - a * x - c * y, y + dy - b * x - d * y];
}
