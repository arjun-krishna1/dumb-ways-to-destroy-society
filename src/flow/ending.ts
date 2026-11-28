/**
 * Good ending, bad ending and the closing card (storyboard E.1–E.3).
 * Bad: quiet, no gag, a Continue button that is drawn but cannot be pressed, then
 *   "Good news: this was a game. Try again?".
 * Good: Tabletop thriving with Otto's help, in little animated vignettes (the bus timetable, the
 *   town cold, the garden), then the story rank.
 * Closing: real next steps, with the intro's link as a real anchor and selectable text.
 */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { LOG } from '../content/log';
import { source } from '../content/sources';
import {
  ButtonGroup, C, H, THEMES, W, clamp, drawBackdrop, drawOtto, drawTab, drawTokens, ease, lerp, paperCircle, paperRect, phase, pulse,
  say, stamp, text, type TabColour,
} from '../kit';
import type { App } from './app';
import { RunScene } from './run';
import { RANKS, type Story } from './modes';
import type { OverlaySpec } from './overlay';

type G = CanvasRenderingContext2D;
const VIGNETTE_AT = [0.7, 1.7, 2.7];
const RESULTS_AT = 3.9;

export class EndingScene implements Scene {
  readonly name: string;
  readonly bar: string;
  private t = 0;
  private buttons: ButtonGroup;
  private fx = new Particles(new Rng(31));
  private shownButtons = false;
  private autoDone = false;
  private newBestRank = false;
  private deadPresses = 0;

  constructor(private app: App, private which: 'good' | 'bad', private story: Story | null) {
    this.name = `ending-${which}`;
    this.bar = which === 'good' ? THEMES.sky.bar : THEMES.night.bar;
    this.buttons = new ButtonGroup(() => app.audio.click());
  }

  enter(): void {
    const p = this.app.progress;
    p.unlockLog(this.which === 'good' ? 'ending-good' : 'ending-bad');
    if (this.which === 'good') {
      if (this.story) {
        p.set('storyFinished', true);
        this.newBestRank = p.recordRank(this.story.rankIndex());
      }
      p.set('goodEnding', true);
      this.app.audio.sfx('fanfare');
      this.app.audio.startMusic(1, 1);
      this.app.audio.setAct(1);
      this.app.audio.setTempo(1);
      this.app.audio.setMusicLevel(0.75);
    } else {
      p.set('badEnding', true);
      this.app.audio.stopMusic();
    }
  }

  private showButtons(): void {
    if (this.shownButtons) return;
    this.shownButtons = true;
    if (this.which === 'good') {
      this.buttons.add({ x: 1104, y: 660, w: 250, h: 74, label: 'Continue ›', fill: C.yellow, onPress: () => this.app.go(new ClosingScene(this.app)), id: 'continue' });
    } else {
      this.buttons.add({ x: 640, y: 540, w: 330, h: 80, label: 'Try Act 3 again', fill: C.yellow, size: 34, onPress: () => this.retry(), id: 'retry' });
      this.buttons.add({ x: 470, y: 640, w: 270, h: 64, label: 'Incident Log', size: 26, onPress: () => this.app.route('#log'), id: 'log' });
      this.buttons.add({ x: 810, y: 640, w: 270, h: 64, label: 'Title', size: 26, onPress: () => this.app.toTitle(), id: 'title' });
    }
    this.buttons.buttons.forEach((b) => (b.appear = 0));
  }

  private retry(): void {
    if (this.story) {
      this.story.restartAct3();
      this.app.go(new RunScene(this.app, this.story));
    } else this.app.startStory(3);
  }

