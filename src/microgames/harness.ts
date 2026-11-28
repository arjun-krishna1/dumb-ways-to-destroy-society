/**
 * Runs one microgame round: timer, resolution, gag phase, input routing, bot stepping,
 * particles and shake. Pure TypeScript (no DOM) so Vitest can drive it headlessly; the run
 * scene wraps it for the browser.
 */
import { Gestures, type InputEvent, type KeyName, type RawType } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import { Shake } from '../engine/shake';
import type { SfxName, SfxOptions } from '../engine/sfx';
import type { BotAction, BotScript } from './bot';
import type { ActNumber, Microgame, MicrogameContext, MicrogameDef, Outcome, Phase, ResolveCause, Tier } from './types';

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
}

export function durationFor(def: MicrogameDef, tier: Tier, base: number): number {
  const s = def.meta.durationScale;
  const k = s === undefined ? 1 : typeof s === 'number' ? s : s[tier - 1];
  return base * k;
}

export class MicrogameRun {
  readonly def: MicrogameDef;
  readonly game: Microgame;
  readonly ctx: MicrogameContext;
  readonly fx: Particles;
  readonly shake: Shake;
  readonly duration: number;
  readonly gagDuration: number;
  phase: Phase = 'play';
  outcome: Outcome | null = null;
  cause: ResolveCause | null = null;
  time = 0;
  gagTime = 0;
  /** Events seen (for tests / debug). */
  readonly log: string[] = [];
  private gestures: Gestures;
  private bot: BotScript | null = null;
  private keyTarget: { x: number; y: number } | null = null;
  /** Where the bot's pointer is pressed, so a press cut short by resolution can be released. */
  private botDown: { x: number; y: number } | null = null;
  private cfg: RunConfig;

  constructor(def: MicrogameDef, cfg: RunConfig) {
    this.def = def;
    this.cfg = cfg;
    const rng = new Rng(cfg.seed);
    this.fx = new Particles(rng.fork('fx'));
    const reduced = !!cfg.reducedMotion;
    this.shake = new Shake(() => reduced);
    this.duration = durationFor(def, cfg.tier, cfg.baseDuration);
    this.gagDuration = Math.min(2, def.meta.gagSeconds ?? 1.8) * (reduced ? 0.7 : 1);
    this.gestures = new Gestures((e) => this.route(e));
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
      get time() { return run.time; },
      get timeLeft() { return run.phase === 'play' ? Math.max(0, run.duration - run.time) : 0; },
      get progress() { return Math.min(1, run.time / run.duration); },
      get phase() { return run.phase; },
      get outcome() { return run.outcome; },
      get gagTime() { return run.gagTime; },
      gagDuration: this.gagDuration,
      win: () => run.resolve('win', 'player'),
      lose: () => run.resolve('lose', 'player'),
      sfx: (n, o) => {
        run.log.push('sfx:' + n);
        sfx(n, o);
      },
      fx: this.fx,
      shake: (a) => run.shake.add(a),
      pointer: this.gestures.state,
    };
    this.game = def.create(this.ctx);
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
    if (e.type !== 'move') this.log.push('in:' + e.type);
    this.game.onPointer?.(e);
  }

  resolve(outcome: Outcome, cause: ResolveCause): void {
    if (this.phase !== 'play') return;
    this.phase = 'gag';
    this.outcome = outcome;
    this.cause = cause;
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
    this.time += dt;
    this.game.update(dt);
    if (this.phase === 'play' && this.time >= this.duration) {
      const o = this.game.onTimeout?.() ?? this.def.meta.timeoutOutcome;
      this.resolve(o, 'timeout');
    } else if (this.phase === 'gag') {
      this.gagTime += dt;
      if (this.gagTime >= this.gagDuration) this.phase = 'done';
    }
    this.fx.update(dt);
    this.shake.update(dt);
  }

  draw(g: CanvasRenderingContext2D, alpha: number): void {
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
  return { outcome: run.outcome, cause: run.cause, time: run.time, log: run.log, run };
}
