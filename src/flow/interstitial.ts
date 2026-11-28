/**
 * "Otto v2/v3 installing…" cutscenes and the Act 3 rule beat (GAME_DESIGN.md §3).
 * v2: a council Tab is still on page 3 of the v1 manual while Otto grows to person size.
 * v3: visibly shorter; Otto outgrows the frame and the council has not even opened v2.
 * Act 3 rule: the do-over tokens are packed away in a box, then "Some mistakes you only get to
 * make once." Every scene can be skipped after 1 s.
 */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import { Shake } from '../engine/shake';
import type { Scene } from '../engine/scene';
import {
  C, H, Spring, THEMES, W, drawBackdrop, drawOtto, drawTab, drawTokens, ease, lerp, paperPoly, paperRect, phase, pulse, sign, stamp, text,
} from '../kit';
import type { App } from './app';

const SKIP_AFTER = 1;

const STATUS: Record<2 | 3, string[]> = {
  2: ['Unpacking new arms…', 'Doubling helpfulness…', 'Installing confidence…', 'Skipping the manual…', 'Done!'],
  3: ['Installing…', 'Already?', 'Done!'],
};

export class InterstitialScene implements Scene {
  readonly name: string;
  readonly bar: string;
  private t = 0;
  private done = false;
  private fx = new Particles(new Rng(9));
  /** The second upgrade is visibly shorter than the first (GAME_DESIGN.md §3). */
  readonly length: number;
  private steps = 0;
  private grow = new Spring(0, 260, 12);
  private tabHop = new Spring(0, 260, 12);
  private shake: Shake;
  private finished = false;

  constructor(private app: App, private version: 2 | 3, private onDone: () => void) {
    this.name = `interstitial-v${version}`;
    this.bar = THEMES[version === 2 ? 'yellow' : 'coral'].bar;
    this.length = version === 2 ? 4.2 : 2.4;
    this.shake = new Shake(() => app.reducedMotion);
  }

  enter(): void {
    this.app.audio.sfx('powerup');
    this.app.audio.setMusicLevel(0.35);
    this.app.audio.setAct(this.version);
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
    this.grow.update(dt);
    this.tabHop.update(dt);
    this.shake.update(dt);
    const n = this.version === 2 ? 5 : 3;
    const p = Math.min(1, this.t / this.length);
    const step = Math.floor(p * n + 1e-6);
    if (step > this.steps && step <= n) {
      this.steps = step;
      this.grow.kick(this.version === 2 ? 3 : 5);
      this.app.audio.sfx('pop', { pitch: 0.7 + step * 0.12 });
      this.app.audio.sfx('boing', { pitch: 0.5 + step * 0.08, volume: 0.4 });
      if (this.version === 3) this.shake.add(0.35);
      const r = this.radius(step / n);
      if (!this.app.reducedMotion) {
        this.fx.puff(this.ottoX() - r * 0.9, this.ottoY(step / n) + r * 0.6, { count: 6, size: 34 });
        this.fx.puff(this.ottoX() + r * 0.9, this.ottoY(step / n) + r * 0.6, { count: 6, size: 34 });
      }
      if (step === n - 1) this.tabHop.kick(-300);
    }
    if (p >= 1 && !this.finished) {
      this.finished = true;
      this.app.audio.sfx('upgrade');
      if (!this.app.reducedMotion) this.fx.confetti(this.ottoX(), 260, { count: 40, power: 700 });
    }
    if (this.t >= this.length + 1.4) this.finish();
    if (this.app.auto && this.t > 1.05) this.finish();
  }

  input(e: InputEvent): void {
    if (e.type === 'tap' && this.t > SKIP_AFTER) this.finish();
  }

  key(k: KeyName): void {
    if ((k === 'primary' || k === 'back') && this.t > SKIP_AFTER) this.finish();
  }

  debug() {
    return { t: this.t, length: this.length, skippable: this.t > SKIP_AFTER };
  }

  private radius(p: number): number {
    const [from, to] = this.version === 2 ? [46, 150] : [150, 430];
    return lerp(from, to, ease.cubicOut(p));
  }

  private ottoX(): number {
    return this.version === 2 ? 790 : 830;
  }

  private ottoY(p: number): number {
    return this.version === 2 ? 640 - this.radius(p) * 1.45 : 690 - this.radius(p) * 0.95;
  }

