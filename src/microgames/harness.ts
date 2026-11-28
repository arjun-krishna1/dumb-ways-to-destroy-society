/**
 * Runs one microgame round: timer, resolution, gag phase, input routing, bot stepping,
 * particles and shake. Pure TypeScript (no DOM) so Vitest can drive it headlessly; the run
 * scene wraps it for the browser.
 *
 * Pacing rules the harness enforces for every game (docs/MICROGAME_API.md §2, §12):
 *   - Overtime: a game's fuse can't exceed base × OVERTIME_MAX_SCALE whatever its durationScale,
 *     and gags are time-compressed to ≤ OVERTIME_GAG.win / .lose real seconds.
 *   - Timeout judgement waits one step so a release queued in the same frame as the fuse
 *     expiring reaches the game first, and (optionally) while the game reports `inFlight()`.
 */
import { Gestures, type InputEvent, type KeyName, type RawType } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng, hashString } from '../engine/rng';
import { Shake } from '../engine/shake';
import type { SfxName, SfxOptions } from '../engine/sfx';
import { drawPlayWash } from '../kit/backdrop';
import { actTheme } from '../kit/palette';
import type { BotAction, BotScript } from './bot';
import type { ActNumber, Microgame, MicrogameContext, MicrogameDef, Outcome, Pace, Phase, ReleasePoint, ResolveCause, Tier } from './types';

/** Overtime: a game's fuse may be at most base fuse × this, whatever its durationScale. */
export const OVERTIME_MAX_SCALE = 1.25;
/** Overtime: real-time caps on the gag (the gag is played faster to fit, see `gagSpeed`). */
export const OVERTIME_GAG = { win: 1.2, lose: 1.5 } as const;
/** Longest the harness waits past the fuse for a game's `inFlight()` action to land. */
export const IN_FLIGHT_GRACE = 0.5;

// ---------------------------------------------------------------- run-level hints

/**
 * Per-game variant bags that persist across rounds within one run (story / overtime / practice).
 * `pick` never returns the same index twice running for a key, and walks a shuffled bag so every
 * variant is seen before one repeats. Deterministic for a given sequence of round seeds.
 */
export class VariantMemory {
  private bags = new Map<string, { count: number; bag: number[]; last: number }>();

  pick(key: string, count: number, rng: Rng): number {
    const n = Math.max(1, Math.floor(count));
    if (n === 1) return 0;
    let s = this.bags.get(key);
    if (!s || s.count !== n) {
      s = { count: n, bag: [], last: s?.count === n ? s.last : -1 };
      this.bags.set(key, s);
    }
    if (!s.bag.length) {
      s.bag = rng.shuffle(Array.from({ length: n }, (_, i) => i));
      if (s.bag[0] === s.last) [s.bag[0], s.bag[1]] = [s.bag[1], s.bag[0]];
    }
    const v = s.bag.shift()!;
    s.last = v;
    return v;
  }

  /** Last index handed out for a key (-1 if none). */
  last(key: string): number {
    return this.bags.get(key)?.last ?? -1;
  }
}

/** What the current run tells the harness (set by the RunMode in src/flow/modes.ts). */
export interface RunHints {
  pace: Pace;
  variants: VariantMemory | null;
}

let activeRun: RunHints | null = null;

/**
 * The RunMode currently feeding rounds marks itself active here (modes.ts does it on every
 * `next()`), so the harness picks up its pace and variant memory without the run scene having
 * to pass them. `RunConfig.pace` / `RunConfig.variants` override it explicitly.
 */
export function setActiveRun(h: RunHints | null): void {
  activeRun = h;
}

export function getActiveRun(): RunHints | null {
  return activeRun;
}

// ---------------------------------------------------------------- config

export interface RunConfig {
  tier: Tier;
  /** Base timer before the game's durationScale (e.g. 6.0 for Act 1). */
  baseDuration: number;
  seed: number;
  tempo?: number;
  act?: ActNumber;
  ottoVersion?: 1 | 2 | 3;
  reducedMotion?: boolean;
  sfx?: (name: SfxName, opts?: SfxOptions) => void;
  /** Where bot actions go. Default: straight into the gesture recogniser (headless). */
  inject?: (a: BotAction) => void;
  onResolve?: (outcome: Outcome, cause: ResolveCause) => void;
  /** Story, Overtime or practice pacing. Default: the active run's, else 'story'. */
  pace?: Pace;
  /** Variant memory for ctx.pickVariant. Default: the active run's, else none (pure from seed). */
  variants?: VariantMemory | null;
  /** Draw the figure/ground play wash under the game (default true when the game uses the act backdrop). */
  wash?: boolean;
}

