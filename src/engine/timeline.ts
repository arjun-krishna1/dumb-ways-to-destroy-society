/**
 * Tiny sequencer for gags and cutscenes.
 *
 *   const tl = new Timeline()
 *     .at(0, () => sfx('tape'))
 *     .span(0.1, 0.5, (p) => (tapeY = lerp(-80, 0, ease.backOut(p))))
 *     .wait(0.3).then(() => sfx('laugh'));
 *   // each update: tl.update(dt)
 *
 * `span` callbacks always receive a final p=1 call, so end states are exact even on big steps.
 */
interface Cue { at: number; fn: () => void; fired: boolean }
interface SpanCue { from: number; to: number; fn: (p: number, t: number) => void; finished: boolean }

export class Timeline {
  time = 0;
  private cursor = 0;
  private cues: Cue[] = [];
  private spans: SpanCue[] = [];

  /** Fire once when time reaches `t`. */
  at(t: number, fn: () => void): this {
    this.cues.push({ at: t, fn, fired: false });
    this.cursor = Math.max(this.cursor, t);
    return this;
  }

  /** Call every update while time is in [from, to] with progress p in [0,1]. */
  span(from: number, to: number, fn: (p: number, t: number) => void): this {
    this.spans.push({ from, to, fn, finished: false });
    this.cursor = Math.max(this.cursor, to);
    return this;
  }

  /** Move the sequencing cursor forward. */
  wait(seconds: number): this {
    this.cursor += seconds;
    return this;
  }

  /** Fire at the cursor (after the last cue/span/wait). */
  then(fn: () => void): this {
    return this.at(this.cursor, fn);
  }

  /** A span that starts at the cursor. */
  tween(duration: number, fn: (p: number, t: number) => void): this {
    const from = this.cursor;
    return this.span(from, from + duration, fn);
  }

  get length(): number {
    return this.cursor;
  }

  get done(): boolean {
    return this.time >= this.cursor;
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    for (const s of this.spans) {
      if (s.finished || t < s.from) continue;
      const dur = s.to - s.from;
      const p = dur <= 0 ? 1 : Math.min(1, (t - s.from) / dur);
      s.fn(p, t);
      if (p >= 1) s.finished = true;
    }
    for (const c of this.cues) {
      if (!c.fired && t >= c.at) {
        c.fired = true;
        c.fn();
      }
    }
  }
}