  draw(g: CanvasRenderingContext2D): void {
    const v = this.version, t = this.t, at = this.app.time;
    const rm = this.app.reducedMotion;
    const n = v === 2 ? 5 : 3;
    const p = Math.min(1, t / this.length);
    const stepP = Math.min(1, this.steps / n);
    g.save();
    const sh = this.shake.offset();
    g.translate(640 + sh.x, 360 + sh.y);
    g.rotate(sh.r);
    g.translate(-640, -360);
    drawBackdrop(g, v === 2 ? 'yellow' : 'coral', { t: at, dim: 0.2 });
    const r = this.radius(stepP) * (1 + this.grow.value * 0.03);
    const oy = this.ottoY(stepP);
    const squash = 1 + this.grow.velocity * 0.0006;
    drawOtto(g, {
      x: this.ottoX(), y: oy, radius: r, version: v, eye: p < 1 ? (v === 3 ? 'wide' : 'dot') : 'happy', t: at, squash: rm ? 1 : squash,
      ground: v === 2 ? 650 : null, lookAt: { x: 230, y: 600 },
    });
    // the council is still reading the previous manual
    const tabX = 210;
    const surprised = this.steps >= n - 1;
    drawTab(g, {
      x: tabX, y: 650, size: 116, colour: 'white', expression: surprised ? 'surprised' : 'worried', accessory: 'glasses', arms: 'hold', t: at, seed: 5,
      lookAt: surprised ? { x: this.ottoX(), y: oy } : { x: tabX + 10, y: 700 }, lift: Math.max(0, -this.tabHop.value),
    });
    this.drawManual(g, tabX, 606 - Math.max(0, -this.tabHop.value));
    if (surprised) text(g, '!', tabX + 70, 470 - Math.max(0, -this.tabHop.value), { size: 64, colour: C.red, outline: C.white, outlineWidth: 10 });

    // title + progress bar
    const dots = '.'.repeat(1 + (Math.floor(at * 3) % 3));
    text(g, `OTTO v${v} INSTALLING${p < 1 ? dots : '…'}`, 640, 82, { size: 62, colour: C.navy, outline: C.white, outlineWidth: 12 });
    const bx = 330, bw = 620, by = 140;
    paperRect(g, bx, by, bw, 38, { fill: C.white, radius: 19, lineWidth: 4, seed: 7 });
    const fill = v === 3 ? Math.min(1, ease.expoOut(p)) : p;
    g.save();
    g.beginPath();
    g.roundRect(bx + 6, by + 6, Math.max(26, (bw - 12) * fill), 26, 13);
    g.clip();
    g.fillStyle = C.navy;
    g.fillRect(bx, by, bw, 40);
    // candy stripes slide along the bar
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 9;
    for (let x = bx - 40 + ((at * 80) % 28); x < bx + bw; x += 28) {
      g.beginPath();
      g.moveTo(x, by + 36);
      g.lineTo(x + 22, by);
      g.stroke();
    }
    g.restore();
    sign(g, bx + bw + 62, by + 19, `${Math.round(fill * 100)}%`, { size: 28, w: 104, rotate: 0.03, lift: 4 });
    const msgs = STATUS[v];
    const mi = Math.min(msgs.length - 1, Math.floor(p * (msgs.length - 1) + (p >= 1 ? 1 : 0)));
    sign(g, 640, by + 72, msgs[mi], { size: 22, family: 'body', fill: C.paper, lift: 3, rotate: -0.01 });

    if (v === 3) {
      const a = phase(t, 0.3, 0.3);
      text(g, 'Sooner than', 190, 292, { size: 36, colour: C.white, outline: C.navy, outlineWidth: 9, alpha: a, rotate: -0.05 });
      text(g, 'last time.', 190, 336, { size: 36, colour: C.white, outline: C.navy, outlineWidth: 9, alpha: a, rotate: -0.05 });
      text(g, 'It no longer fits in the picture.', 200, 392, { size: 19, family: 'body', weight: 800, colour: C.navy, outline: C.white, outlineWidth: 5, alpha: phase(t, 1.4, 0.3), rotate: -0.05, maxWidth: 330 });
    } else {
      const a2 = phase(t, 1.2, 0.4);
      if (a2 > 0) {
        g.save();
        g.globalAlpha *= a2;
        sign(g, 300, 312, 'Nobody asked for v2. It arrived anyway.', { size: 22, family: 'body', rotate: -0.03 });
        g.restore();
      }
    }
    if (p >= 1) stamp(g, this.ottoX() + (v === 3 ? -180 : 140), v === 3 ? 500 : 330, `v${v} INSTALLED`, { size: 40, rotate: -0.12, slam: rm ? 1 : phase(t - this.length, 0, 0.16), colour: C.greenDeep });
    g.restore();
    if (t > SKIP_AFTER) text(g, 'tap to skip ›', W - 110, H - 30, { size: 22, family: 'body', weight: 800, colour: C.navy, alpha: 0.45 + 0.3 * pulse((t * 0.7) % 1) });
    this.fx.draw(g);
  }