  update(dt: number): void {
    this.t += dt;
    this.fx.update(dt);
    this.buttons.update(dt);
    const good = this.which === 'good';
    const wait = good ? RESULTS_AT + 0.4 : 3.2;
    if (this.t >= wait) this.showButtons();
    this.buttons.buttons.forEach((b, i) => (b.appear = this.app.reducedMotion ? phase(this.t, wait, 0.3) : ease.backOut(phase(this.t, wait + i * 0.08, 0.35))));
    if (good) {
      for (const at of VIGNETTE_AT) if (this.t >= at && this.t - dt < at) this.app.audio.sfx('pop', { pitch: 1.1 + VIGNETTE_AT.indexOf(at) * 0.15 });
      if (this.t >= RESULTS_AT && this.t - dt < RESULTS_AT) {
        this.app.audio.sfx('stamp');
        if (this.newBestRank) this.app.audio.sfx('unlock', { volume: 0.7 });
      }
      if (!this.app.reducedMotion && Math.floor(this.t / 1.1) !== Math.floor((this.t - dt) / 1.1)) {
        this.fx.confetti(120 + ((this.t * 377) % 1040), -20, { count: 16, power: 200, angle: Math.PI / 2, spread: 1.3 });
      }
    }
    if (this.app.auto && !this.autoDone && good && this.t > wait + 0.5) {
      // autoplay: good → closing card; bad → stay (tests read the state)
      this.autoDone = true;
      this.buttons.byId('continue')?.spec.onPress();
    }
  }

  input(e: InputEvent): void {
    if (this.buttons.handle(e)) return;
    // the drawn Continue does nothing at all: that is the point
    if (this.which === 'bad' && e.type === 'tap' && this.t < 3.2 && Math.abs(e.x - 640) < 170 && Math.abs(e.y - 430) < 45) {
      this.deadPresses++;
      this.app.log('dead-continue');
    }
  }

  key(k: KeyName): void {
    if (k === 'back') this.app.toTitle();
    else if (this.shownButtons) this.buttons.key(k);
  }

  debug() {
    return { t: this.t, rank: this.story?.rank() ?? '-', buttons: this.shownButtons, deadPresses: this.deadPresses };
  }

  draw(g: G): void {
    if (this.which === 'good') this.drawGood(g);
    else this.drawBad(g);
    this.buttons.draw(g, this.app.time);
    this.fx.draw(g);
  }

  // ---------------------------------------------------------------- bad

  private drawBad(g: G): void {
    const t = this.t, at = this.app.time;
    drawBackdrop(g, 'night', { t: at });
    g.fillStyle = 'rgba(15,18,38,0.35)';
    g.fillRect(0, 0, W, H);
    const late = phase(t, 3.0, 0.6);
    text(g, 'WHOOPS.', 640, 190, { size: 120, colour: C.white, alpha: phase(t, 0.4, 0.9) * (1 - late * 0.6) });
    g.save();
    g.translate(640, 300);
    g.scale(1.6, 1.6);
    g.globalAlpha = phase(t, 1.0, 0.5) * (1 - late);
    drawTokens(g, ['removed', 'removed', 'removed'], { right: 80, y: 0, dash: 'rgba(255,255,255,0.7)' });
    g.restore();
    const dead = phase(t, 1.5, 0.5) * (1 - late);
    if (dead > 0) {
      g.save();
      g.globalAlpha = dead;
      g.setLineDash([12, 8]);
      g.strokeStyle = C.grey;
      g.lineWidth = 4;
      g.beginPath();
      g.roundRect(640 - 160, 398, 320, 66, 33);
      g.stroke();
      g.restore();
      text(g, 'CONTINUE?', 640, 432, { size: 34, colour: C.grey, alpha: dead });
      text(g, 'there is no continue button for this one', 640, 520, { size: 26, family: 'body', weight: 700, colour: C.white, alpha: phase(t, 2.1, 0.5) * 0.95 * (1 - late) });
    }
    if (late > 0) {
      text(g, 'Good news: this was a game.', 640, 360, { size: 52, colour: C.white, alpha: phase(t, 3.2, 0.5) });
      text(g, 'Try again?', 640, 430, { size: 34, family: 'body', weight: 800, colour: C.white, alpha: phase(t, 3.6, 0.5) * 0.85 });
    }
  }

  // ---------------------------------------------------------------- good

