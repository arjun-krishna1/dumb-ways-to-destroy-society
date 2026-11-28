/**
 * Run results: the gentle "Tabletop needs a tidy-up" story result, and Overtime's score card
 * (score count-up, best, NEW BEST, new Town residents with a little welcome).
 */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { logEntry } from '../content/log';
import type { Resident } from '../content/residents';
import { ButtonGroup, C, THEMES, drawBackdrop, drawOtto, drawTab, drawTokens, ease, noteCard, paperRect, phase, stamp, text, pencilLine } from '../kit';
import type { App } from './app';
import type { RunMode } from './modes';

export class ResultsScene implements Scene {
  readonly name: string;
  readonly bar = THEMES.mint.bar;
  private buttons: ButtonGroup;
  private t = 0;
  private newBest = false;
  private fresh: Resident[] = [];
  private shownScore = 0;
  private fx = new Particles(new Rng(41));
  private prevBest: number;

  constructor(private app: App, private mode: RunMode, private reason: 'tidy-up' | 'overtime') {
    this.name = `results-${reason}`;
    const before = new Set(app.progress.residents().filter((r) => r.unlocked).map((r) => r.r.id));
    this.prevBest = app.progress.data.bestOvertime;
    if (reason === 'overtime') this.newBest = app.progress.recordOvertime(mode.score);
    this.fresh = app.progress.residents().filter((r) => r.unlocked && !before.has(r.r.id)).map((r) => r.r);
    this.buttons = new ButtonGroup(() => app.audio.click());
    const retry = reason === 'overtime' ? 'Play again' : 'Try again';
    this.buttons.add({ x: 400, y: 652, w: 260, h: 72, label: retry, fill: C.yellow, onPress: () => (reason === 'overtime' ? app.startOvertime() : app.startStory(1)), id: 'retry' });
    if (this.fresh.length) this.buttons.add({ x: 670, y: 652, w: 260, h: 72, label: 'Meet them', sub: 'in Town', onPress: () => app.route('#town'), id: 'town', badge: 'NEW' });
    else this.buttons.add({ x: 670, y: 652, w: 260, h: 72, label: 'Incident Log', onPress: () => app.route('#log'), id: 'log' });
    this.buttons.add({ x: 900, y: 652, w: 170, h: 72, label: 'Title', onPress: () => app.toTitle(), id: 'title' });
    this.buttons.buttons.forEach((b) => (b.appear = 0));
  }

  enter(): void {
    this.app.audio.setMusicLevel(0.5);
    this.app.audio.setTempo(0.9);
    this.app.audio.setAct(0);
  }

  update(dt: number): void {
    this.t += dt;
    this.fx.update(dt);
    this.buttons.update(dt);
    const rm = this.app.reducedMotion;
    this.buttons.buttons.forEach((b, i) => (b.appear = rm ? phase(this.t, 0.8, 0.3) : ease.backOut(phase(this.t, 1.2 + i * 0.08, 0.3))));
    // score counts up, one tick per point (capped at ~1.2 s)
    const target = this.mode.score;
    const rate = Math.max(8, target / 1.2);
    if (this.t > 0.4 && this.shownScore < target) {
      const before = Math.floor(this.shownScore);
      this.shownScore = Math.min(target, this.shownScore + rate * dt);
      if (Math.floor(this.shownScore) > before) this.app.audio.sfx('count', { pitch: 1 + Math.min(1, this.shownScore / 40), volume: 0.5 });
    }
    const bestAt = 0.5 + target / rate;
    if (this.newBest && this.t >= bestAt && this.t - dt < bestAt) {
      this.app.audio.sfx('stamp');
      this.app.audio.sfx('unlock', { volume: 0.7 });
      if (!rm) this.fx.confetti(1000, 220, { count: 40, power: 600 });
    }
    if (this.fresh.length && this.t >= 1.6 && this.t - dt < 1.6) {
      this.app.audio.sfx('fanfare', { volume: 0.7 });
      if (!rm) this.fx.confetti(640, 470, { count: 50, power: 700 });
    }
  }

  input(e: InputEvent): void {
    this.buttons.handle(e);
  }

  key(k: KeyName): void {
    if (k === 'back') this.app.toTitle();
    else this.buttons.key(k);
  }

  debug() {
    return { score: this.mode.score, newBest: this.newBest, fresh: this.fresh.map((r) => r.id).join(',') || '-' };
  }

