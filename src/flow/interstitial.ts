/** "Otto v2/v3 installing…" cutscenes and the Act 3 rule card. */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { C, H, THEMES, W, drawBackdrop, drawOtto, drawTab, drawTokens, ease, lerp, paperRect, phase, pulse, text } from '../kit';
import type { App } from './app';

export class InterstitialScene implements Scene {
  readonly name: string;
  readonly bar: string;
  private t = 0;
  private done = false;
  private fx = new Particles(new Rng(9));
  /** The second upgrade is visibly shorter than the first (GAME_DESIGN.md §3). */
  private readonly length: number;
  private steps = 0;

  constructor(private app: App, private version: 2 | 3, private onDone: () => void) {
    this.name = `interstitial-v${version}`;
    this.bar = THEMES[version === 2 ? 'yellow' : 'coral'].bar;
    this.length = version === 2 ? 4.2 : 2.4;
  }

  enter(): void {
    this.app.audio.sfx('powerup');
    this.app.audio.setMusicLevel(0.4);
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.app.audio.click();
    this.onDone();
  }

  update(dt: number): void {
    this.t += dt;
    this.fx.update(dt);
    const p = Math.min(1, this.t / this.length);
    const step = Math.floor(p * 5);
    if (step > this.steps) {
      this.steps = step;
      this.app.audio.sfx('pop', { pitch: 0.8 + step * 0.1 });
      const rr = this.version === 2 ? 120 : 300;
      this.fx.puff(760 - rr, 420, { count: 5, size: 30 });
      this.fx.puff(760 + rr, 420, { count: 5, size: 30 });
    }
    if (this.t >= this.length + 0.5) this.finish();
    if (this.app.auto && this.t > 1.05) this.finish();
  }

  input(e: InputEvent): void {
    if (e.type === 'tap' && this.t > 1) this.finish();
  }

  key(k: KeyName): void {
    if (k === 'primary' && this.t > 1) this.finish();
  }

  debug() {
    return { t: this.t, length: this.length };
  }

  draw(g: CanvasRenderingContext2D): void {
    const v = this.version;
    const t = this.t;
    drawBackdrop(g, v === 2 ? 'yellow' : 'coral', { t: this.app.time, dim: 0.25 });
    const p = Math.min(1, t / this.length);
    // grow in steps, each with a squash
    const stepP = Math.floor(p * 5) / 5;
    const local = (p * 5) % 1;
    const from = v === 2 ? 52 : 120, to = v === 2 ? 120 : 330;
    const r = lerp(from, to, ease.cubicOut(stepP)) * (1 + Math.max(0, 0.12 - local * 0.3));
    const squash = 1 + Math.sin(local * Math.PI) * 0.06;
    drawOtto(g, { x: 760, y: v === 2 ? 410 : 520, radius: r, version: v, eye: p < 1 ? 'dot' : 'happy', t: this.app.time, squash, ground: v === 2 ? 640 : null, lookAt: { x: 230, y: 560 } });
    // the council is still reading the previous manual
    const tabX = 230;
    drawTab(g, { x: tabX, y: 640, size: 110, colour: 'white', expression: 'worried', accessory: 'glasses', arms: 'hold', t: this.app.time, seed: 5, lookAt: { x: tabX, y: 700 } });
    g.save();
    g.translate(tabX + 6, 592);
    g.rotate(-0.06);
    paperRect(g, -66, -36, 132, 72, { fill: C.paper, radius: 6, lineWidth: 4, seed: 3 });
    text(g, `v${v - 1} MANUAL`, 0, -10, { size: 21 });
    text(g, v === 2 ? 'page 3 of 212' : 'page 1 of 640', 0, 16, { size: 15, family: 'body', weight: 800, colour: C.grey });
    g.restore();

    text(g, `OTTO v${v} INSTALLING…`, 640, 96, { size: 64, colour: C.navy, outline: C.white, outlineWidth: 12 });
    // progress bar
    const bx = 340, bw = 600, by = 166;
    paperRect(g, bx, by, bw, 34, { fill: C.white, radius: 17, lineWidth: 4, seed: 7 });
    g.save();
    g.beginPath();
    g.roundRect(bx + 5, by + 5, (bw - 10) * p, 24, 12);
    g.fillStyle = C.navy;
    g.fill();
    g.restore();
    text(g, `${Math.round(p * 100)}%`, bx + bw + 52, by + 18, { size: 30 });
    if (v === 3) text(g, 'Sooner than last time.', 230, 420, { size: 28, colour: C.navy, outline: C.white, outlineWidth: 8, alpha: phase(t, 0.4, 0.3), rotate: -0.05 });
    if (t > 1) text(g, 'tap to skip', W - 120, H - 34, { size: 22, family: 'body', weight: 800, colour: C.navy, alpha: 0.4 + 0.3 * pulse((t * 0.7) % 1) });
    this.fx.draw(g);
  }
}

export class Act3RuleScene implements Scene {
  readonly name = 'act3-rule';
  readonly bar = THEMES.coral.bar;
  private t = 0;
  private done = false;
  private fx = new Particles(new Rng(13));
  private popped = 0;
  constructor(private app: App, private onDone: () => void) {}

  enter(): void {
    this.app.audio.setMusicLevel(0.25);
  }

  private finish(): void {
    if (this.done || this.t < 2.4) return;
    this.done = true;
    this.app.audio.click();
    this.onDone();
  }

  update(dt: number): void {
    this.t += dt;
    this.fx.update(dt);
    const times = [0.7, 1.05, 1.4];
    while (this.popped < 3 && this.t >= times[this.popped]) {
      const x = 640 + (this.popped - 1) * 150;
      this.fx.puff(x, 330, { count: 10, size: 26, colours: [C.yellow, C.white] });
      this.app.audio.sfx('pop', { pitch: 1.2 - this.popped * 0.15 });
      this.popped++;
    }
    if (this.app.auto && this.t > 2.5) this.finish();
  }

  input(e: InputEvent): void {
    if (e.type === 'tap') this.finish();
  }

  key(k: KeyName): void {
    if (k === 'primary') this.finish();
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t;
    drawBackdrop(g, 'coral', { t: this.app.time, dim: 0.35 });
    g.fillStyle = 'rgba(27,33,64,0.25)';
    g.fillRect(0, 0, W, H);
    text(g, 'ACT 3', 640, 150, { size: 54, colour: C.white, outline: C.navy, outlineWidth: 10 });
    g.save();
    g.translate(640, 330);
    g.scale(2.6, 2.6);
    const removing = [0.7, 1.05, 1.4].map((s) => phase(t, s, 0.3));
    drawTokens(g, ['full', 'full', 'full'], { right: 80, y: 0, removing });
    g.restore();
    const a = phase(t, 1.8, 0.4);
    text(g, 'Some mistakes you only get to make once.', 640, 480, { size: 46, colour: C.white, outline: C.navy, outlineWidth: 9, alpha: a, maxWidth: 1100 });
    if (t > 2.4) text(g, 'tap to continue', 640, 600, { size: 24, family: 'body', weight: 800, colour: C.white, alpha: 0.5 + 0.4 * pulse((t * 0.7) % 1) });
    this.fx.draw(g);
  }
}
