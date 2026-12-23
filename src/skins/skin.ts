// What a skin is. The match reports events; a skin's View draws the board,
// the figures and the score strip from them. The rest of the interface (the
// wall behind, the title, the palette's stones, colours for the CSS) comes
// from the same skin, so that one idea holds everywhere.

import type { SkinId } from '../game/storage.ts';
import type { Voice } from '../audio/voices.ts';
import type { Layout } from '../ui/layout.ts';
import type { ActorPaint } from '../actors/actor.ts';
import type { Palette } from './palettes.ts';
import type { View, ViewOptions } from './view.ts';

export type Scene = 'home' | 'game';

export interface StoneState {
  /** The colour belongs to a player's territory now and cannot be chosen. */
  taken: 0 | 1 | null;
  /** Under the cursor: shown raised. */
  raised: boolean;
  icon: boolean;
}

export interface Skin {
  readonly id: SkinId;
  readonly palette: Palette;
  readonly voice: Voice;
  /** Colours figures use besides the coat. */
  readonly ink: string;
  readonly cream: string;
  readonly gold: string;
  /** The browser's bar and the page behind everything. */
  readonly ground: string;
  actorPaint(): ActorPaint;
  view(host: HTMLElement, options: ViewOptions): View;
  /** The background of the whole screen; drawn once per size. Units are CSS pixels. */
  wall(ctx: CanvasRenderingContext2D, w: number, h: number, scene: Scene, layout: Layout | null): void;
  /** The game's name; the canvas is already scaled to CSS pixels. */
  title(ctx: CanvasRenderingContext2D, w: number, h: number, text: string): void;
  /** One colour of the palette, w × h CSS pixels. */
  stone(ctx: CanvasRenderingContext2D, w: number, h: number, color: number, state: StoneState): void;
}

export const DISPLAY_FONT = "'Dela Gothic One', 'Arial Black', sans-serif";

/** The largest font size at which `text` fits into w × h. */
export function fitText(ctx: CanvasRenderingContext2D, text: string, w: number, h: number, font = DISPLAY_FONT): number {
  ctx.font = `100px ${font}`;
  return Math.floor(Math.min((w / Math.max(1, ctx.measureText(text).width)) * 100, h * 1.12));
}

/**
 * A canvas drawn by the processor. Thousands of small shapes at once take a TV's
 * graphics chip half a second; for pictures that are drawn once and stay it is the slower way.
 */
export function plainCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return { canvas, ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}

export function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return { canvas, ctx: canvas.getContext('2d')! };
}
