// Colour arithmetic: sRGB ↔ Lab, the CIEDE2000 difference, and how colours look with colour blindness.

export type Rgb = readonly [number, number, number]; // 0..255
export type Lab = readonly [number, number, number];

export function parseHex(hex: string): Rgb {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

const clampByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
export const toHex = (c: Rgb): string => '#' + c.map((v) => clampByte(v).toString(16).padStart(2, '0')).join('');

/** Mixes two colours in sRGB: t = 0 gives `a`, t = 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  // Called thousands of times for one picture, so without arrays; t stays within 0..1.
  const x = parseInt(a.slice(1), 16);
  const y = parseInt(b.slice(1), 16);
  const one = (shift: number): number => {
    const v = (x >> shift) & 255;
    return Math.round(v + (((y >> shift) & 255) - v) * t) << shift;
  };
  return '#' + (0x1000000 | one(16) | one(8) | one(0)).toString(16).slice(1);
}

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toLab(c: Rgb): Lab {
  const [r, g, b] = [toLinear(c[0] / 255), toLinear(c[1] / 255), toLinear(c[2] / 255)];
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (t * (24389 / 27) + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** Lab to sRGB; null when the colour does not fit into sRGB. */
export function fromLab([l, a, b]: Lab): Rgb | null {
  const y = (l + 16) / 116;
  const f = (t: number): number => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27));
  const [x, yy, z] = [f(y + a / 500) * 0.95047, f(y), f(y - b / 200) * 1.08883];
  const rgb = [
    3.2404542 * x - 1.5371385 * yy - 0.4985314 * z,
    -0.969266 * x + 1.8760108 * yy + 0.041556 * z,
    0.0556434 * x - 0.2040259 * yy + 1.0572252 * z,
  ];
  if (rgb.some((v) => v < -0.0005 || v > 1.0005)) return null;
  const out = rgb.map((v) => 255 * fromLinear(Math.max(0, Math.min(1, v))));
  return [out[0]!, out[1]!, out[2]!];
}

/** Perceived difference of two colours (CIEDE2000): below 2 hardly visible, above 20 clearly different. */
export function difference(p: Lab, q: Lab): number {
  const rad = Math.PI / 180;
  const c7 = ((Math.hypot(p[1], p[2]) + Math.hypot(q[1], q[2])) / 2) ** 7;
  const g = 0.5 * (1 - Math.sqrt(c7 / (c7 + 25 ** 7)));
  const [a1, a2] = [p[1] * (1 + g), q[1] * (1 + g)];
  const [c1, c2] = [Math.hypot(a1, p[2]), Math.hypot(a2, q[2])];
  const hue = (a: number, b: number): number => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
  const [h1, h2] = [hue(a1, p[2]), hue(a2, q[2])];
  let dh = 0;
  if (c1 * c2 !== 0) dh = Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 <= h1 ? h2 - h1 + 360 : h2 - h1 - 360;
  const dL = q[0] - p[0];
  const dC = c2 - c1;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad);
  const lm = (p[0] + q[0]) / 2;
  const cm = (c1 + c2) / 2;
  let hm = h1 + h2;
  if (c1 * c2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2;
  const t =
    1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const sl = 1 + (0.015 * (lm - 50) ** 2) / Math.sqrt(20 + (lm - 50) ** 2);
  const sc = 1 + 0.045 * cm;
  const sh = 1 + 0.015 * cm * t;
  const rt = -2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
}

export type Vision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';

/** Machado, Oliveira, Fernandes 2009, severity 1.0; applied to linear RGB. */
const MATRICES: Record<Exclude<Vision, 'normal'>, readonly number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

export function seenWith(vision: Vision, c: Rgb): Rgb {
  if (vision === 'normal') return c;
  const m = MATRICES[vision];
  const v = c.map((x) => toLinear(x / 255));
  const row = (i: number): number => {
    const sum = m[i]! * v[0]! + m[i + 1]! * v[1]! + m[i + 2]! * v[2]!;
    return 255 * fromLinear(Math.max(0, Math.min(1, sum)));
  };
  return [row(0), row(3), row(6)];
}

/** The two closest colours of a palette, as seen with `vision`. */
export function closestPair(palette: readonly string[], vision: Vision): { distance: number; pair: [number, number] } {
  const labs = palette.map((hex) => toLab(seenWith(vision, parseHex(hex))));
  let best: { distance: number; pair: [number, number] } = { distance: Infinity, pair: [0, 0] };
  for (let i = 0; i < labs.length; i++) {
    for (let j = i + 1; j < labs.length; j++) {
      const distance = difference(labs[i]!, labs[j]!);
      if (distance < best.distance) best = { distance, pair: [i, j] };
    }
  }
  return best;
}
