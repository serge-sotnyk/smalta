import type { SkinId } from '../game/storage.ts';
import { paper } from './paper.ts';
import type { Skin } from './skin.ts';
import { smalta } from './smalta.ts';
import { stitch } from './stitch.ts';

export const SKINS: Record<SkinId, Skin> = { smalta, stitch, paper };
