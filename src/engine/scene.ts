import type { InputEvent, KeyName, RawType } from './input';
import { H, W, screenHints } from './stage';
import { C } from '../kit/palette';
import { hashNoise } from './rng';

export interface Scene {
  readonly name: string;
  /** Letterbox bar colour for this scene. */
  readonly bar?: string;
  enter?(): void;
  exit?(): void;
  update(dt: number): void;
  draw(g: CanvasRenderingContext2D, alpha: number): void;
  /** Gesture events (tap/drag/...) for menus. */
  input?(e: InputEvent): void;
  /** Raw pointer events; return true to consume them (the run scene hands them to the microgame). */
  raw?(type: RawType, x: number, y: number): boolean;
  key?(k: KeyName): void;
  /** Mouse wheel / trackpad scroll in stage pixels (positive = down). */
  wheel?(dy: number): void;
  /** The tab was hidden: freeze anything timed (the run scene shows a pause card). */
  pause?(): void;
  /** One-line state for the debug overlay and tests. */
  debug?(): Record<string, unknown>;
}

/** Scene switching with a paper-sheet wipe (or a quick fade under reduced motion). */
export class SceneManager {
  current: Scene | null = null;
  private nextScene: Scene | null = null;
  private t = 0;
  private mode: 'idle' | 'out' | 'in' = 'idle';
  private readonly dur = 0.26;

  constructor(private reduced: () => boolean) {}

  get transitioning(): boolean {
    return this.mode !== 'idle';
  }

  go(scene: Scene, instant = false): void {
    if (!this.current || instant) {
      this.current?.exit?.();
      this.current = scene;
      this.nextScene = null;
      // Settle the state BEFORE enter(): enter() may queue another go() (a fresh `#act3` load
      // enters the run scene, which immediately goes to the Act 3 rule card). Resetting the
      // mode afterwards used to cancel that queued transition and hang on a blank scene.
      this.mode = 'idle';
      this.t = 0;
      scene.enter?.();
      return;
    }
    this.nextScene = scene;
    this.mode = 'out';
    this.t = 0;
  }

  update(dt: number): void {
    if (this.mode !== 'idle') {
      this.t += dt;
      if (this.mode === 'out' && this.t >= this.dur) {
        this.current?.exit?.();
        this.current = this.nextScene;
        this.nextScene = null;
        this.mode = 'in';
        this.t = 0;
        // enter() may itself call go() (e.g. the run scene moving straight to a cutscene)
        this.current?.enter?.();
      } else if (this.mode === 'in' && this.t >= this.dur) this.mode = 'idle';
    }
    this.current?.update(dt);
  }

  draw(g: CanvasRenderingContext2D, alpha: number): void {
    screenHints.bar = this.current?.bar ?? null;
    this.current?.draw(g, alpha);
    if (this.mode === 'idle') return;
    const p = Math.min(1, this.t / this.dur);
    const cover = this.mode === 'out' ? p : 1 - p;
    if (this.reduced()) {
      g.fillStyle = `rgba(27,33,64,${cover})`;
      g.fillRect(0, 0, W, H);
      return;
    }
    // a paper sheet with a torn leading edge sweeps across
    const e = cover < 0.5 ? 2 * cover * cover : 1 - Math.pow(-2 * cover + 2, 2) / 2;
    const edge = this.mode === 'out' ? -200 + (W + 400) * e : W + 200 - (W + 400) * e;
    g.save();
    g.beginPath();
    const fromLeft = this.mode === 'out';
    g.moveTo(fromLeft ? -10 : W + 10, -10);
    for (let y = -10; y <= H + 20; y += 24) {
      const x = edge + (hashNoise(y, 3) - 0.5) * 26 + (y / H - 0.5) * 120 * (fromLeft ? 1 : -1);
      g.lineTo(x, y);
    }
    g.lineTo(fromLeft ? -10 : W + 10, H + 20);
    g.closePath();
    g.fillStyle = C.paper;
    g.fill();
    g.strokeStyle = C.navy;
    g.lineWidth = 5;
    g.stroke();
    g.restore();
  }
}
