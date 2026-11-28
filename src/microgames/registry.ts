/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
import { copypaste } from './copypaste';
import { literal } from './literal';
import { offswitch } from './offswitch';
import { rubberstamp } from './rubberstamp';
import { sweetspot } from './sweetspot';
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [copypaste, literal, offswitch, rubberstamp, sweetspot];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
