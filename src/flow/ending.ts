/** Good ending, bad ending and the closing card. Hooks: the app routes #ending-good/#ending-bad/#closing here. */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { source } from '../content/sources';
import {
  ButtonGroup, C, THEMES, W, drawBackdrop, drawOtto, drawTab, drawTokens, phase, sign, text, type TabColour,
} from '../kit';
import type { App } from './app';
import { RunScene } from './run';
import type { Story } from './modes';

export class EndingScene implements Scene {
  readonly name: string;
  readonly bar: string;
  private t = 0;
  private buttons: ButtonGroup;
  private fx = new Particles(new Rng(31));
  private shownButtons = false;
  private autoDone = false;

  constructor(private app: App, private which: 'good' | 'bad', private story: Story | null) {
    this.name = `ending-${which}`;
    this.bar = which === 'good' ? THEMES.sky.bar : THEMES.night.bar;
    this.buttons = new ButtonGroup(() => app.audio.click());
  }

  enter(): void {
    const p = this.app.progress;
    p.unlockLog(this.which === 'good' ? 'ending-good' : 'ending-bad');
    if (this.which === 'good') {
      if (this.story) p.set('storyFinished', true);
      p.set('goodEnding', true);
      this.app.audio.startMusic(1);
      this.app.audio.setTempo(1);
      this.app.audio.setMusicLevel(0.9);
      this.app.audio.sfx('win');
    } else {
      p.set('badEnding', true);
      this.app.audio.stopMusic();
    }
  }

  private showButtons(): void {
    if (this.shownButtons) return;
    this.shownButtons = true;
    if (this.which === 'good') {
      this.buttons.add({ x: 1080, y: 650, w: 280, h: 74, label: 'Continue', fill: C.yellow, onPress: () => this.app.go(new ClosingScene(this.app)), id: 'continue' });
    } else {
      this.buttons.add({ x: 520, y: 600, w: 300, h: 74, label: 'Try again', fill: C.yellow, onPress: () => this.retry(), id: 'retry' });
      this.buttons.add({ x: 780, y: 600, w: 200, h: 74, label: 'Title', onPress: () => this.app.toTitle(), id: 'title' });
    }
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
    const wait = this.which === 'good' ? 1.6 : 3;
    if (this.t >= wait) this.showButtons();
    if (this.which === 'good' && Math.floor(this.t / 1.4) !== Math.floor((this.t - dt) / 1.4)) {
      this.fx.confetti(200 + ((this.t * 377) % 880), 120, { count: 18, power: 300, angle: Math.PI / 2, spread: 1.2 });
    }
    if (this.app.auto && !this.autoDone && this.t > wait + 0.5 && this.which === 'good') {
      // autoplay: good → closing card; bad → stay (tests read the state)
      this.autoDone = true;
      this.buttons.byId('continue')?.spec.onPress();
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
    return { t: this.t, rank: this.story?.rank() ?? '-' };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.t, at = this.app.time;
    if (this.which === 'good') {
      drawBackdrop(g, 'sky', { t: at });
      drawOtto(g, { x: 640, y: 660, radius: 250, version: 3, eye: 'happy', t: at, ground: null });
      const tabs: [number, TabColour, number][] = [[150, 'yellow', 1], [300, 'coral', 2], [980, 'lilac', 3], [1130, 'mint', 4]];
      for (const [x, colour, seed] of tabs) {
        const hop = Math.max(0, Math.sin(at * 5 + seed)) * 26;
        drawTab(g, { x, y: 668, size: 104, colour, expression: 'cheer', arms: 'up', t: at, seed, lift: hop });
      }
      sign(g, 640, 290, 'CHECKED · 9/9', { size: 40, colour: C.greenDeep, rotate: -0.03 });
      text(g, 'Tabletop got the version where the checks were done.', 640, 96, { size: 42, colour: C.navy, outline: C.white, outlineWidth: 10, maxWidth: 1180, alpha: phase(t, 0.2, 0.4) });
      text(g, 'Otto fixed the bus timetable and cured the town cold.', 640, 152, { size: 28, family: 'body', weight: 800, colour: C.navy, alpha: phase(t, 0.7, 0.4) });
      if (this.story) text(g, `Story clear · Rank: ${this.story.rank()} · Score ${this.story.score}`, 640, 200, { size: 26, family: 'body', weight: 800, colour: C.greenDeep, alpha: phase(t, 1.1, 0.4) });
    } else {
      drawBackdrop(g, 'night', { t: at });
      text(g, 'WHOOPS.', 640, 200, { size: 120, colour: C.white, alpha: phase(t, 0.3, 0.6) });
      g.save();
      g.translate(640, 300);
      g.scale(1.6, 1.6);
      g.globalAlpha = phase(t, 0.8, 0.4);
      drawTokens(g, ['removed', 'removed', 'removed'], { right: 80, y: 0, dash: 'rgba(255,255,255,0.7)' });
      g.restore();
      if (t < 3) {
        g.save();
        g.globalAlpha = phase(t, 1.2, 0.4);
        g.setLineDash([12, 8]);
        g.strokeStyle = C.grey;
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(640 - 150, 400, 300, 64, 32);
        g.stroke();
        g.restore();
        text(g, 'CONTINUE?', 640, 434, { size: 34, colour: C.grey, alpha: phase(t, 1.2, 0.4) });
        text(g, 'there is no continue button for this one', 640, 520, { size: 26, family: 'body', weight: 800, colour: C.white, alpha: phase(t, 1.8, 0.4) * 0.8 });
      } else {
        text(g, 'Good news: this was a game.', 640, 440, { size: 44, colour: C.white, alpha: phase(t, 3, 0.4) });
        text(g, 'Try again?', 640, 500, { size: 32, family: 'body', weight: 800, colour: C.white, alpha: phase(t, 3.2, 0.4) * 0.85 });
      }
    }
    this.buttons.draw(g, at);
    this.fx.draw(g);
  }
}

export class ClosingScene implements Scene {
  readonly name = 'closing';
  readonly bar = THEMES.paper.bar;
  private buttons: ButtonGroup;
  private t = 0;
  private note = '';

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    const intro = source('SEQ-FAST');
    this.buttons.add({ x: 640, y: 250, w: 620, h: 78, label: 'Read the 10-minute intro', sub: 'aisafety.info · Intro to AI safety', fill: C.white, onPress: () => this.open(intro.url), id: 'intro' });
    this.buttons.add({ x: 640, y: 350, w: 620, h: 78, label: 'Open your Incident Log', fill: C.white, onPress: () => app.route('#log'), id: 'log' });
    this.buttons.add({ x: 640, y: 450, w: 620, h: 78, label: 'Send a friend the Off Switch', fill: C.white, onPress: () => this.share(), id: 'share' });
    this.buttons.add({ x: 640, y: 640, w: 240, h: 64, label: 'Title', fill: C.yellow, onPress: () => app.toTitle(), id: 'title', size: 30 });
  }

