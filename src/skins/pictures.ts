// Ready pictures of a figure's shapes, one for every colour a shape has worn.
// A figure takes a new colour with every move, and drawing all of its shapes
// anew holds a TV for five frames. So the new colour comes over the figure
// shape by shape, a few in every frame, and is kept for the next time.

import type { Part } from '../actors/cast.ts';

/** How long one frame may draw new pictures, ms. At least one is always made. */
const PATIENCE = 3;

export class Pictures<T> {
  private readonly kept = new Map<Part, { last: T; byColor: Map<string, T> }>();
  private scale = 0;
  private until = Infinity;
  private made = 0;

  reset(): void {
    this.kept.clear();
  }

  /** Starts a frame. When not `gradual`, every shape gets its new colour at once. */
  begin(gradual: boolean): void {
    this.until = gradual ? performance.now() + PATIENCE : Infinity;
    this.made = 0;
  }

  get(part: Part, color: string, scale: number, make: () => T): T {
    if (scale !== this.scale) {
      this.scale = scale;
      this.reset();
    }
    const known = this.kept.get(part);
    const ready = known?.byColor.get(color);
    if (known && ready !== undefined) return (known.last = ready);
    if (known && this.made > 0 && performance.now() > this.until) return known.last; // its turn comes in a later frame
    const picture = make();
    this.made++;
    if (known) {
      known.last = picture;
      known.byColor.set(color, picture);
    } else this.kept.set(part, { last: picture, byColor: new Map([[color, picture]]) });
    return picture;
  }
}

const boxes = new Map<string, readonly [number, number, number, number]>();
/** Box around a path; its curves' control points are included, which is enough. */
export function bounds(d: string): readonly [number, number, number, number] {
  let box = boxes.get(d);
  if (!box) {
    const v = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const xs = v.filter((_, i) => i % 2 === 0);
    const ys = v.filter((_, i) => i % 2 === 1);
    boxes.set(d, (box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]));
  }
  return box;
}