  private drawGood(g: G): void {
    const t = this.t, at = this.app.time;
    const rm = this.app.reducedMotion;
    drawBackdrop(g, 'sky', { t: at });
    // Otto v3, too big for the frame, beaming from below
    const rise = rm ? 1 : ease.backOut(phase(t, 0.1, 0.8));
    drawOtto(g, { x: 640, y: 1010 - rise * 120, radius: 300, version: 3, eye: 'happy', t: at, ground: null, lookAt: { x: 640, y: 200 } });
    // cheering Tabs along the bottom
    const tabs: [number, TabColour, number][] = [[90, 'yellow', 1], [230, 'coral', 2], [1050, 'lilac', 3], [1190, 'mint', 4]];
    for (const [x, colour, seed] of tabs) {
      const hop = rm ? 0 : Math.max(0, Math.sin(at * 5 + seed)) * 24;
      drawTab(g, { x, y: 700, size: 92, colour, expression: 'cheer', arms: 'up', t: at, seed, lift: hop, accessory: seed === 2 ? 'partyHat' : undefined });
    }
    text(g, 'Tabletop got the version where the checks were done.', 640, 62, { size: 42, colour: C.navy, outline: C.white, outlineWidth: 10, maxWidth: 1200, alpha: phase(t, 0.15, 0.4) });
    const scenes = [
      { title: 'Buses on time. Every time.', draw: (g: G, x: number, y: number, p: number) => this.bus(g, x, y, p) },
      { title: 'The town cold: cured.', draw: (g: G, x: number, y: number, p: number) => this.cold(g, x, y, p) },
      { title: 'Gardens, grown with help.', draw: (g: G, x: number, y: number, p: number) => this.garden(g, x, y, p) },
    ];
    scenes.forEach((s, i) => {
      const a = phase(t, VIGNETTE_AT[i], 0.45);
      if (a <= 0) return;
      const k = rm ? 1 : ease.backOut(a);
      const cx = 232 + i * 408, cy = 262;
      g.save();
      g.translate(cx, cy + (1 - k) * 200);
      g.rotate([-0.04, 0.02, 0.035][i] * k);
      g.scale(k, k);
      if (rm) g.globalAlpha *= a;
      // polaroid
      paperRect(g, -180, -136, 360, 300, { fill: C.white, radius: 8, lineWidth: 4, lift: 12, seed: 70 + i });
      g.save();
      g.beginPath();
      g.rect(-162, -118, 324, 226);
      g.clip();
      s.draw(g, 0, -5, Math.max(0, t - VIGNETTE_AT[i]));
      g.restore();
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.strokeRect(-162, -118, 324, 226);
      text(g, s.title, 0, 136, { size: 25, colour: C.navy, maxWidth: 330 });
      g.restore();
    });
    // results
    const r = phase(t, RESULTS_AT, 0.3);
    if (r > 0) {
      const k = rm ? 1 : ease.backOut(r);
      g.save();
      g.translate(640, 498);
      g.scale(k, k);
      g.globalAlpha *= Math.min(1, r * 2);
      paperRect(g, -330, -48, 660, 96, { fill: C.paper, radius: 14, lineWidth: 4, lift: 10, seed: 88 });
      if (this.story) {
        text(g, 'STORY CLEAR', -300, -14, { size: 30, align: 'left', colour: C.greenDeep });
        text(g, `${this.story.score} cleared · ${this.story.losses ? `${this.story.losses} do-over${this.story.losses > 1 ? 's' : ''} used` : 'no do-overs used'}`, -300, 20, { size: 20, family: 'body', weight: 800, align: 'left' });
        text(g, 'RANK', 150, -22, { size: 18, family: 'body', weight: 800, colour: C.grey });
        text(g, this.story.rank(), 150, 12, { size: 32, colour: C.navy, maxWidth: 300 });
      } else {
        const best = this.app.progress.data.bestRank;
        text(g, 'THE GOOD ENDING', 0, -12, { size: 32, colour: C.greenDeep });
        text(g, best >= 0 ? `Your best story rank: ${RANKS[best]}` : 'Play the story to earn a rank', 0, 22, { size: 20, family: 'body', weight: 800 });
      }
      g.restore();
      if (this.newBestRank && this.story) stamp(g, 940, 450, 'NEW BEST', { size: 30, rotate: 0.16, slam: rm ? 1 : phase(t, RESULTS_AT + 0.2, 0.16) });
    }
  }

