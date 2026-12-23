// Placeholder until the sound stage: the interface the page already uses.
import type { MatchEvent } from '../game/match.ts';
import type { SoundSetting } from '../game/storage.ts';
import type { Voice } from './voices.ts';

export class Sound {
  configure(_o: { effects: SoundSetting; music: SoundSetting; voice: Voice }): void {}
  /** Call from a press: browsers allow sound only then. */
  unlock(): void {}
  startMusic(): void {}
  stopMusic(): void {}
  ui(_kind: 'move' | 'press' | 'back'): void {}
  handle(_e: MatchEvent, _person: 0 | 1 | null): void {}
}
