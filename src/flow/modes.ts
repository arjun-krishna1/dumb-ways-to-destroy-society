/**
 * Pure run logic for Story, Overtime and single-game ("#g-<id>") modes. No DOM, no drawing —
 * the run scene asks `next()` what to show and `report()`s each microgame's outcome.
 */
import { Rng } from '../engine/rng';
import type { TokenState } from '../kit/hud';
import type { ActNumber, Outcome, Tier } from '../microgames/types';

export interface GameInfo {
  id: string;
  act: ActNumber | 'bonus';
}

export interface GameStep {
  kind: 'game';
  id: string;
  tier: Tier;
  baseDuration: number;
  tempo: number;
  act: ActNumber;
  ottoVersion: 1 | 2 | 3;
  seed: number;
  /** 1-based position in the act (story) or game count (overtime). */
  index: number;
  total: number;
  /** Small label for the prompt card, e.g. "ACT 1 · 2/5". */
  label: string;
}

export type Step =
  | GameStep
  | { kind: 'interstitial'; version: 2 | 3 }
  | { kind: 'act3-rule' }
  | { kind: 'ending'; which: 'good' | 'bad' }
  | { kind: 'results'; reason: 'tidy-up' | 'overtime' };

export interface RunMode {
  readonly kind: 'story' | 'overtime' | 'single';
  next(): Step;
  report(id: string, outcome: Outcome): void;
  tokens(): TokenState[];
  readonly score: number;
  /** Ids played this run (for log unlocks on the results screen). */
  readonly played: string[];
  /** Otto's growth with tempo (Overtime). */
  ottoScale(): number;
}

export const RANKS = ['Spotless', 'Tidy', 'Mostly fine', 'Held together with tape'];

export const ACT_TIMER: Record<ActNumber, number> = { 1: 6.0, 2: 4.8, 3: 4.0 };
export const GAMES_PER_ACT = 5;

function tokenStates(left: number, max = 3): TokenState[] {
  return Array.from({ length: max }, (_, i) => (i < left ? 'full' : 'spent'));
}

type Entry = { type: 'game'; act: ActNumber; id: string; index: number; total: number } | { type: 'interstitial'; version: 2 | 3 } | { type: 'act3-rule' } | { type: 'good' };

export interface StoryOptions {
  startAct?: ActNumber;
  /**
   * While an act has no microgames registered yet, borrow every registered (non-bonus) game
   * at that act's tier so the whole flow stays playable during development.
   */
  fillEmptyActs?: boolean;
}

export class Story implements RunMode {
  readonly kind = 'story';
  private script: Entry[] = [];
  private i = -1;
  private rng: Rng;
  doOvers = 3;
  losses = 0;
  score = 0;
  played: string[] = [];
  cleared: string[] = [];
  private pendingStop: Step | null = null;
  private act3Start = 0;
  /** The act currently being played (or last entered). */
  act: ActNumber = 1;
  finished = false;

  constructor(private games: GameInfo[], seed: number, private opts: StoryOptions = {}) {
    this.rng = new Rng(seed);
    const start = opts.startAct ?? 1;
    for (let a = start as number; a <= 3; a++) {
      const act = a as ActNumber;
      if (act === 2 && start <= 1) this.script.push({ type: 'interstitial', version: 2 });
      if (act === 3) {
        if (start <= 2) this.script.push({ type: 'interstitial', version: 3 });
        this.script.push({ type: 'act3-rule' });
        this.act3Start = this.script.length;
      }
      this.script.push(...this.actGames(act));
    }
    this.script.push({ type: 'good' });
    if (start === 3) this.doOvers = 0;
  }

  /** Pool for an act, shuffled, up to five. */
  actPool(act: ActNumber): string[] {
    let pool = this.games.filter((g) => g.act === act).map((g) => g.id);
    if (!pool.length && this.opts.fillEmptyActs !== false) pool = this.games.filter((g) => g.act !== 'bonus').map((g) => g.id);
    return this.rng.shuffle(pool).slice(0, GAMES_PER_ACT);
  }

  private actGames(act: ActNumber): Entry[] {
    const ids = this.actPool(act);
    return ids.map((id, k) => ({ type: 'game', act, id, index: k + 1, total: ids.length }));
  }

  get inAct3(): boolean {
    return this.act === 3;
  }

  tokens(): TokenState[] {
    if (this.act === 3) return ['removed', 'removed', 'removed'];
    return tokenStates(this.doOvers);
  }

  ottoScale(): number {
    return 1;
  }

