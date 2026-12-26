// What the browser remembers: the settings and the unfinished game. The site
// shares its origin with other projects, so every key starts with "smalta".

import { LEVELS, type BotLevel } from '../core/levels.ts';
import { COLOR_COUNTS, FROM_SIX, parseRecord, SIZES, type BoardSize, type ColorCount, type GameRecord } from '../core/record.ts';

export type Mode = 'bot' | 'two' | 'watch';
export type SkinId = 'smalta' | 'stitch' | 'paper';
/** Who moves first against the computer: by lot, the person, the bot. */
export type FirstMove = 'lot' | 'me' | 'rival';
export const FIRST_MOVES: readonly FirstMove[] = ['lot', 'me', 'rival'];
export type LanguageSetting = 'auto' | 'uk' | 'en';
export const MODES: readonly Mode[] = ['bot', 'two', 'watch'];
export const SKIN_IDS: readonly SkinId[] = ['smalta', 'stitch', 'paper'];
export const PACES = [1, 2, 3, 4] as const;
export type Pace = (typeof PACES)[number];
/** Steps of a volume control: 1 (quiet) .. VOLUMES (full). */
export const VOLUMES = 5;

export interface SoundSetting {
  on: boolean;
  volume: number;
}

export interface Settings {
  /** 2 since there are ten levels; without it a level is one of six. */
  version: 2;
  mode: Mode;
  /** The opponent in a game against the computer. */
  level: BotLevel;
  first: FirstMove;
  /** The two bots of a computer-against-computer game. */
  watch: [BotLevel, BotLevel];
  pace: Pace;
  n: BoardSize;
  colors: ColorCount;
  icons: boolean;
  skin: SkinId;
  language: LanguageSetting;
  effects: SoundSetting;
  music: SoundSetting;
}

export const DEFAULTS: Settings = {
  version: 2,
  mode: 'bot',
  level: 1,
  first: 'lot',
  watch: [7, 5],
  pace: 2,
  n: 16,
  colors: 7,
  icons: false,
  skin: 'smalta',
  language: 'auto',
  effects: { on: true, volume: 4 },
  music: { on: true, volume: 3 },
};

const SETTINGS_KEY = 'smalta.settings';
export const GAME_KEY = 'smalta.game';

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T => (list.includes(value as T) ? (value as T) : fallback);
const level = (value: unknown, fallback: BotLevel): BotLevel => oneOf(LEVELS.map((_, i) => i as BotLevel), value, fallback);
const sound = (value: unknown, fallback: SoundSetting): SoundSetting => {
  const s = (value ?? {}) as Partial<SoundSetting>;
  return {
    on: typeof s.on === 'boolean' ? s.on : fallback.on,
    volume: Number.isInteger(s.volume) && s.volume! >= 1 && s.volume! <= VOLUMES ? s.volume! : fallback.volume,
  };
};

/** Any stored value is checked on its own, so one bad field does not lose the rest. */
export function parseSettings(data: unknown): Settings {
  const s = (typeof data === 'object' && data !== null ? data : {}) as Partial<Record<keyof Settings, unknown>>;
  const now = (v: unknown): unknown => (s.version === 2 ? v : FROM_SIX[v as number]);
  const watch = Array.isArray(s.watch) ? s.watch.map(now) : [];
  return {
    version: 2,
    mode: oneOf(MODES, s.mode, DEFAULTS.mode),
    level: level(now(s.level), DEFAULTS.level),
    first: oneOf(FIRST_MOVES, s.first, DEFAULTS.first),
    watch: [level(watch[0], DEFAULTS.watch[0]), level(watch[1], DEFAULTS.watch[1])],
    pace: oneOf(PACES, s.pace, DEFAULTS.pace),
    n: oneOf(SIZES, s.n, DEFAULTS.n),
    colors: oneOf(COLOR_COUNTS, s.colors, DEFAULTS.colors),
    icons: s.icons === true,
    skin: oneOf(SKIN_IDS, s.skin, DEFAULTS.skin),
    language: oneOf(['auto', 'uk', 'en'] as const, s.language, DEFAULTS.language),
    effects: sound(s.effects, DEFAULTS.effects),
    music: sound(s.music, DEFAULTS.music),
  };
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null; // damaged, or storage is blocked
  }
}

function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked (private mode): the choice just is not kept.
  }
}

export const loadSettings = (): Settings => parseSettings(read(SETTINGS_KEY));
export const saveSettings = (s: Settings): void => write(SETTINGS_KEY, s);
export const loadGame = (): GameRecord | null => parseRecord(read(GAME_KEY));
/** null forgets the game: it is finished. */
export const saveGame = (r: GameRecord | null): void => write(GAME_KEY, r);
