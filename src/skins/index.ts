import type { SkinId } from '../game/storage.ts';
import { smalta } from './smalta.ts';
import type { Skin } from './skin.ts';

export const SKINS: Record<SkinId, Skin> = { smalta, stitch: smalta, paper: smalta };