/** The game's durationScale at a tier (1 if unset). */
export function durationScaleFor(def: MicrogameDef, tier: Tier): number {
  const s = def.meta.durationScale;
  return s === undefined ? 1 : typeof s === 'number' ? s : s[tier - 1];
}

/** Seconds on the fuse. In Overtime the scale is capped at OVERTIME_MAX_SCALE. */
export function durationFor(def: MicrogameDef, tier: Tier, base: number, pace: Pace = 'story'): number {
  const k = durationScaleFor(def, tier);
  return base * (pace === 'overtime' ? Math.min(k, OVERTIME_MAX_SCALE) : k);
}

/** Games whose durationScale exceeds the Overtime cap at some tier (their owners should cut content). */
export function overtimeOverCap(defs: readonly MicrogameDef[]): { id: string; scales: number[] }[] {
  return defs
    .map((d) => ({ id: d.meta.id, scales: ([1, 2, 3] as Tier[]).map((t) => durationScaleFor(d, t)) }))
    .filter((r) => r.scales.some((s) => s > OVERTIME_MAX_SCALE + 1e-9));
}

/** One line per round for tests and the debug overlay (newest last, capped). */
export interface RoundRecord {
  id: string;
  tier: Tier;
  pace: Pace;
  base: number;
  duration: number;
  scale: number;
  gagSeconds: number;
  gagReal: number | null;
  outcome: Outcome | null;
}

// ---------------------------------------------------------------- the run

export class MicrogameRun {
  /** The most recent rounds (all runs on the page), newest last. */
  static readonly history: RoundRecord[] = [];

  readonly def: MicrogameDef;
  readonly game: Microgame;
  readonly ctx: MicrogameContext;
  readonly fx: Particles;
  readonly shake: Shake;
  readonly duration: number;
  /** Gag length in game seconds (what ctx.gagDuration reports). */
  readonly gagDuration: number;
  readonly pace: Pace;
  phase: Phase = 'play';
  outcome: Outcome | null = null;
  cause: ResolveCause | null = null;
  /** Game seconds since play began (the gag may run faster than real time in Overtime). */
  time = 0;
  /** Game seconds since resolution. */
  gagTime = 0;
  /** Real seconds since resolution. */
  gagReal = 0;
  /** Events seen (for tests / debug). */
  readonly log: string[] = [];
  /** Last pointer release this round, in stage coordinates. */
  lastRelease: ReleasePoint | null = null;
  private gestures: Gestures;
  private bot: BotScript | null = null;
  private keyTarget: { x: number; y: number } | null = null;
  /** Where the bot's pointer is pressed, so a press cut short by resolution can be released. */
  private botDown: { x: number; y: number } | null = null;
  private cfg: RunConfig;
  private speed = 1;
  /** Game time at which the fuse ran out (judgement pending), or null. */
  private expiredAt: number | null = null;
  /** A press that began after the fuse ran out: none of its events reach the game. */
  private lateDown = false;
  private record: RoundRecord;
  private variantPicks = new Map<string, number>();
  private wash: boolean;

