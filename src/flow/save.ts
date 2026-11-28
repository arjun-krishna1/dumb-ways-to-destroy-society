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
}

export const DEFAULT_SAVE: SaveData = {
  v: 1, bestOvertime: 0, storyFinished: false, goodEnding: false, badEnding: false, log: [], muted: false, motion: 'auto',
};

export class Progress {
  data: SaveData;
  constructor(private store: Store) {
    const raw = store.get<Partial<SaveData>>('save', {});
    this.data = { ...DEFAULT_SAVE, ...(raw && typeof raw === 'object' ? raw : {}), v: 1 };
    if (!Array.isArray(this.data.log)) this.data.log = [];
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