  private bus(g: G, x: number, y: number, p: number): void {
    // sky + road
    g.fillStyle = '#DDF2FA';
    g.fillRect(x - 170, y - 120, 340, 240);
    g.fillStyle = '#9AA1B8';
    g.fillRect(x - 170, y + 52, 340, 60);
    g.strokeStyle = C.white;
    g.lineWidth = 4;
    g.setLineDash([18, 14]);
    g.beginPath();
    g.moveTo(x - 170, y + 82);
    g.lineTo(x + 170, y + 82);
    g.stroke();
    g.setLineDash([]);
    // stop sign + timetable with a clock
    paperRect(g, x + 92, y - 70, 8, 120, { fill: C.navy, radius: 2, outline: null, lift: 0 });
    paperRect(g, x + 60, y - 100, 72, 50, { fill: C.white, radius: 4, lineWidth: 3, lift: 3, seed: 2 });
    text(g, '9:00', x + 96, y - 75, { size: 22 });
    // clock ticks round to 9:00 as the bus arrives
    const arrive = clamp(p / 1.6);
    const cx = x - 120, cy = y - 70;
    paperCircle(g, cx, cy, 28, { fill: C.white, lineWidth: 3, lift: 3, seed: 3 });
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.lineCap = 'round';
    const mins = lerp(-0.6, 0, ease.cubicOut(arrive));
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.sin(mins) * 20, cy - Math.cos(mins) * 20);
    g.moveTo(cx, cy);
    g.lineTo(cx - 13, cy);
    g.stroke();
    // the bus pulls in and stops exactly at the sign
    const bx = lerp(x - 420, x - 30, ease.cubicOut(arrive));
    const by = y + 40 + (arrive < 1 ? Math.sin(p * 30) * 1.5 : 0);
    paperRect(g, bx - 100, by - 70, 200, 84, { fill: C.yellow, radius: 14, lineWidth: 4, lift: 4, seed: 9 });
    for (let i = 0; i < 4; i++) paperRect(g, bx - 86 + i * 44, by - 58, 34, 30, { fill: '#CFF0FB', radius: 5, lineWidth: 3, lift: 0, seed: 10 + i });
    paperCircle(g, bx - 56, by + 16, 16, { fill: C.navy, lineWidth: 0, outline: null, lift: 2 });
    paperCircle(g, bx + 56, by + 16, 16, { fill: C.navy, lineWidth: 0, outline: null, lift: 2 });
    text(g, 'ON TIME', bx, by - 6, { size: 18, colour: C.navy });
    // a waiting Tab cheers when it stops
    const cheer = arrive >= 1;
    drawTab(g, { x: x + 140, y: y + 70, size: 44, colour: 'pink', expression: cheer ? 'cheer' : 'neutral', arms: cheer ? 'up' : 'down', t: this.app.time, seed: 8, lift: cheer ? Math.max(0, Math.sin(p * 9)) * 10 : 0 });
  }

  private cold(g: G, x: number, y: number, p: number): void {
    g.fillStyle = '#FFF1E6';
    g.fillRect(x - 170, y - 120, 340, 240);
    const cured = p > 1.0;
    const k = clamp((p - 0.6) / 0.5);
    // Otto hands over a steaming mug of medicine
    drawOtto(g, { x: x + 80, y: y - 10, radius: 52, version: 3, eye: 'happy', t: this.app.time, ground: y + 92, armL: { to: { x: lerp(x + 20, x - 22, ease.cubicOut(k)), y: y + 10 }, hand: 'mitten' } });
    paperRect(g, lerp(x + 6, x - 36, ease.cubicOut(k)) - 14, y + 2, 28, 30, { fill: C.white, radius: 5, lineWidth: 3, lift: 3, seed: 4 });
    // the patient: red nose and a thermometer, then fine
    drawTab(g, { x: x - 92, y: y + 92, size: 76, colour: 'mint', expression: cured ? 'laugh' : 'sad', arms: cured ? 'up' : 'down', t: this.app.time, seed: 6, lift: cured ? Math.max(0, Math.sin(p * 8)) * 12 : 0, eyesClosed: !cured && Math.sin(p * 7) > 0.6 });
    if (!cured) {
      paperCircle(g, x - 92, y + 30, 8, { fill: C.red, lineWidth: 2, lift: 1, seed: 1 });
      g.strokeStyle = C.navy;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x - 82, y + 40);
      g.lineTo(x - 50, y + 26);
      g.stroke();
      text(g, 'ah-choo', x - 100, y - 60, { size: 20, family: 'body', weight: 800, colour: C.grey, alpha: pulse((p * 1.3) % 1) });
    } else {
      // tissues fly off, sparkles
      const f = clamp(p - 1);
      paperRect(g, x - 150 - f * 120, y - 60 - f * 120, 34, 26, { fill: C.white, radius: 4, lineWidth: 2.5, lift: 2, seed: 5, alpha: 1 - f });
      for (let i = 0; i < 4; i++) text(g, '✦', x - 92 + Math.cos(i * 1.6 + p * 2) * 60, y - 4 + Math.sin(i * 1.6 + p * 2) * 30 - 30, { size: 20, colour: C.yellowDeep, alpha: 1 - clamp(p - 2) });
    }
  }

  private garden(g: G, x: number, y: number, p: number): void {
    g.fillStyle = '#E8F7EE';
    g.fillRect(x - 170, y - 120, 340, 240);
    g.fillStyle = '#8FD1BA';
    g.fillRect(x - 170, y + 60, 340, 60);
    const colours = [C.pink, C.yellow, C.lilac, C.coral, C.white];
    for (let i = 0; i < 5; i++) {
      const fx = x - 130 + i * 52;
      const grow = clamp((p - 0.3 - i * 0.18) / 0.6);
      const h = 18 + ease.backOut(grow) * (50 + (i % 2) * 22);
      g.strokeStyle = C.greenDeep;
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(fx, y + 62);
      g.lineTo(fx, y + 62 - h);
      g.stroke();
      if (grow > 0.4) {
        const b = ease.backOut(clamp((grow - 0.4) / 0.6));
        for (let k = 0; k < 5; k++) paperCircle(g, fx + Math.cos(k * 1.256) * 11 * b, y + 62 - h + Math.sin(k * 1.256) * 11 * b, 9 * b, { fill: colours[i], lineWidth: 2.5, lift: 1, seed: i * 5 + k });
        paperCircle(g, fx, y + 62 - h, 6 * b, { fill: C.yellowDeep, lineWidth: 2, lift: 0, seed: 40 + i });
      }
    }
    // Otto with a watering can
    const ox = x + 96 + Math.sin(p * 1.2) * 20;
    drawOtto(g, { x: ox, y: y - 64, radius: 34, version: 3, eye: 'happy', t: this.app.time, ground: null, armR: { to: { x: ox - 46, y: y - 40 }, hand: 'mitten' } });
    paperRect(g, ox - 74, y - 52, 34, 24, { fill: C.cyan, radius: 5, lineWidth: 3, lift: 2, seed: 7 });
    g.strokeStyle = 'rgba(57,198,232,0.8)';
    g.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const d = ((p * 2 + i * 0.25) % 1);
      g.beginPath();
      g.moveTo(ox - 82 - i * 4, y - 38 + d * 70);
      g.lineTo(ox - 82 - i * 4, y - 30 + d * 70);
      g.stroke();
    }
  }
}