  constructor(def: MicrogameDef, cfg: RunConfig) {
    this.def = def;
    this.cfg = cfg;
    const hints = getActiveRun();
    this.pace = cfg.pace ?? hints?.pace ?? 'story';
    const variants = cfg.variants !== undefined ? cfg.variants : hints?.variants ?? null;
    const rng = new Rng(cfg.seed);
    const reduced = !!cfg.reducedMotion;
    this.fx = new Particles(rng.fork('fx'), () => reduced);
    this.shake = new Shake(() => reduced);
    this.duration = durationFor(def, cfg.tier, cfg.baseDuration, this.pace);
    this.gagDuration = Math.min(2, def.meta.gagSeconds ?? 1.8) * (reduced ? 0.7 : 1);
    this.wash = cfg.wash ?? def.meta.backdrop !== 'none';
    this.gestures = new Gestures((e) => this.route(e));
    this.record = {
      id: def.meta.id, tier: cfg.tier, pace: this.pace, base: cfg.baseDuration, duration: this.duration,
      scale: durationScaleFor(def, cfg.tier), gagSeconds: this.gagDuration, gagReal: null, outcome: null,
    };
    MicrogameRun.history.push(this.record);
    if (MicrogameRun.history.length > 200) MicrogameRun.history.shift();
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const run = this;
    const sfx = cfg.sfx ?? (() => {});
    this.ctx = {
      rng: rng.fork('game'),
      tier: cfg.tier,
      duration: this.duration,
      tempo: cfg.tempo ?? 1,
      act: cfg.act ?? (def.meta.act === 'bonus' ? 1 : def.meta.act),
      ottoVersion: cfg.ottoVersion ?? 1,
      reducedMotion: reduced,
      pace: this.pace,
      get time() { return run.time; },
      get timeLeft() { return run.phase === 'play' ? Math.max(0, run.duration - run.time) : 0; },
      get progress() { return Math.min(1, run.time / run.duration); },
      get phase() { return run.phase; },
      get outcome() { return run.outcome; },
      get gagTime() { return run.gagTime; },
      gagDuration: this.gagDuration,
      get gagSpeed() { return run.phase === 'play' ? run.gagSpeedFor('win') : run.speed; },
      get lastRelease() { return run.lastRelease; },
      win: () => run.resolve('win', 'player'),
      lose: () => run.resolve('lose', 'player'),
      sfx: (n, o) => {
        run.log.push('sfx:' + n);
        sfx(n, o);
      },
      fx: this.fx,
      shake: (a) => run.shake.add(a),
      pointer: this.gestures.state,
      pickVariant: (key, count) => {
        const n = Math.max(1, Math.floor(count));
        const hit = run.variantPicks.get(key);
        if (hit !== undefined && hit < n) return hit;
        const vr = new Rng((cfg.seed ^ hashString(`${def.meta.id}:${key}`)) >>> 0);
        const v = variants ? variants.pick(`${def.meta.id}:${key}`, n, vr) : vr.int(0, n - 1);
        run.variantPicks.set(key, v);
        return v;
      },
    };
    this.game = def.create(this.ctx);
  }

  /** Real-time gag speed-up for an outcome: 1 except in Overtime, where long gags are compressed. */
  private gagSpeedFor(o: Outcome): number {
    if (this.pace !== 'overtime') return 1;
    const cap = OVERTIME_GAG[o];
    return this.gagDuration > cap ? this.gagDuration / cap : 1;
  }

  /** Real seconds the gag lasts (after Overtime compression). */
  get gagRealDuration(): number {
    return this.gagDuration / (this.outcome ? this.speed : this.gagSpeedFor('win'));
  }

  /** Start the scripted bot for this round. */
  startBot(outcome: Outcome): void {
    this.bot = this.game.bot(outcome);
    this.bot.next(0);
  }

  get botActive(): boolean {
    return !!this.bot;
  }

  /** Raw pointer from the DOM (already in stage coordinates) or from a headless bot. */
  pointer(type: RawType, x: number, y: number, fromKey = false): void {
    this.gestures.feed(type, x, y, fromKey);
  }

  key(k: KeyName): void {
    if (this.phase !== 'play') return;
    if (this.game.onKey?.(k)) return;
    if (k === 'primary') {
      const p = this.game.primaryTarget?.();
      if (!p) return;
      this.keyTarget = p;
      this.gestures.feed('move', p.x, p.y, true);
      this.gestures.feed('down', p.x, p.y, true);
    } else if (k === 'primaryUp' && this.keyTarget) {
      const p = this.keyTarget;
      this.keyTarget = null;
      this.gestures.feed('up', p.x, p.y, true);
    }
  }

  private route(e: InputEvent): void {
    if (this.phase !== 'play') return;
    if (this.expiredAt !== null) {
      // the fuse is out: finish the press already in progress, but start nothing new
      if (e.type === 'down') this.lateDown = true;
      if (this.lateDown) return; // (its up / tap / dragend are dropped too)
    }
    if (e.type === 'up') this.lastRelease = { x: e.x, y: e.y, time: this.time, dragged: this.gestures.state.dragging, fromKey: !!e.fromKey };
    if (e.type !== 'move') this.log.push('in:' + e.type);
    this.game.onPointer?.(e);
  }