  private open(url: string): void {
    let w: Window | null = null;
    try {
      w = window.open(url, '_blank', 'noopener');
    } catch {
      w = null;
    }
    if (!w) this.note = url;
  }

  private share(): void {
    const url = location.href.split('#')[0] + '#g-offswitch';
    this.note = url;
    try {
      void navigator.clipboard?.writeText(url).then(() => (this.note = 'Link copied: ' + url), () => {});
    } catch {
      /* clipboard blocked: the link is shown instead */
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.buttons.update(dt);
  }

  input(e: InputEvent): void {
    this.buttons.handle(e);
  }

  key(k: KeyName): void {
    if (k === 'back') this.app.toTitle();
    else this.buttons.key(k);
  }

  draw(g: CanvasRenderingContext2D): void {
    drawBackdrop(g, 'paper', { t: this.app.time, plain: true });
    text(g, 'THAT WAS THE EASY VERSION', 640, 120, { size: 64, shadow: 5 });
    this.buttons.draw(g, this.app.time);
    text(g, 'Real people work on every one of these problems.', 640, 545, { size: 26, family: 'body', weight: 800, colour: C.navy });
    if (this.note) text(g, this.note, 640, 585, { size: 18, family: 'body', weight: 800, colour: C.greenDeep, maxWidth: W - 80 });
    drawOtto(g, { x: 1110, y: 560, radius: 60, version: 3, eye: 'happy', t: this.app.time, lookAt: { x: 640, y: 350 } });
    drawTab(g, { x: 170, y: 650, size: 100, colour: 'yellow', expression: 'happy', arms: 'wave', t: this.app.time, seed: 2 });
  }
}
