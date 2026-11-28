/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
import { alarmlock } from './alarmlock';
import { literal } from './literal';
import { offswitch } from './offswitch';
import { swisscheese } from './swisscheese';
import { testday } from './testday';
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [alarmlock, literal, offswitch, swisscheese, testday];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
