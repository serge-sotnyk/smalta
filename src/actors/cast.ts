// The players' figures: eight animals drawn as flat shapes on moving joints.
// A skin decides what the shapes are made of (glass, thread, paper). The
// coat is always the colour of the player's territory.
//
// The drawing box is 200×200 with the ground at y = 192. Figures face right;
// player 2's figure is mirrored, so both look at the board.

import type { BotLevel } from '../core/record.ts';

export type FigureId = 'cat' | 'goat' | 'crow' | 'hamster' | 'owl' | 'crab' | 'fox' | 'dragon';
export type Tone = 'coat' | 'dark' | 'light' | 'cream' | 'gold' | 'rose' | 'ink';

export interface Joint {
  parent: string | null;
  pivot: readonly [number, number];
}

export interface Part {
  joint: string;
  tone: Tone;
  d: string;
  /** Also drawn mirrored about x = 100, on this joint. */
  twin?: string;
  /** Centre of the rows of glass or stitches that fill the shape. */
  flow?: readonly [number, number];
}

export interface Eye {
  joint: string;
  x: number;
  y: number;
  r: number;
  /** How far the lid hangs when awake, 0..1: a fox squints, an owl stares. */
  lid?: number;
}

export interface Mouth {
  joint: string;
  x: number;
  y: number;
  w: number;
}

export interface Figure {
  id: FigureId;
  joints: Record<string, Joint>;
  parts: Part[];
  eyes: Eye[];
  mouths: Mouth[];
}

const ROOT: Joint = { parent: null, pivot: [100, 192] };
const twins = (name: string, parent: string, x: number, y: number): Record<string, Joint> => ({
  [`${name}L`]: { parent, pivot: [x, y] },
  [`${name}R`]: { parent, pivot: [200 - x, y] },
});
const base = (head: readonly [number, number]): Record<string, Joint> => ({
  root: ROOT,
  body: { parent: 'root', pivot: [100, 192] },
  head: { parent: 'root', pivot: head },
});

