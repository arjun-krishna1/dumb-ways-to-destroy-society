/**
 * The microgame contract. See docs/MICROGAME_API.md for the author's guide.
 * A microgame module exports one `MicrogameDef` and must not touch the DOM, window, timers or
 * Math.random: everything it needs arrives through `MicrogameContext`.
 */
import type { Particles } from '../engine/particles';
import type { PointerState, InputEvent, KeyName } from '../engine/input';
import type { Rng } from '../engine/rng';
import type { SfxName, SfxOptions } from '../engine/sfx';
import type { SourceKey } from '../content/sources';
import type { BotScript } from './bot';

export type Outcome = 'win' | 'lose';
export type Tier = 1 | 2 | 3;
export type ActNumber = 1 | 2 | 3;
export type Phase = 'play' | 'gag' | 'done';
export type ResolveCause = 'player' | 'timeout';
/** Which run is playing the round: story acts, Overtime (compressed pacing) or practice (#g-<id>). */
export type Pace = 'story' | 'overtime' | 'single';

/** Where (stage coordinates) and when (ctx.time) the pointer was last released this round. */
export interface ReleasePoint {
  x: number;
  y: number;
  time: number;
  /** The press had turned into a drag before it was released. */
  dragged: boolean;
  fromKey: boolean;
}

export interface MicrogameMeta {
  /** Stable kebab/lowercase id; used in URLs (#g-<id>) and the Incident Log. */
  id: string;
  /** Display title, e.g. "The Off Switch". */
  title: string;
  /** The one-line instruction shown before play, upper case with "!", e.g. "PRESS IT!". */
  verb: string;
  /** Which act it belongs to; 'bonus' games appear only in Overtime. */
  act: ActNumber | 'bonus';
  /** Spec number, e.g. "1.3" (for docs and the log ordering). */
  number: string;
  /** 2–4 word concept name shown on a win. */
  stamp: string;
  /** The loss-card sentence. */
  lesson: string;
  /** Keys from src/content/sources.ts. */
  sources: SourceKey[];
  /** What a timer expiry resolves to when the game hasn't resolved itself. */
  timeoutOutcome: Outcome;
  /** Flag the loss card "EXPERTS DISAGREE". */
  contested?: boolean;
  /** Multiplies the act's base timer; a number or one per tier. Default 1. */
  durationScale?: number | readonly [number, number, number];
  /** Gag length in seconds (<= 2). Default 1.8. Shortened automatically under reduced motion. */
  gagSeconds?: number;
  /** 'act' (default): the run scene draws the act backdrop first. 'none': you paint everything. */
  backdrop?: 'act' | 'none';
  /** Primary gestures (documentation + accessibility hints). */
  input: readonly ('tap' | 'drag' | 'hold' | 'release')[];
}

export interface MicrogameContext {
  /** Seeded RNG — the only source of randomness. */
  readonly rng: Rng;
  readonly tier: Tier;
  /** Seconds on the fuse for this round. */
  readonly duration: number;
  /** Game speed relative to Act 1 (1.0, ~1.25, ~1.5; higher in Overtime). Scale internal speeds by it if useful. */
  readonly tempo: number;
  /** Visual act (1 mint, 2 yellow, 3 coral) — may differ from meta.act in Overtime. */
  readonly act: ActNumber;
  readonly ottoVersion: 1 | 2 | 3;
  readonly reducedMotion: boolean;
  /** Seconds since play began (keeps running through the gag). */
  readonly time: number;
  /** Seconds left on the fuse (0 after resolution). */
  readonly timeLeft: number;
  /** 0 → 1 through the fuse. */
  readonly progress: number;
  readonly phase: Phase;
  readonly outcome: Outcome | null;
  /** Seconds since resolution (0 while playing). */
  readonly gagTime: number;
  /**
   * Length of the gag phase in GAME seconds (already shortened for reduced motion). In Overtime
   * the harness plays long gags faster (see gagSpeed), so gagTime still runs 0 → gagDuration and
   * timelines written against it stay in sync; the real duration is gagDuration / gagSpeed.
   */
  readonly gagDuration: number;
  /**
   * Game-time speed-up of the gag (1 in Story; in Overtime up to ~1.6 so wins last ≤ 1.2 s and
   * losses ≤ 1.5 s of real time). update(dt) already receives the scaled dt during the gag.
   */
  readonly gagSpeed: number;
  /** 'story', 'overtime' or 'single' (practice). */
  readonly pace: Pace;
  /**
   * The last pointer release this round (stage coords), or null. Resolve drops HERE, at the
   * finger, not at a spring-lagged sprite position. Also on the 'up' / 'dragend' event itself.
   */
  readonly lastRelease: Readonly<ReleasePoint> | null;
  /**
   * Pick one of `count` scene variants for this round. Within a run the same game never gets
   * the same index twice running, and every variant comes up before one repeats. Stable for
   * the round (call it as often as you like with the same key). Deterministic from the seed.
   */
  pickVariant(key: string, count: number): number;
  /** Resolve the round. Idempotent; ignored outside the play phase. */
  win(): void;
  lose(): void;
  sfx(name: SfxName, opts?: SfxOptions): void;
  /** Paper confetti, puffs, sparks, stars, scraps — drawn above the game. */
  readonly fx: Particles;
  /** Screen shake 0..1 (no-op under reduced motion). */
  shake(amount: number): void;
  /** Live pointer state in stage coordinates. */
  readonly pointer: Readonly<PointerState>;
}

export interface Microgame {
  /** Fixed step (1/60 s). Runs in play AND gag phases — check ctx.phase. */
  update(dt: number): void;
  /** Draw in 1280×720 stage space. `alpha` is the fixed-step interpolation factor. */
  draw(g: CanvasRenderingContext2D, alpha: number): void;
  /** Pointer + gesture events (down/move/up/tap/hold/dragstart/drag/dragend), play phase only. */
  onPointer?(e: InputEvent): void;
  /** Keyboard. Return true if handled; otherwise Space/Enter press `primaryTarget()`. */
  onKey?(k: KeyName): boolean | void;
  /** Where Space/Enter "taps" (and holds). Return null for no keyboard target. */
  primaryTarget?(): { x: number; y: number } | null;
  /** Called once when the round resolves; start your gag here. */
  onResolve?(outcome: Outcome, cause: ResolveCause): void;
  /** Override what a timeout means right now (defaults to meta.timeoutOutcome). */
  onTimeout?(): Outcome;
  /**
   * Optional: return true while a player action is still landing (an item flying to its slot
   * after release). When the fuse runs out, the harness waits up to 0.5 s while this is true
   * before judging the timeout, so the drop can resolve the round itself.
   */
  inFlight?(): boolean;
  /** Scripted player for automated playtests. Must reach `outcome` via pointer actions only. */
  bot(outcome: Outcome): BotScript;
}

export interface MicrogameDef {
  meta: MicrogameMeta;
  create(ctx: MicrogameContext): Microgame;
  /** Small static picture of the loss gag for the Incident Log, drawn inside `box`. */
  illustration?(g: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, t: number): void;
}

export function tierValue<T>(tier: Tier, values: readonly [T, T, T]): T {
  return values[tier - 1];
}
