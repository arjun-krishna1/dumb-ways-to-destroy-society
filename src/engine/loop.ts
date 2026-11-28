/** Fixed-step update (60 Hz) with interpolated draw. */
export const STEP = 1 / 60;

export class Loop {
  private last = 0;
  private acc = 0;
  private raf = 0;
  private running = false;
  /** Debug/test speed-up: number of simulated seconds per real second. */
  timeScale = 1;
  fps = 60;
  private fpsAcc = 0;
  private fpsFrames = 0;

  constructor(private update: (dt: number) => void, private draw: (alpha: number) => void) {
    document.addEventListener('visibilitychange', () => {
      this.last = performance.now();
      this.acc = 0;
    });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(frame);
      let elapsed = (now - this.last) / 1000;
      this.last = now;
      this.fpsAcc += elapsed;
      this.fpsFrames++;
      if (this.fpsAcc >= 0.5) {
        this.fps = this.fpsFrames / this.fpsAcc;
        this.fpsAcc = 0;
        this.fpsFrames = 0;
      }
      // Clamp so a background tab or a debugger pause doesn't fast-forward the game.
      elapsed = Math.min(elapsed, 0.1) * this.timeScale;
      this.acc += elapsed;
      let steps = 0;
      while (this.acc >= STEP && steps < 12 * Math.max(1, this.timeScale)) {
        this.update(STEP);
        this.acc -= STEP;
        steps++;
      }
      if (steps >= 12 * Math.max(1, this.timeScale)) this.acc = 0;
      this.draw(this.acc / STEP);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
}