  private drawManual(g: CanvasRenderingContext2D, x: number, y: number): void {
    const v = this.version;
    const total = v === 2 ? 212 : 640;
    // a page turns every 2 s; the counter ticks up by one, very slowly
    const turns = Math.floor(this.t / 2);
    const page = (v === 2 ? 3 : 1) + turns;
    const turnP = (this.t % 2) / 2;
    g.save();
    g.translate(x + 6, y);
    g.rotate(-0.06);
    paperRect(g, -76, -42, 152, 84, { fill: C.paper, radius: 6, lineWidth: 4, seed: 3 });
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -40);
    g.lineTo(0, 40);
    g.stroke();
    text(g, `v${v - 1} MANUAL`, 0, -14, { size: 22 });
    text(g, `page ${page} of ${total}`, 0, 16, { size: 16, family: 'body', weight: 800, colour: C.grey });
    if (turnP > 0.8 && !this.app.reducedMotion) {
      const k = (turnP - 0.8) / 0.2;
      g.save();
      g.scale(Math.cos(k * Math.PI), 1);
      g.fillStyle = k < 0.5 ? C.paper : C.paperShade;
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(0, -38, 72, 78, 4);
      g.fill();
      g.stroke();
      g.strokeStyle = 'rgba(27,33,64,0.25)';
      g.lineWidth = 2;
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.moveTo(10, -24 + i * 12);
        g.lineTo(60, -24 + i * 12);
        g.stroke();
      }
      g.restore();
    }
    g.restore();
  }
}

export class Act3RuleScene implements Scene {
  readonly name = 'act3-rule';
  readonly bar = THEMES.coral.bar;
  private t = 0;
  private done = false;
  private fx = new Particles(new Rng(13));
  private packed = 0;
  private lid = new Spring(0, 200, 14);
  private boxSq = new Spring(1, 300, 9);
  private readonly hops = [0.7, 1.05, 1.4];
  constructor(private app: App, private onDone: () => void) {}

  enter(): void {
    this.app.audio.setMusicLevel(0.22);
    this.app.audio.setAct(3);
  }

  private finish(): void {
    if (this.done || this.t < SKIP_AFTER) return;
    this.done = true;
    this.app.audio.click();
    this.onDone();
  }

  update(dt: number): void {
    this.t += dt;
    this.fx.update(dt);
    this.lid.update(dt);
    this.boxSq.update(dt);
    while (this.packed < 3 && this.t >= this.hops[this.packed] + 0.32) {
      this.app.audio.sfx('drop', { pitch: 1.2 - this.packed * 0.12 });
      this.boxSq.kick(-2.5);
      if (!this.app.reducedMotion) this.fx.puff(640, 520, { count: 5, size: 22, colours: [C.yellow, C.white] });
      this.packed++;
    }
    if (this.t >= 1.85 && this.t - dt < 1.85) {
      this.lid.target = 1;
      this.app.audio.sfx('thud', { volume: 0.7 });
    }
    if (this.t >= 2.3 && this.t - dt < 2.3) this.app.audio.sfx('whoosh', { volume: 0.5 });
    if (this.t >= 5.6) this.finish();
    if (this.app.auto && this.t > 2.5) this.finish();
  }

  input(e: InputEvent): void {
    if (e.type === 'tap') this.finish();
  }

  key(k: KeyName): void {
    if (k === 'primary' || k === 'back') this.finish();
  }