  draw(g: CanvasRenderingContext2D): void {
    const at = this.app.time, t = this.t, rm = this.app.reducedMotion;
    const ot = this.reason === 'overtime';
    drawBackdrop(g, ot ? 'yellow' : 'mint', { t: at, dim: 0.3 });
    const k = rm ? 1 : ease.backOut(phase(t, 0, 0.4));
    g.save();
    g.translate(640, 320 + (1 - k) * 400);
    noteCard(g, 0, 0, 860, 470, { rotate: -0.008 });
    g.restore();
    if (k < 0.9) return;
    const title = ot ? 'OVERTIME IS OVER' : 'TABLETOP NEEDS A TIDY-UP';
    text(g, title, 640, 132, { size: 50, colour: C.navy, maxWidth: 780 });
    if (ot) {
      text(g, 'CLEARED', 470, 188, { size: 20, family: 'body', weight: 800, colour: C.grey, letterSpacing: 3 });
      text(g, String(Math.floor(this.shownScore)), 470, 250, { size: 96, colour: C.navy, shadow: 5 });
      text(g, 'BEST', 790, 188, { size: 20, family: 'body', weight: 800, colour: C.grey, letterSpacing: 3 });
      text(g, String(this.app.progress.data.bestOvertime), 790, 250, { size: 72, colour: this.newBest ? C.greenDeep : C.navy });
      if (this.newBest) {
        const bestAt = 0.5 + this.mode.score / Math.max(8, this.mode.score / 1.2);
        stamp(g, 960, 290, 'NEW BEST', { size: 40, slam: rm ? (t > bestAt ? 1 : 0) : phase(t, bestAt, 0.16), rotate: 0.16 });
      } else if (this.prevBest) text(g, `${Math.max(0, this.prevBest - this.mode.score) || 'Tied'}${this.prevBest > this.mode.score ? ' short of your best' : ''}`, 790, 300, { size: 18, family: 'body', weight: 800, colour: C.grey });
    } else {
      text(g, `Cleared ${this.mode.score} before the do-overs ran out.`, 640, 190, { size: 28, family: 'body', weight: 800, colour: C.greenDeep });
      text(g, 'Nothing a broom and a rethink can’t fix.', 640, 228, { size: 24, family: 'body', weight: 700, colour: C.navy });
      g.save();
      g.translate(640, 470);
      g.scale(1.3, 1.3);
      drawTokens(g, ['spent', 'spent', 'spent'], { right: 80, y: 0 });
      g.restore();
      text(g, 'Do-overs: all used. Act 1 starts fresh with three.', 640, 518, { size: 19, family: 'body', weight: 800, colour: C.grey });
    }
    // log entries from this run
    const entries = this.mode.played.map((id) => logEntry(id)?.title).filter(Boolean) as string[];
    const y0 = ot ? 324 : 288;
    text(g, entries.length ? 'In your Incident Log from this run' : 'Play a round to fill your Incident Log', 640, y0, { size: 22, family: 'body', weight: 800, colour: C.red });
    const shown = entries.slice(0, 6);
    shown.forEach((e, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = shown.length === 1 ? 640 : col ? 820 : 460;
      text(g, '✓ ' + e, x, y0 + 38 + row * 32, { size: 21, family: 'body', weight: 700, maxWidth: 340, alpha: phase(t, 0.5 + i * 0.08, 0.2) });
    });
    if (entries.length > 6) text(g, `+ ${entries.length - 6} more`, 640, y0 + 38 + 3 * 32, { size: 18, family: 'body', weight: 800, colour: C.grey });
    if (this.fresh.length) this.drawFresh(g, t);
    if (ot) drawOtto(g, { x: 1150, y: 470, radius: 56, eye: this.newBest ? 'happy' : 'dot', t: at, lookAt: { x: 640, y: 330 } });
    else {
      drawOtto(g, { x: 1150, y: 470, radius: 56, eye: 'sad', t: at, lookAt: { x: 640, y: 330 } });
      // a Tab sweeps up
      const sw = Math.sin(at * 5) * 0.4;
      drawTab(g, { x: 130, y: 650, size: 90, colour: 'mint', expression: 'determined', arms: { l: 0.9 + sw, r: 0.6 + sw }, t: at, seed: 4 });
      pencilLine(g, [{ x: 150 + sw * 30, y: 560 }, { x: 196 + sw * 60, y: 668 }], 5, C.wood);
      paperRect(g, 176 + sw * 60, 660, 44, 18, { fill: C.yellowDeep, radius: 4, lineWidth: 3, seed: 2 });
    }
    this.buttons.draw(g, at);
    this.fx.draw(g);
  }

  private drawFresh(g: CanvasRenderingContext2D, t: number): void {
    const a = phase(t, 1.5, 0.4);
    if (a <= 0) return;
    const rm = this.app.reducedMotion;
    const k = rm ? 1 : ease.backOut(a);
    const n = Math.min(3, this.fresh.length);
    g.save();
    g.translate(640, 500);
    g.scale(k, k);
    paperRect(g, -330, -60, 660, 104, { fill: C.yellow, radius: 14, lineWidth: 4, lift: 8, seed: 12 });
    text(g, n > 1 ? 'NEW RESIDENTS IN TOWN!' : 'NEW RESIDENT IN TOWN!', 60, -30, { size: 26, colour: C.navy });
    const r = this.fresh[0];
    text(g, n > 1 ? this.fresh.slice(0, n).map((x) => x.name).join(', ') : `${r.name}: ${r.blurb}`, 60, 6, { size: 19, family: 'body', weight: 800, maxWidth: 420 });
    this.fresh.slice(0, n).forEach((res, i) => {
      const hop = rm ? 0 : Math.max(0, Math.sin(this.app.time * 6 + i)) * 12;
      drawTab(g, { x: -270 + i * 52, y: 40, size: 58, colour: res.colour, accessory: res.accessory, expression: 'cheer', arms: 'up', t: this.app.time, seed: 30 + i, lift: hop });
    });
    g.restore();
  }
}