const cat: Figure = {
  id: 'cat',
  joints: { ...base([100, 112]), tail: { parent: 'root', pivot: [136, 186] }, ...twins('arm', 'root', 78, 146), ...twins('ear', 'head', 70, 50) },
  parts: [
    { joint: 'tail', tone: 'dark', d: 'M130 184 C164 188 180 164 172 132 C168 112 190 106 194 126 C204 172 172 202 132 197 Z', flow: [140, 140] },
    { joint: 'body', tone: 'coat', d: 'M60 192 C50 150 62 102 100 102 C138 102 150 150 140 192 Z', flow: [100, 90] },
    { joint: 'body', tone: 'light', d: 'M80 192 C74 160 82 130 100 130 C118 130 126 160 120 192 Z', flow: [100, 120] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M68 146 C56 160 56 186 62 194 L87 194 C91 180 91 158 85 146 C80 138 74 138 68 146 Z', flow: [76, 140] },
    { joint: 'earL', twin: 'earR', tone: 'coat', d: 'M50 70 L46 12 L94 42 Z', flow: [70, 60] },
    { joint: 'earL', twin: 'earR', tone: 'rose', d: 'M57 52 L55 27 L78 43 Z', flow: [66, 60] },
    { joint: 'head', tone: 'coat', d: 'M42 78 C42 46 68 32 100 32 C132 32 158 46 158 78 C158 106 130 120 100 120 C70 120 42 106 42 78 Z', flow: [100, 100] },
    { joint: 'head', tone: 'dark', d: 'M92 32 L108 32 L100 56 Z', flow: [100, 20] },
    { joint: 'head', twin: 'head', tone: 'dark', d: 'M42 74 L62 80 L43 88 Z', flow: [30, 80] },
    { joint: 'head', tone: 'cream', d: 'M74 98 C74 84 90 82 100 88 C110 82 126 84 126 98 C126 110 112 116 100 113 C88 116 74 110 74 98 Z', flow: [100, 86] },
    { joint: 'head', tone: 'rose', d: 'M91 83 L109 83 L100 94 Z', flow: [100, 80] },
  ],
  eyes: [{ joint: 'head', x: 74, y: 70, r: 13, lid: 0.12 }, { joint: 'head', x: 126, y: 70, r: 13, lid: 0.12 }],
  mouths: [{ joint: 'head', x: 100, y: 101, w: 16 }],
};

const goat: Figure = {
  id: 'goat',
  joints: { ...base([100, 116]), beard: { parent: 'head', pivot: [100, 114] }, ...twins('arm', 'root', 80, 150), ...twins('ear', 'head', 66, 58) },
  parts: [
    { joint: 'body', tone: 'coat', d: 'M58 192 C48 150 64 108 100 108 C136 108 152 150 142 192 Z', flow: [100, 96] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M70 150 C64 164 64 180 66 194 L88 194 C89 178 89 162 86 150 Z', flow: [78, 140] },
    { joint: 'head', twin: 'head', tone: 'gold', d: 'M84 46 C78 12 44 -2 18 18 C10 26 14 36 22 32 C42 24 58 32 62 56 Z', flow: [50, 60] },
    { joint: 'earL', twin: 'earR', tone: 'dark', d: 'M70 52 C44 44 18 56 10 78 C32 90 58 82 72 70 Z', flow: [70, 60] },
    { joint: 'beard', tone: 'cream', d: 'M82 108 L118 108 L106 152 L94 152 Z', flow: [100, 90] },
    { joint: 'head', tone: 'coat', d: 'M60 54 C60 34 80 27 100 27 C120 27 140 34 140 54 C140 82 130 118 100 122 C70 118 60 82 60 54 Z', flow: [100, 20] },
    { joint: 'head', tone: 'cream', d: 'M74 98 C74 84 86 80 100 80 C114 80 126 84 126 98 C126 114 114 122 100 122 C86 122 74 114 74 98 Z', flow: [100, 80] },
    { joint: 'head', tone: 'light', d: 'M80 32 C88 20 112 20 120 32 L108 38 L100 58 L92 38 Z', flow: [100, 10] },
    { joint: 'head', twin: 'head', tone: 'ink', d: 'M86 90 L94 93 L88 97 Z' },
    { joint: 'body', tone: 'gold', d: 'M88 160 C88 148 112 148 112 160 L116 172 L84 172 Z', flow: [100, 150] },
  ],
  eyes: [{ joint: 'head', x: 77, y: 64, r: 12, lid: 0.2 }, { joint: 'head', x: 123, y: 64, r: 12, lid: 0.2 }],
  mouths: [{ joint: 'head', x: 100, y: 106, w: 18 }],
};

const crow: Figure = {
  id: 'crow',
  joints: { ...base([100, 100]), tuft: { parent: 'head', pivot: [98, 36] }, beak: { parent: 'head', pivot: [112, 72] }, ...twins('arm', 'root', 62, 116) },
  parts: [
    { joint: 'root', twin: 'root', tone: 'gold', d: 'M74 174 L92 174 L90 188 L100 194 L62 194 L76 188 Z', flow: [80, 170] },
    { joint: 'body', tone: 'coat', d: 'M52 144 C48 108 72 86 100 86 C128 86 152 108 148 144 C144 172 124 182 100 182 C76 182 56 172 52 144 Z', flow: [100, 80] },
    { joint: 'body', tone: 'light', d: 'M74 148 C74 122 86 110 100 110 C114 110 126 122 126 148 C126 168 114 176 100 176 C86 176 74 168 74 148 Z', flow: [100, 100] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M66 104 C34 116 22 150 30 184 L46 170 L50 182 L62 164 L70 170 C78 148 78 122 66 104 Z', flow: [66, 100] },
    { joint: 'tuft', tone: 'dark', d: 'M78 46 L62 14 L86 28 L88 0 L102 26 L122 4 L118 30 L138 22 L120 48 Z', flow: [100, 50] },
    { joint: 'head', tone: 'coat', d: 'M58 68 C58 44 76 32 100 32 C124 32 142 44 142 68 C142 92 124 104 100 104 C76 104 58 92 58 68 Z', flow: [100, 80] },
    { joint: 'beak', tone: 'gold', d: 'M96 76 C104 68 120 66 134 68 C160 72 178 82 188 96 C162 98 124 100 100 90 Z', flow: [100, 80] },
  ],
  // Odd eyes that rarely look the same way.
  eyes: [{ joint: 'head', x: 80, y: 60, r: 16, lid: 0 }, { joint: 'head', x: 117, y: 56, r: 12, lid: 0.1 }],
  mouths: [{ joint: 'beak', x: 128, y: 92, w: 26 }],
};

const hamster: Figure = {
  id: 'hamster',
  joints: {
    ...base([100, 124]),
    ...twins('cheek', 'head', 62, 98),
    ...twins('ear', 'head', 56, 48),
    ...twins('arm', 'root', 62, 142),
    seed: { parent: 'root', pivot: [100, 160] },
  },
  parts: [
    { joint: 'body', tone: 'coat', d: 'M34 192 C22 140 54 104 100 104 C146 104 178 140 166 192 Z', flow: [100, 100] },
    { joint: 'body', tone: 'cream', d: 'M66 192 C60 156 74 132 100 132 C126 132 140 156 134 192 Z', flow: [100, 130] },
    { joint: 'earL', twin: 'earR', tone: 'dark', d: 'M36 54 C28 34 40 20 56 22 C72 24 80 38 72 54 Z', flow: [54, 50] },
    { joint: 'head', tone: 'coat', d: 'M34 86 C34 52 62 36 100 36 C138 36 166 52 166 86 C166 114 140 126 100 126 C60 126 34 114 34 86 Z', flow: [100, 40] },
    { joint: 'cheekL', twin: 'cheekR', tone: 'cream', d: 'M34 98 C34 82 46 74 62 74 C80 74 92 84 92 98 C92 114 80 124 62 124 C46 124 34 114 34 98 Z', flow: [62, 98] },
    { joint: 'head', tone: 'rose', d: 'M91 80 L109 80 L100 90 Z', flow: [100, 78] },
    { joint: 'head', tone: 'cream', d: 'M92 104 L108 104 L108 118 L92 118 Z', flow: [100, 90] },
    { joint: 'seed', tone: 'gold', d: 'M82 144 L118 142 L120 178 L84 180 Z', flow: [80, 140] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M44 138 C52 126 66 128 78 142 L92 154 C96 164 88 170 80 168 C64 166 48 156 44 138 Z', flow: [50, 130] },
  ],
  eyes: [{ joint: 'head', x: 72, y: 64, r: 11, lid: 0 }, { joint: 'head', x: 128, y: 64, r: 11, lid: 0 }],
  mouths: [{ joint: 'head', x: 100, y: 97, w: 18 }],
};

const owl: Figure = {
  id: 'owl',
  joints: { ...base([100, 104]), ...twins('arm', 'root', 52, 116), ...twins('ear', 'head', 60, 44) },
  parts: [
    { joint: 'root', twin: 'root', tone: 'gold', d: 'M66 184 L94 184 L98 195 L62 195 Z', flow: [80, 180] },
    { joint: 'body', tone: 'coat', d: 'M48 188 C36 140 46 92 100 92 C154 92 164 140 152 188 Z', flow: [100, 90] },
    { joint: 'body', tone: 'light', d: 'M70 188 C64 150 74 118 100 118 C126 118 136 150 130 188 Z', flow: [100, 110] },
    { joint: 'body', tone: 'dark', d: 'M80 136 L90 136 L85 146 Z M96 136 L106 136 L101 146 Z M112 136 L122 136 L117 146 Z M88 152 L98 152 L93 162 Z M104 152 L114 152 L109 162 Z M80 168 L90 168 L85 178 Z M96 168 L106 168 L101 178 Z M112 168 L122 168 L117 178 Z' },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M52 110 C28 136 28 168 44 192 C58 176 68 148 66 120 Z', flow: [60, 100] },
    { joint: 'earL', twin: 'earR', tone: 'dark', d: 'M42 66 L30 10 L86 40 Z', flow: [60, 60] },
    { joint: 'head', tone: 'coat', d: 'M38 74 C38 44 62 32 100 32 C138 32 162 44 162 74 C162 104 136 114 100 114 C64 114 38 104 38 74 Z', flow: [100, 40] },
    { joint: 'head', twin: 'head', tone: 'cream', d: 'M42 74 C42 57 55 44 72 44 C89 44 100 57 100 74 C100 91 89 104 72 104 C55 104 42 91 42 74 Z', flow: [72, 74] },
    { joint: 'head', tone: 'gold', d: 'M90 78 L110 78 L100 100 Z', flow: [100, 76] },
  ],
  eyes: [{ joint: 'head', x: 72, y: 74, r: 19, lid: 0.1 }, { joint: 'head', x: 128, y: 74, r: 19, lid: 0.1 }],
  mouths: [],
};

const crab: Figure = {
  id: 'crab',
  joints: {
    ...base([100, 110]),
    ...twins('arm', 'root', 56, 126),
    clawL: { parent: 'armL', pivot: [34, 96] },
    clawR: { parent: 'armR', pivot: [166, 96] },
    jawL: { parent: 'clawL', pivot: [30, 80] },
    jawR: { parent: 'clawR', pivot: [170, 80] },
    ...twins('eye', 'head', 82, 96),
    ...twins('leg', 'root', 60, 150),
  },
  parts: [
    { joint: 'legL', twin: 'legR', tone: 'dark', d: 'M56 138 L22 148 L10 184 L18 186 L30 156 L58 150 Z M60 150 L36 166 L30 194 L39 194 L46 172 L66 162 Z M70 158 L56 176 L56 196 L65 196 L66 180 L80 168 Z' },
    { joint: 'eyeL', twin: 'eyeR', tone: 'dark', d: 'M74 100 L70 50 L84 48 L92 98 Z', flow: [80, 40] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M62 138 L24 108 L36 88 L70 116 Z', flow: [70, 130] },
    { joint: 'clawL', twin: 'clawR', tone: 'coat', d: 'M26 102 C2 96 -8 64 14 38 C20 32 28 32 28 40 C28 54 32 62 46 72 C52 88 44 104 26 102 Z', flow: [30, 80] },
    { joint: 'jawL', twin: 'jawR', tone: 'light', d: 'M30 84 C46 88 66 72 62 42 C60 32 52 32 50 40 C48 54 40 62 26 70 Z', flow: [30, 80] },
    { joint: 'body', tone: 'coat', d: 'M36 132 C36 100 64 88 100 88 C136 88 164 100 164 132 C164 160 134 172 100 172 C66 172 36 160 36 132 Z', flow: [100, 180] },
    { joint: 'body', tone: 'dark', d: 'M66 104 C80 94 120 94 134 104 C122 102 112 110 100 110 C88 110 78 102 66 104 Z', flow: [100, 180] },
    { joint: 'body', tone: 'cream', d: 'M62 148 C74 138 126 138 138 148 C130 164 116 168 100 168 C84 168 70 164 62 148 Z', flow: [100, 130] },
  ],
  eyes: [{ joint: 'eyeL', x: 77, y: 46, r: 15, lid: 0.15 }, { joint: 'eyeR', x: 123, y: 46, r: 15, lid: 0.15 }],
  mouths: [{ joint: 'body', x: 100, y: 130, w: 26 }],
};

const fox: Figure = {
  id: 'fox',
  joints: { ...base([100, 116]), tail: { parent: 'root', pivot: [128, 184] }, ...twins('arm', 'root', 80, 150), ...twins('ear', 'head', 64, 48) },
  parts: [
    { joint: 'tail', tone: 'coat', d: 'M122 192 C176 202 206 164 194 116 C190 96 172 90 168 106 C162 138 146 150 124 162 Z', flow: [140, 200] },
    { joint: 'tail', tone: 'cream', d: 'M196 128 C196 100 172 86 168 106 C166 120 162 130 156 138 C172 142 188 138 196 128 Z', flow: [140, 200] },
    { joint: 'body', tone: 'coat', d: 'M64 192 C56 150 70 108 100 108 C130 108 144 150 136 192 Z', flow: [100, 100] },
    { joint: 'body', tone: 'cream', d: 'M80 112 L100 168 L120 112 C110 104 90 104 80 112 Z', flow: [100, 90] },
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M72 150 C64 164 64 182 66 194 L88 194 C90 178 90 160 86 150 Z', flow: [78, 140] },
    { joint: 'earL', twin: 'earR', tone: 'coat', d: 'M42 70 L34 4 L90 40 Z', flow: [60, 60] },
    { joint: 'earL', twin: 'earR', tone: 'dark', d: 'M42 36 L34 4 L60 21 Z', flow: [60, 60] },
    { joint: 'head', tone: 'coat', d: 'M28 60 C46 42 74 34 100 34 C126 34 154 42 172 60 C156 90 126 114 100 126 C74 114 44 90 28 60 Z', flow: [100, 20] },
    { joint: 'head', twin: 'head', tone: 'cream', d: 'M28 60 C52 66 76 78 86 94 C90 104 96 114 100 126 C74 114 44 90 28 60 Z', flow: [30, 40] },
    { joint: 'head', tone: 'ink', d: 'M90 112 L110 112 L100 127 Z' },
  ],
  eyes: [{ joint: 'head', x: 72, y: 68, r: 13, lid: 0.45 }, { joint: 'head', x: 128, y: 68, r: 13, lid: 0.45 }],
  mouths: [{ joint: 'head', x: 100, y: 100, w: 20 }],
};

const HEAD = 'M72 50 C72 32 84 23 100 23 C116 23 128 32 128 50 C128 68 116 80 100 80 C84 80 72 68 72 50 Z';
const dragon: Figure = {
  id: 'dragon',
  joints: {
    root: ROOT,
    body: { parent: 'root', pivot: [100, 192] },
    head: { parent: 'root', pivot: [100, 140] },
    ...twins('head', 'root', 74, 146),
    ...twins('arm', 'root', 58, 158),
  },
  parts: [
    { joint: 'armL', twin: 'armR', tone: 'dark', d: 'M66 156 C46 146 18 150 0 126 C0 156 10 174 24 184 L30 172 L42 186 L50 174 L66 180 Z', flow: [66, 160] },
    { joint: 'headL', twin: 'headR', tone: 'coat', d: 'M72 160 C48 140 34 122 28 100 L56 90 C64 108 78 124 94 140 Z', flow: [80, 60] },
    { joint: 'headL', twin: 'headR', tone: 'gold', d: 'M22 72 L10 52 L30 58 Z M50 58 L56 38 L64 64 Z', flow: [40, 80] },
    { joint: 'headL', twin: 'headR', tone: 'coat', d: 'M12 82 C12 66 24 57 39 57 C54 57 66 66 66 82 C66 98 54 108 39 108 C24 108 12 98 12 82 Z', flow: [39, 60] },
    { joint: 'headL', twin: 'headR', tone: 'light', d: 'M20 94 C26 88 52 88 58 94 C54 104 48 108 39 108 C30 108 24 104 20 94 Z', flow: [39, 80] },
    { joint: 'body', tone: 'coat', d: 'M48 192 C40 154 60 126 100 126 C140 126 160 154 152 192 Z', flow: [100, 110] },
    { joint: 'head', tone: 'coat', d: 'M82 148 C80 116 84 92 86 72 L114 72 C116 92 120 116 118 148 Z', flow: [100, 60] },
    { joint: 'body', tone: 'light', d: 'M74 192 C70 164 80 140 100 140 C120 140 130 164 126 192 Z', flow: [100, 110] },
    { joint: 'head', twin: 'head', tone: 'gold', d: 'M78 34 L66 6 L94 26 Z', flow: [90, 40] },
    { joint: 'head', tone: 'coat', d: HEAD, flow: [100, 26] },
    { joint: 'head', tone: 'light', d: 'M80 62 C86 56 114 56 120 62 C116 74 110 80 100 80 C90 80 84 74 80 62 Z', flow: [100, 50] },
  ],
  eyes: [
    { joint: 'headL', x: 30, y: 76, r: 8, lid: 0.2 }, { joint: 'headL', x: 49, y: 76, r: 8, lid: 0.2 },
    { joint: 'headR', x: 151, y: 76, r: 8, lid: 0.2 }, { joint: 'headR', x: 170, y: 76, r: 8, lid: 0.2 },
    { joint: 'head', x: 88, y: 44, r: 10, lid: 0.2 }, { joint: 'head', x: 112, y: 44, r: 10, lid: 0.2 },
  ],
  mouths: [{ joint: 'headL', x: 39, y: 97, w: 14 }, { joint: 'headR', x: 161, y: 97, w: 14 }, { joint: 'head', x: 100, y: 67, w: 18 }],
};

export const FIGURES: Record<FigureId, Figure> = { cat, goat, crow, hamster, owl, crab, fox, dragon };

/** Bot level → its figure. The figure shows how the bot plays (docs/decisions.md). */
export const BOT_FIGURES: Record<BotLevel, FigureId> = { 0: 'crow', 1: 'hamster', 2: 'owl', 3: 'crab', 4: 'fox', 5: 'dragon' };
/** People: the first and the second player. */
export const HUMAN_FIGURES: readonly [FigureId, FigureId] = ['cat', 'goat'];
