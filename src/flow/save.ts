/** Persistent progress, stored through the never-throwing Store. */
import { Store } from '../engine/storage';
import { LOG } from '../content/log';
import { RESIDENTS, type Resident } from '../content/residents';

export type MotionSetting = 'auto' | 'reduced' | 'full';

export interface SaveData {
  v: 1;
  bestOvertime: number;
  storyFinished: boolean;
  goodEnding: boolean;
  badEnding: boolean;
  /** Unlocked Incident Log entry ids. */
  log: string[];
  muted: boolean;
  motion: MotionSetting;
  /** First run: the title goes straight into Act 1 after the unboxing. */
  introDone: boolean;
  /** Lesson cards already read once (afterwards they auto-dismiss). */
  cardsSeen: string[];
  /** Log entries opened at least once (the rest wear a NEW tag). */
  logRead: string[];
  /** Residents whose arrival has been celebrated in Town. */
  residentsMet: string[];
  /** Best story rank index (0 = best), or -1. */
  bestRank: number;
}

export const DEFAULT_SAVE: SaveData = {
  v: 1, bestOvertime: 0, storyFinished: false, goodEnding: false, badEnding: false, log: [], muted: false, motion: 'auto',
  introDone: false, cardsSeen: [], logRead: [], residentsMet: [], bestRank: -1,
};

const LISTS = ['log', 'cardsSeen', 'logRead', 'residentsMet'] as const;

export class Progress {
  data: SaveData;
  constructor(private store: Store) {
    const raw = store.get<Partial<SaveData>>('save', {});
    this.data = { ...DEFAULT_SAVE, ...(raw && typeof raw === 'object' ? raw : {}), v: 1 };
    // copy the lists so the shared DEFAULT_SAVE arrays are never mutated
    for (const k of LISTS) this.data[k] = Array.isArray(this.data[k]) ? this.data[k].filter((x) => typeof x === 'string') : [];
    if (!['auto', 'reduced', 'full'].includes(this.data.motion)) this.data.motion = 'auto';
  }

  /** Adds `id` to a list field; returns true if it was new. */
  mark(list: (typeof LISTS)[number], id: string): boolean {
    const arr = this.data[list];
    if (arr.includes(id)) return false;
    arr.push(id);
    this.save();
    return true;
  }

  /** Forget everything except the sound and motion settings. */
  reset(): void {
    const { muted, motion } = this.data;
    this.data = { ...DEFAULT_SAVE, log: [], cardsSeen: [], logRead: [], residentsMet: [], muted, motion };
    this.save();
  }

  recordRank(rank: number): boolean {
    if (this.data.bestRank < 0 || rank < this.data.bestRank) {
      this.data.bestRank = rank;
      this.save();
      return true;
    }
    return false;
  }

  /** Unlocked residents not yet welcomed in Town. */
  newResidents(): Resident[] {
    return this.residents().filter((x) => x.unlocked && x.r.unlock.kind !== 'start' && !this.data.residentsMet.includes(x.r.id)).map((x) => x.r);
  }

  save(): void {
    this.store.set('save', this.data);
  }

  /** Returns true if this unlocked something new. */
  unlockLog(id: string): boolean {
    if (this.data.log.includes(id) || !LOG.some((e) => e.id === id)) return false;
    this.data.log.push(id);
    this.save();
    return true;
  }

  get logComplete(): boolean {
    return LOG.every((e) => this.data.log.includes(e.id));
  }

  recordOvertime(score: number): boolean {
    if (score > this.data.bestOvertime) {
      this.data.bestOvertime = score;
      this.save();
      return true;
    }
    return false;
  }

  set<K extends keyof SaveData>(k: K, v: SaveData[K]): void {
    this.data[k] = v;
    this.save();
  }

  isUnlocked(r: Resident): boolean {
    const u = r.unlock, d = this.data;
    switch (u.kind) {
      case 'start': return true;
      case 'overtime': return d.bestOvertime >= u.score;
      case 'story': return d.storyFinished;
      case 'good-ending': return d.goodEnding;
      case 'log-full': return this.logComplete;
    }
  }

  residents(): { r: Resident; unlocked: boolean }[] {
    return RESIDENTS.map((r) => ({ r, unlocked: this.isUnlocked(r) }));
  }
}