  report(id: string, outcome: Outcome): void {
    if (!this.played.includes(id)) this.played.push(id);
    if (outcome === 'win') {
      this.score++;
      this.cleared.push(id);
      return;
    }
    this.losses++;
    if (this.act === 3) this.pendingStop = { kind: 'ending', which: 'bad' };
    else if (this.doOvers > 0) this.doOvers--;
    else this.pendingStop = { kind: 'results', reason: 'tidy-up' };
  }

  next(): Step {
    if (this.pendingStop) {
      const s = this.pendingStop;
      this.pendingStop = null;
      return s;
    }
    this.i++;
    const e = this.script[this.i];
    if (!e || e.type === 'good') {
      this.finished = true;
      return { kind: 'ending', which: 'good' };
    }
    if (e.type === 'interstitial') return { kind: 'interstitial', version: e.version };
    if (e.type === 'act3-rule') {
      this.act = 3;
      this.doOvers = 0;
      return { kind: 'act3-rule' };
    }
    this.act = e.act;
    if (e.act === 3) this.doOvers = 0;
    return {
      kind: 'game', id: e.id, tier: e.act, baseDuration: ACT_TIMER[e.act], tempo: ACT_TIMER[1] / ACT_TIMER[e.act], act: e.act,
      ottoVersion: e.act, seed: this.rng.int(1, 2 ** 31 - 1), index: e.index, total: e.total, label: `ACT ${e.act} · ${e.index}/${e.total}`,
    };
  }

  /** "Try again" after the bad ending: a fresh Act 3. */
  restartAct3(): void {
    this.script = [...this.script.slice(0, this.act3Start), ...this.actGames(3), { type: 'good' }];
    this.i = this.act3Start - 1;
    this.act = 3;
    this.doOvers = 0;
    this.pendingStop = null;
    this.finished = false;
  }

  /** Rank awarded for clearing the story: 0 (best) to 3. */
  rankIndex(): number {
    return Math.min(3, this.losses);
  }

  rank(): string {
    return RANKS[this.rankIndex()];
  }
}

export class Overtime implements RunMode {
  readonly kind = 'overtime';
  private rng: Rng;
  playedCount = 0;
  score = 0;
  doOvers = 3;
  played: string[] = [];
  private last = '';
  private over = false;

  constructor(private games: GameInfo[], seed: number) {
    this.rng = new Rng(seed);
  }

  /** Timer ×0.93 every 4 games, floor 2.4 s. */
  timer(): number {
    return Math.max(2.4, ACT_TIMER[1] * Math.pow(0.93, Math.floor(this.playedCount / 4)));
  }

  /** Tier rises every 8 games, max 3. */
  tier(): Tier {
    return Math.min(3, 1 + Math.floor(this.playedCount / 8)) as Tier;
  }

  tokens(): TokenState[] {
    return tokenStates(this.doOvers);
  }

  ottoScale(): number {
    return ACT_TIMER[1] / this.timer();
  }

  report(id: string, outcome: Outcome): void {
    this.playedCount++;
    if (!this.played.includes(id)) this.played.push(id);
    if (outcome === 'win') this.score++;
    else if (this.doOvers > 0) this.doOvers--;
    else this.over = true;
  }

  next(): Step {
    if (this.over) return { kind: 'results', reason: 'overtime' };
    const pool = this.games.length > 1 ? this.games.filter((g) => g.id !== this.last) : this.games;
    const pick = this.rng.pick(pool);
    this.last = pick.id;
    const tier = this.tier();
    const timer = this.timer();
    return {
      kind: 'game', id: pick.id, tier, baseDuration: timer, tempo: ACT_TIMER[1] / timer, act: tier, ottoVersion: tier,
      seed: this.rng.int(1, 2 ** 31 - 1), index: this.playedCount + 1, total: 0, label: `OVERTIME · ${this.score}`,
    };
  }
}

/** Dev mode: one game on loop (#g-<id>, #g-<id>-t3). Never ends. */
export class Single implements RunMode {
  readonly kind = 'single';
  private rng: Rng;
  score = 0;
  played: string[] = [];
  private n = 0;
  constructor(private id: string, private tierN: Tier, seed: number) {
    this.rng = new Rng(seed);
  }
  tokens(): TokenState[] {
    return tokenStates(3);
  }
  ottoScale(): number {
    return 1;
  }
  report(id: string, outcome: Outcome): void {
    if (!this.played.includes(id)) this.played.push(id);
    if (outcome === 'win') this.score++;
  }
  next(): Step {
    this.n++;
    const act = this.tierN as ActNumber;
    return {
      kind: 'game', id: this.id, tier: this.tierN, baseDuration: ACT_TIMER[act], tempo: ACT_TIMER[1] / ACT_TIMER[act], act,
      ottoVersion: act, seed: this.rng.int(1, 2 ** 31 - 1), index: this.n, total: 0, label: `PRACTICE · TIER ${this.tierN}`,
    };
  }
}
