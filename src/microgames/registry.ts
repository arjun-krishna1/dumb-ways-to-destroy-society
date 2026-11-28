/**
 * The one list of microgames. Add yours here (keep the import list alphabetical by id).
 * Story acts and Overtime pick from this list automatically.
 */
import { alarmlock } from './alarmlock';
import { balance } from './balance';
import { copypaste } from './copypaste';
import { keyring } from './keyring';
import { literal } from './literal';
import { numbergoup } from './numbergoup';
import { offswitch } from './offswitch';
import { partyhats } from './partyhats';
import { readroom } from './readroom';
import { rubberstamp } from './rubberstamp';
import { sabotage } from './sabotage';
import { shipit } from './shipit';
import { sweetspot } from './sweetspot';
import { swisscheese } from './swisscheese';
import { testday } from './testday';
import type { ActNumber, MicrogameDef } from './types';

export const MICROGAMES: readonly MicrogameDef[] = [alarmlock, balance, copypaste, keyring, literal, numbergoup, offswitch, partyhats, readroom, rubberstamp, sabotage, shipit, sweetspot, swisscheese, testday];

export function getGame(id: string): MicrogameDef | undefined {
  return MICROGAMES.find((g) => g.meta.id === id);
}

export function gamesForAct(act: ActNumber): MicrogameDef[] {
  return MICROGAMES.filter((g) => g.meta.act === act);
}