  resolve(outcome: Outcome, cause: ResolveCause): void {
    if (this.phase !== 'play') return;
    this.phase = 'gag';
    this.outcome = outcome;
    this.cause = cause;
    this.speed = this.gagSpeedFor(outcome);
    this.record.outcome = outcome;
    this.record.gagReal = this.gagDuration / this.speed;
    this.bot = null;
    if (this.botDown && this.cfg.inject) this.cfg.inject({ type: 'up', ...this.botDown });
    this.botDown = null;
    this.gestures.reset();
    this.log.push(`resolve:${outcome}:${cause}`);
    this.ctx.sfx(outcome === 'win' ? 'win' : 'whoops');
    if (outcome === 'lose') this.shake.add(0.25);
    this.game.onResolve?.(outcome, cause);
    this.cfg.onResolve?.(outcome, cause);
  }

  update(dt: number): void {
    if (this.phase === 'done') return;
    if (this.bot && this.phase === 'play') {
      const r = this.bot.next(dt);
      if (r.done) this.bot = null;
      else if (r.value) {
        const acts = Array.isArray(r.value) ? r.value : [r.value];
        for (const a of acts) {
          if (a.type === 'down') this.botDown = { x: a.x, y: a.y };
          else if (a.type === 'up') this.botDown = null;
          if (this.cfg.inject) this.cfg.inject(a);
          else this.gestures.feed(a.type, a.x, a.y);
        }
      }
    }
    this.gestures.update(dt);
    // the gag runs on game time, which Overtime speeds up so long gags fit the cap
    const gdt = this.phase === 'gag' ? dt * this.speed : dt;
    this.time += gdt;
    this.game.update(gdt);
    if (this.phase === 'play' && this.time >= this.duration) {
      if (this.expiredAt === null) {
        // Don't judge yet: anything queued for the next step (a release in the same frame the
        // fuse ran out) is routed to the game before the next update() and may resolve it.
        this.expiredAt = this.time;
      } else if (!(this.game.inFlight?.() && this.time - this.expiredAt < IN_FLIGHT_GRACE)) {
        const o = this.game.onTimeout?.() ?? this.def.meta.timeoutOutcome;
        this.resolve(o, 'timeout');
      }
    } else if (this.phase === 'gag') {
      this.gagTime += gdt;
      this.gagReal += dt;
      if (this.gagTime >= this.gagDuration - 1e-9) this.phase = 'done';
    }
    this.fx.update(dt);
    this.shake.update(dt);
  }

  /**
   * HUD data for drawing the verb / fuse anywhere (e.g. in the portrait bars). `remaining` is
   * the fuse fraction left (1 → 0); `burning` is true while the fuse is live.
   */
  hud(): { verb: string; remaining: number; timeLeft: number; duration: number; burning: boolean; phase: Phase; outcome: Outcome | null; pace: Pace } {
    const remaining = this.phase === 'play' ? this.ctx.timeLeft / this.duration : Math.max(0, (this.duration - this.time) / this.duration);
    return {
      verb: this.def.meta.verb, remaining: Math.max(0, Math.min(1, remaining)), timeLeft: this.ctx.timeLeft, duration: this.duration,
      burning: this.phase === 'play' && this.expiredAt === null, phase: this.phase, outcome: this.outcome, pace: this.pace,
    };
  }

  draw(g: CanvasRenderingContext2D, alpha: number): void {
    // figure/ground: a paper wash over the act backdrop (drawn by the run scene just before)
    if (this.wash) drawPlayWash(g, actTheme(this.ctx.act));
    const s = this.shake.offset();
    g.save();
    if (s.x || s.y || s.r) {
      g.translate(640 + s.x, 360 + s.y);
      g.rotate(s.r);
      g.translate(-640, -360);
    }
    this.game.draw(g, alpha);
    this.fx.draw(g);
    g.restore();
  }
}

/** Run a round to completion headlessly (tests). Returns the outcome and the log. */
export function simulate(def: MicrogameDef, cfg: Omit<RunConfig, 'inject'>, bot: Outcome | 'idle', maxSeconds = 20) {
  const run = new MicrogameRun(def, cfg);
  if (bot !== 'idle') run.startBot(bot);
  const dt = 1 / 60;
  let t = 0;
  while (run.phase !== 'done' && t < maxSeconds) {
    run.update(dt);
    t += dt;
  }
  return { outcome: run.outcome, cause: run.cause, time: run.time, real: t, log: run.log, run };
}