// ---------------------------------------------------------------- closing card

export class ClosingScene implements Scene {
  readonly name = 'closing';
  readonly bar = THEMES.paper.bar;
  private buttons: ButtonGroup;
  private t = 0;
  private readonly introUrl: string;

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.introUrl = source('SEQ-FAST').url;
    const p = app.progress.data;
    const n = LOG.filter((e) => p.log.includes(e.id)).length;
    // The intro button sits under a real <a> (see enter); keyboard focus hands over to it.
    this.buttons.add({ x: 640, y: 226, w: 760, h: 92, label: 'Read the 10-minute intro ↗', sub: 'Intro to AI safety, by aisafety.info · opens in a new tab', fill: C.yellow, size: 36, onPress: () => {}, id: 'intro' });
    this.buttons.add({ x: 640, y: 392, w: 760, h: 84, label: 'Open your Incident Log', sub: `${n} / ${LOG.length} entries collected`, size: 34, onPress: () => app.route('#log'), id: 'log' });
    this.buttons.add({ x: 640, y: 492, w: 760, h: 84, label: 'Play Overtime', sub: p.bestOvertime ? `Endless and faster. Your best: ${p.bestOvertime}` : 'Endless, and it keeps getting faster', size: 34, onPress: () => app.startOvertime(), id: 'overtime' });
    this.buttons.add({ x: 640, y: 652, w: 220, h: 60, label: 'Title', size: 28, onPress: () => app.toTitle(), id: 'title' });
    this.buttons.buttons.forEach((b) => (b.appear = 0));
  }

  enter(): void {
    const specs: OverlaySpec[] = [
      { id: 'intro-link', kind: 'link', x: 260, y: 180, w: 760, h: 92, href: this.introUrl, text: 'Read the 10-minute intro to AI safety (opens in a new tab)', onClick: () => this.app.audio.click() },
      { id: 'intro-url', kind: 'text', x: 340, y: 282, w: 600, h: 30, text: this.introUrl, size: 17, colour: '#1B2140', align: 'center' },
    ];
    this.app.overlay.set(this, specs);
    this.app.audio.startMusic(0.9, 0);
    this.app.audio.setAct(0);
    this.app.audio.setTempo(0.9);
    this.app.audio.setMusicLevel(0.55);
  }

  exit(): void {
    this.app.overlay.clear(this);
  }

  update(dt: number): void {
    this.t += dt;
    this.buttons.update(dt);
    this.buttons.buttons.forEach((b, i) => (b.appear = this.app.reducedMotion ? phase(this.t, 0.1, 0.25) : ease.backOut(phase(this.t, 0.15 + i * 0.08, 0.35))));
  }

  input(e: InputEvent): void {
    this.buttons.handle(e);
  }

  key(k: KeyName): void {
    if (k === 'back') return this.app.toTitle();
    this.buttons.key(k);
    if (this.buttons.focused?.spec.id === 'intro') this.app.overlay.focus('intro-link');
    else this.app.stage.canvas.focus({ preventScroll: true });
  }

  debug() {
    return { t: this.t, link: this.introUrl };
  }

  draw(g: G): void {
    const at = this.app.time;
    drawBackdrop(g, 'paper', { t: at, plain: true });
    text(g, 'THAT WAS THE EASY VERSION', 640, 84, { size: 62, shadow: 5 });
    text(g, 'Real people work on every one of these problems. Here’s where to start.', 640, 140, { size: 24, family: 'body', weight: 800, colour: C.navy, alpha: phase(this.t, 0.3, 0.4) });
    this.buttons.draw(g, at);
    // the link, as text you can select and copy (a DOM span sits exactly here)
    const a = this.buttons.byId('intro')?.appear ?? 0;
    if (a > 0.5) {
      paperRect(g, 340, 282, 600, 30, { fill: C.white, radius: 8, lineWidth: 2.5, lift: 0, seed: 21, outline: 'rgba(27,33,64,0.3)' });
      text(g, 'or copy the link:', 330, 297, { size: 16, family: 'body', weight: 800, align: 'right', colour: C.grey });
    }
    drawOtto(g, { x: 1150, y: 470, radius: 66, version: 3, eye: 'happy', t: at, lookAt: { x: 640, y: 300 } });
    drawTab(g, { x: 130, y: 650, size: 100, colour: 'yellow', expression: 'happy', arms: 'wave', t: at, seed: 2 });
    drawTab(g, { x: 1150, y: 690, size: 70, colour: 'lilac', expression: 'happy', accessory: 'clipboard', arms: 'hold', t: at, seed: 4 });
    if (this.t > 1.2 && this.t < 6) say(g, 210, 470, 'Thanks for playing!', { tail: { x: 150, y: 560 }, scale: ease.backOut(phase(this.t, 1.2, 0.3)), size: 22 });
  }
}
