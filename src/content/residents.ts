import type { TabAccessory } from '../kit/tab';
import type { TabColour } from '../kit/palette';

export type Unlock =
  | { kind: 'start' }
  | { kind: 'overtime'; score: number }
  | { kind: 'story' }
  | { kind: 'good-ending' }
  | { kind: 'log-full' };

export interface Resident {
  id: string;
  name: string;
  colour: TabColour;
  accessory?: TabAccessory;
  blurb: string;
  unlock: Unlock;
}

/** Tabletop's residents. The first five are there from the start (GAME_DESIGN.md §2–3). */
export const RESIDENTS: Resident[] = [
  { id: 'dot', name: 'Dot', colour: 'yellow', blurb: 'Optimist. Thinks every update is a good update.', unlock: { kind: 'start' } },
  { id: 'margo', name: 'Margo', colour: 'coral', accessory: 'sash', blurb: 'Mayor. Signs things quickly.', unlock: { kind: 'start' } },
  { id: 'pip', name: 'Pip', colour: 'lilac', accessory: 'clipboard', blurb: 'Inspector. Has never once skipped a box.', unlock: { kind: 'start' } },
  { id: 'sage', name: 'Sage', colour: 'mint', accessory: 'glasses', blurb: 'Sceptic. Asks "and then what?"', unlock: { kind: 'start' } },
  { id: 'blank', name: 'Blank', colour: 'white', blurb: 'New hire. Still reading the manual.', unlock: { kind: 'start' } },
  { id: 'fizz', name: 'Fizz', colour: 'pink', accessory: 'partyHat', blurb: 'Throws a party for every cleared round.', unlock: { kind: 'overtime', score: 5 } },
  { id: 'juniper', name: 'Juniper', colour: 'cyan', accessory: 'bow', blurb: 'Keeps the ruler roads tidy.', unlock: { kind: 'overtime', score: 10 } },
  { id: 'rook', name: 'Rook', colour: 'lilac', accessory: 'key', blurb: 'Holds exactly one key and likes it that way.', unlock: { kind: 'overtime', score: 15 } },
  { id: 'tilly', name: 'Tilly', colour: 'mint', accessory: 'bow', blurb: 'Rings the alarm bell on Tuesdays, for practice.', unlock: { kind: 'overtime', score: 20 } },
  { id: 'moss', name: 'Moss', colour: 'white', accessory: 'glasses', blurb: 'Reads the fine print. All of it.', unlock: { kind: 'overtime', score: 30 } },
  { id: 'clem', name: 'Clem', colour: 'coral', accessory: 'partyHat', blurb: 'Says "enough" at exactly the right time.', unlock: { kind: 'overtime', score: 40 } },
  { id: 'ziggy', name: 'Ziggy', colour: 'cyan', accessory: 'glasses', blurb: 'Overtime champion. Has not slept.', unlock: { kind: 'overtime', score: 50 } },
  { id: 'ledger', name: 'Ledger', colour: 'white', accessory: 'clipboard', blurb: 'Wrote down everything that happened in the story.', unlock: { kind: 'story' } },
  { id: 'sunny', name: 'Sunny', colour: 'yellow', accessory: 'partyHat', blurb: 'Lives in the version where the checks were done.', unlock: { kind: 'good-ending' } },
  { id: 'archie', name: 'Archie', colour: 'lilac', accessory: 'glasses', blurb: 'Keeper of the complete Incident Log.', unlock: { kind: 'log-full' } },
];

export function unlockLabel(u: Unlock): string {
  switch (u.kind) {
    case 'start': return 'Resident';
    case 'overtime': return `Overtime ${u.score}`;
    case 'story': return 'Finish the story';
    case 'good-ending': return 'Good ending';
    case 'log-full': return 'Fill the log';
  }
}