  debug() {
    return { t: this.t, packed: this.packed, skippable: this.t > SKIP_AFTER };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t, rm = this.app.reducedMotion;
    drawBackdrop(g, 'coral', { t: this.app.time, dim: 0.4 });
    g.fillStyle = 'rgba(27,33,64,0.42)';
    g.fillRect(0, 0, W, H);
    text(g, 'ACT 3', 640, 92, { size: 56, colour: C.white, outline: C.navy, outlineWidth: 10 });
    text(g, 'Otto v3: no more do-overs', 640, 146, { size: 26, family: 'body', weight: 800, colour: C.white, alpha: phase(t, 0.2, 0.3) });
    // the HUD slots, now empty
    drawTokens(g, ['removed', 'removed', 'removed'], { dash: 'rgba(255,255,255,0.7)' });
    // the box the do-overs are packed into
    const slide = rm ? 0 : ease.backIn(phase(t, 2.3, 0.5)) * 900;
    const boxA = rm ? 1 - phase(t, 2.3, 0.3) : 1;
    g.save();
    g.globalAlpha *= boxA;
    g.translate(640 + slide, 600);
    g.scale(2 - this.boxSq.value, this.boxSq.value);
    const lid = this.lid.value;
    // flaps: standing open, then folding down over the top
    const fh = 64 * Math.cos(Math.min(1, lid) * Math.PI);
    paperPoly(g, [{ x: -130, y: -84 }, { x: 0, y: -84 }, { x: -12, y: -84 - fh }, { x: -146, y: -84 - fh * 0.9 }], { fill: fh > 0 ? C.cardboard : C.cardboardDeep, lineWidth: 4, seed: 6 });
    paperPoly(g, [{ x: 0, y: -84 }, { x: 130, y: -84 }, { x: 146, y: -84 - fh * 0.9 }, { x: 12, y: -84 - fh }], { fill: fh > 0 ? C.cardboard : C.cardboardDeep, lineWidth: 4, seed: 7 });
    paperRect(g, -130, -84, 260, 110, { fill: C.cardboard, radius: 6, lineWidth: 4.5, lift: 8, seed: 3 });
    text(g, 'DO-OVERS', 0, -40, { size: 30, colour: C.navy });
    text(g, 'Acts 1–2 only', 0, -8, { size: 16, family: 'body', weight: 800, colour: C.navy, alpha: 0.7 });
    if (lid > 0.9) {
      // taped shut
      paperRect(g, -18, -96, 36, 30, { fill: 'rgba(255,255,255,0.6)', radius: 2, outline: null, lift: 0, seed: 8 });
    }
    g.restore();
    // tokens: sit big in a row, then hop one by one into the box
    for (let i = 0; i < 3; i++) {
      const start = this.hops[i];
      const p = phase(t, start, 0.34);
      if (p >= 1) continue;
      const appear = rm ? 1 : ease.backOut(phase(t, 0.1 + i * 0.08, 0.3));
      const x0 = 490 + i * 150, y0 = 330;
      const x = lerp(x0, 640, p), y = lerp(y0, 520, p) - Math.sin(p * Math.PI) * 150;
      g.save();
      if (rm) {
        g.globalAlpha *= 1 - p;
        g.translate(x0, y0);
      } else {
        g.translate(x, y);
        g.rotate(p * 5);
      }
      g.scale(2.4 * appear * (1 - p * 0.5), 2.4 * appear * (1 - p * 0.5));
      drawTokens(g, ['full'], { right: 22, y: 0 });
      g.restore();
      if (p > 0 && p < 0.3 && i === this.packed) text(g, 'bye!', x + 50, y - 60, { size: 24, colour: C.white, alpha: 1 - p * 3 });
    }
    // the line
    const a = phase(t, 2.5, 0.5);
    if (a > 0) {
      const line = 'Some mistakes you only get to make once.';
      const shown = rm ? line : line.slice(0, Math.ceil(line.length * Math.min(1, (t - 2.5) / 1.1)));
      text(g, shown, 640, 380, { size: 50, colour: C.white, outline: C.navy, outlineWidth: 10, alpha: a, maxWidth: 1160 });
      text(g, 'In Act 3, one loss ends the story.', 640, 446, { size: 28, family: 'body', weight: 800, colour: C.white, outline: C.navy, outlineWidth: 6, alpha: phase(t, 3.8, 0.4) });
    }
    if (t > SKIP_AFTER) text(g, t > 3.8 ? 'tap to continue ›' : 'tap to skip ›', W - 120, H - 30, { size: 22, family: 'body', weight: 800, colour: C.white, alpha: 0.5 + 0.4 * pulse((t * 0.7) % 1) });
    this.fx.draw(g);
  }
}
