/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
import { literal } from './literal';
import { numbergoup } from './numbergoup';
import { offswitch } from './offswitch';
import { partyhats } from './partyhats';
import { readroom } from './readroom';
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [literal, numbergoup, offswitch, partyhats, readroom];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
