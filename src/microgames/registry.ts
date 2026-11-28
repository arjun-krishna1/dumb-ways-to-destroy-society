/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
import { balance } from './balance';
import { keyring } from './keyring';
import { literal } from './literal';
import { offswitch } from './offswitch';
import { sabotage } from './sabotage';
import { shipit } from './shipit';
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [balance, keyring, literal, offswitch, sabotage, shipit];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
