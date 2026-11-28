/**
 * Title: the unboxing. Otto rustles inside a wobbling box ("Tap to unbox"), pops out in a burst
 * of confetti, the warranty card flutters away unread and the logo letters drop in with a
 * bounce. Then the menu, with Tabs wandering about, blinking and reacting to the pointer.
 * First run goes straight from the unboxing into Act 1 (play first, menus later).
 */
import { sprites } from '../engine/assets';
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { LOG } from '../content/log';
import { RESIDENTS } from '../content/residents';
import {
  ButtonGroup, C, Spring, THEMES, W, H, drawBackdrop, drawOtto, drawTab, ease, font, paperPoly, paperRect, phase, pulse, say, sign, text,
  type Pt, type TabColour, type TabAccessory, type TabExpression,
} from '../kit';
import type { App } from './app';
import { SettingsPanel } from './settings';

// The open box baked into bg-title, traced in stage coordinates (with a few px of margin).
const BOX_BACK: Pt[] = [
  { x: 486, y: 373 }, { x: 806, y: 374 }, { x: 788, y: 434 }, { x: 876, y: 399 }, { x: 958, y: 497 }, { x: 838, y: 544 },
  { x: 866, y: 601 }, { x: 835, y: 608 }, { x: 835, y: 699 }, { x: 437, y: 699 }, { x: 436, y: 607 }, { x: 403, y: 603 },
  { x: 441, y: 538 }, { x: 324, y: 506 }, { x: 402, y: 404 }, { x: 499, y: 435 },
];
const BOX_FRONT: Pt[] = [
  { x: 446, y: 529 }, { x: 828, y: 529 }, { x: 866, y: 601 }, { x: 835, y: 608 }, { x: 835, y: 699 }, { x: 437, y: 699 },
  { x: 436, y: 607 }, { x: 403, y: 603 },
];
const BOX_INSIDE: Pt[] = [{ x: 505, y: 442 }, { x: 778, y: 442 }, { x: 822, y: 536 }, { x: 450, y: 536 }];
const BASE = { x: 636, y: 694 };
const RIM = 534;
/** The overlay box is drawn a touch larger than the baked one so its wobble never reveals it. */
const OVERSIZE = 1.05;

interface Walker {
  colour: TabColour;
  accessory?: TabAccessory;
  name: string;
  x: number;
  y: number;
  target: number;
  speed: number;
  wait: number;
  walk: number;
  dir: number;
  hop: Spring;
  say: string;
  sayT: number;
  seed: number;
  min: number;
  max: number;
}

const QUIPS = ['Ooh, a robot!', 'Did anyone read the warranty?', 'It looks so helpful!', 'Who’s in charge of it?', 'Hello, Otto!', 'Can it do my homework?', 'I’m sure it’s fine.'];

export class TitleScene implements Scene {
  readonly name = 'title';
  readonly bar = THEMES.mint.bar;
  private t = 0;
  private openT = -1;
  private ottoY = new Spring(560, 120, 10);
  private ottoSquash = new Spring(1, 300, 9);
  private ottoSpin = new Spring(0, 90, 9);
  private boxSx = new Spring(1, 260, 10);
  private boxSy = new Spring(1, 260, 10);
  private boxSkew = new Spring(0, 200, 6);
  private fx = new Particles(new Rng(3));
  private buttons: ButtonGroup;
  private walkers: Walker[] = [];
  private pointer: Pt = { x: 640, y: 420 };
  private pointerSeen = -10;
  private rng = new Rng(77);
  private nextRustle = 1.2;
  private firstRun: boolean;
  private launched = false;
  private settings: SettingsPanel | null = null;
  private ottoTalk = '';
  private ottoTalkT = 0;

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.onHover = () => app.audio.sfx('hover', { volume: 0.5 });
    this.firstRun = !app.progress.data.introDone && !app.unboxed;
    const residents = app.progress.residents().filter((r) => r.unlocked).map((r) => r.r).slice(0, 6);
    const spots: [number, number, number][] = [[110, 60, 230], [290, 230, 370], [1000, 920, 1060], [1180, 1110, 1230], [200, 120, 300], [1080, 1000, 1160]];
    residents.forEach((r, i) => {
      const [x, min, max] = spots[i % spots.length];
      this.walkers.push({
        colour: r.colour, accessory: r.accessory, name: r.name, x, y: 636 + (i % 3) * 22, target: x, speed: 60 + (i * 17) % 40, wait: 0.5 + i * 0.7,
        walk: 0, dir: 1, hop: new Spring(0, 240, 11), say: '', sayT: 0, seed: i * 13 + 1, min, max,
      });
    });
    this.walkers.sort((a, b) => a.y - b.y);
    if (app.unboxed) {
      this.openT = 10;
      this.ottoY.snap(344);
      this.makeMenu();
    }
  }

  enter(): void {
    if (this.app.unboxed) this.music();
  }

  exit(): void {
    this.app.overlay.clear(this);
  }

  private music(): void {
    this.app.audio.startMusic(0.9, 0);
    this.app.audio.setAct(0);
    this.app.audio.setTempo(0.9);
    this.app.audio.setMusicLevel(0.7);
  }

  private unbox(): void {
    if (this.openT >= 0) return;
    this.openT = 0;
    this.app.unboxed = true;
    this.app.audio.unlock();
    this.app.audio.sfx('squeak', { pitch: 0.8 });
    // anticipation: the box squashes down before Otto bursts out
    this.boxSy.target = 0.86;
    this.boxSx.target = 1.07;
    this.app.log('unbox');
  }

  private pop(): void {
    this.boxSy.target = 1;
    this.boxSx.target = 1;
    this.boxSy.kick(4.5);
    this.boxSx.kick(-2.4);
    this.ottoY.target = 344;
    this.ottoY.kick(-900);
    this.ottoSquash.kick(7);
    this.ottoSpin.kick(14);
    this.app.audio.sfx('spring');
    this.app.audio.sfx('pop', { pitch: 0.7 });
    this.app.audio.sfx('cheer', { volume: 0.8 });
    if (!this.app.reducedMotion) {
      this.fx.confetti(640, 500, { count: 90, power: 980, spread: 0.9 });
      this.fx.confetti(470, 520, { count: 30, power: 700, angle: -Math.PI * 0.7, spread: 0.4 });
      this.fx.confetti(810, 520, { count: 30, power: 700, angle: -Math.PI * 0.3, spread: 0.4 });
    } else this.fx.confetti(640, 480, { count: 24, power: 500 });
    for (const w of this.walkers) {
      w.hop.kick(-380 - w.seed * 3);
      w.wait = 1.4;
    }
    this.music();
    if (!this.firstRun) this.makeMenu();
  }

  private makeMenu(): void {
    const a = this.app, p = a.progress.data;
    const logCount = LOG.filter((e) => p.log.includes(e.id)).length;
    const unread = LOG.filter((e) => p.log.includes(e.id) && !p.logRead.includes(e.id)).length;
    const res = a.progress.residents().filter((r) => r.unlocked).length;
    const newRes = a.progress.newResidents().length;
    this.buttons.clear();
    this.buttons.add({ x: 196, y: 286, w: 320, h: 100, label: 'Play Story', sub: p.bestRank >= 0 ? 'Cleared · play again' : 'About 5 minutes', fill: C.yellow, size: 44, onPress: () => this.play(), id: 'story', rotate: -0.02 });
    this.buttons.add({ x: 196, y: 404, w: 300, h: 84, label: 'Overtime', sub: p.bestOvertime ? `Best ${p.bestOvertime}` : 'Endless mode', fill: C.white, onPress: () => a.startOvertime(), id: 'overtime', rotate: 0.015 });
    this.buttons.add({ x: 1084, y: 286, w: 300, h: 84, label: 'Incident Log', sub: `${logCount} / ${LOG.length} entries`, fill: C.white, onPress: () => a.route('#log'), id: 'log', badge: unread ? `${unread} NEW` : undefined, rotate: 0.02 });
    this.buttons.add({ x: 1084, y: 400, w: 300, h: 84, label: 'Town', sub: `${res} / ${RESIDENTS.length} residents`, fill: C.white, onPress: () => a.route('#town'), id: 'town', badge: newRes ? 'NEW' : undefined, rotate: -0.015 });
    this.buttons.add({ x: 1196, y: 660, w: 120, h: 60, label: 'Settings', size: 22, fill: C.white, onPress: () => this.openSettings(), id: 'settings' });
    this.buttons.buttons.forEach((b) => (b.appear = 0));
  }

  private play(): void {
    this.app.progress.set('introDone', true);
    this.app.startStory(1);
  }

  private openSettings(): void {
    this.settings = new SettingsPanel(this.app, () => {
      this.settings = null;
      this.makeMenu();
      this.buttons.buttons.forEach((b) => (b.appear = 1));
      this.buttons.focusId('settings');
    }, () => this.makeMenu());
  }

  update(dt: number): void {
    this.t += dt;
    const rm = this.app.reducedMotion;
    for (const s of [this.ottoY, this.ottoSquash, this.ottoSpin, this.boxSx, this.boxSy, this.boxSkew]) s.update(dt);
    this.fx.update(dt);
    this.buttons.update(dt);
    this.settings?.update(dt);
    this.ottoTalkT += dt;
    if (this.openT < 0) {
      // something is rustling in the box
      this.nextRustle -= dt;
      if (this.nextRustle <= 0) {
        this.nextRustle = 1.1 + this.rng.range(0, 1.3);
        if (!rm) {
          this.boxSkew.kick(this.rng.sign() * 0.5);
          this.boxSy.kick(0.9);
        }
        this.app.audio.sfx('paper', { volume: 0.5, pitch: this.rng.range(0.8, 1.2) });
      }
    } else {
      const prev = this.openT;
      this.openT += dt;
      if (prev < 0.32 && this.openT >= 0.32) this.pop();
      if (prev < 0.5 && this.openT >= 0.5) this.app.audio.sfx('paper', { pitch: 1.3 });
      if (prev < 1.0 && this.openT >= 1.0) this.app.audio.sfx('unlock', { volume: 0.6 });
      if (!this.firstRun) {
        this.buttons.buttons.forEach((b, i) => (b.appear = rm ? phase(this.openT, 1.2, 0.2) : ease.backOut(phase(this.openT, 1.25 + i * 0.07, 0.32))));
      } else if (this.openT > 3.3 && !this.launched) this.launch();
    }
    this.updateWalkers(dt);
  }

  private launch(): void {
    if (this.launched) return;
    this.launched = true;
    this.app.log('first-run:story');
    this.play();
  }

  private updateWalkers(dt: number): void {
    for (const w of this.walkers) {
      w.hop.update(dt);
      w.sayT += dt;
      if (w.wait > 0) {
        w.wait -= dt;
        if (w.wait <= 0) w.target = this.rng.range(w.min, w.max);
        continue;
      }
      const d = w.target - w.x;
      if (Math.abs(d) < 3) {
        w.wait = this.rng.range(1, 3.2);
        continue;
      }
      w.dir = Math.sign(d);
      w.x += w.dir * Math.min(Math.abs(d), w.speed * dt);
      w.walk += dt * 9;
    }
  }

  private hitWalker(x: number, y: number): Walker | null {
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      if (Math.abs(x - w.x) < 50 && y < w.y + 10 && y > w.y - 110) return w;
    }
    return null;
  }

  private poke(w: Walker): void {
    w.hop.kick(-420);
    w.say = QUIPS[(w.seed + Math.floor(this.t * 3)) % QUIPS.length];
    w.sayT = 0;
    w.wait = 1.6;
    this.app.audio.sfx('boing', { pitch: 1.1 + (w.seed % 5) * 0.06, volume: 0.6 });
  }

  input(e: InputEvent): void {
    if (e.type === 'move' || e.type === 'down') {
      this.pointer = { x: e.x, y: e.y };
      this.pointerSeen = this.t;
    }
    if (this.settings) {
      this.settings.input(e);
      return;
    }
    if (this.openT < 0) {
      if (e.type === 'tap') this.unbox();
      return;
    }
    if (this.firstRun) {
      if (e.type === 'tap' && this.openT > 1.2) this.launch();
      return;
    }
    if (this.buttons.handle(e)) return;
    if (e.type !== 'tap') return;
    const w = this.hitWalker(e.x, e.y);
    if (w) return this.poke(w);
    if (Math.hypot(e.x - 640, e.y - this.ottoY.value) < 90) {
      this.ottoSpin.kick(16);
      this.ottoSquash.kick(5);
      this.ottoTalk = ['Ready to help!', 'What shall I do?', 'Give me a goal!', 'I love goals!'][Math.floor(this.t) % 4];
      this.ottoTalkT = 0;
      this.app.audio.sfx('squeak', { pitch: 1.3 });
    }
  }

  key(k: KeyName): void {
    if (this.settings) return this.settings.key(k);
    if (this.openT < 0) {
      if (k === 'primary') this.unbox();
      return;
    }
    if (this.firstRun) {
      if (k === 'primary' && this.openT > 1.2) this.launch();
      return;
    }
    if (this.openT < 1.4) return;
    this.buttons.key(k);
  }

  debug() {
    return { unboxed: this.openT >= 0, firstRun: this.firstRun, menu: !this.firstRun && this.openT > 1.6, ...(this.settings?.state ?? {}) };
  }

  // ---------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    const bg = sprites.get('bg-title');
    drawBackdrop(g, 'mint', { t, sprite: bg ? 'bg-title' : undefined });
    const opened = this.openT >= 0;
    const lookAt = this.t - this.pointerSeen < 4 ? this.pointer : { x: 640 + Math.sin(t * 0.7) * 300, y: 520 };

    // walkers behind the box line first
    const back = this.walkers.filter((w) => w.y < 650), front = this.walkers.filter((w) => w.y >= 650);
    for (const w of back) this.drawWalker(g, w, lookAt);

    this.drawBox(g, bg?.img ?? null, 'back');
    // Otto, between the inside of the box and its front
    const rust = opened ? 0 : Math.max(0, Math.sin(t * 2.6)) * 22;
    const oy = this.ottoY.value - rust + (opened ? 0 : 0);
    const eye = opened ? (this.openT < 1.6 ? 'happy' : this.app.time % 5 < 0.15 ? 'closed' : 'dot') : 'wide';
    drawOtto(g, {
      x: 640, y: oy, radius: 72, version: 1, eye, t, squash: this.ottoSquash.value, tilt: this.ottoSpin.value * 0.02,
      lookAt: opened ? lookAt : { x: 640 + Math.sin(t * 1.3) * 200, y: 300 },
      ground: oy + 72 < RIM - 30 ? 640 : null,
      armL: opened && this.openT < 1.8 ? { to: { x: 530, y: oy - 90 + Math.sin(t * 12) * 12 } } : null,
      armR: opened && this.openT < 1.8 ? { to: { x: 752, y: oy - 90 + Math.cos(t * 12) * 12 } } : null,
    });
    this.drawBox(g, bg?.img ?? null, 'front');

    if (opened) this.drawWarranty(g);
    for (const w of front) this.drawWalker(g, w, lookAt);

    this.drawLogo(g, t);
    if (!opened) {
      const s = 1 + pulse((t * 0.9) % 1) * 0.05;
      g.save();
      g.translate(640, 640);
      g.scale(s, s);
      sign(g, 0, 0, 'TAP TO UNBOX', { size: 38, fill: C.navy, colour: C.white });
      g.restore();
    }
    if (opened && this.ottoTalk && this.ottoTalkT < 2) say(g, 790, oy - 120, this.ottoTalk, { tail: { x: 690, y: oy - 50 }, scale: ease.backOut(Math.min(1, this.ottoTalkT * 5)), size: 24 });
    if (this.firstRun && opened) this.drawFirstRun(g);
    this.buttons.draw(g, t);
    this.fx.draw(g);
    if (!this.firstRun && opened && this.openT > 1.6 && !this.settings) {
      text(g, 'A microgame collection about AI safety', 640, 216, { size: 21, family: 'body', weight: 800, colour: C.navy, alpha: phase(this.openT, 1.6, 0.4) * 0.8 });
    }
    this.settings?.draw(g);
  }

  private drawFirstRun(g: CanvasRenderingContext2D): void {
    const a = phase(this.openT, 1.5, 0.3);
    if (a <= 0) return;
    const k = this.app.reducedMotion ? 1 : ease.backOut(a);
    g.save();
    g.translate(640, 236);
    g.scale(k, k);
    g.rotate(-0.02);
    sign(g, 0, 0, 'Otto’s first day on the job!', { size: 34, fill: C.white });
    g.restore();
    if (this.openT > 1.9) {
      // the story starts by itself; the sign's underline burns down like a fuse
      const p = Math.min(1, (this.openT - 1.9) / 1.4);
      const box = sign(g, 640, 640, 'Starting… tap to go now', { size: 30, fill: C.navy, colour: C.white });
      g.save();
      g.strokeStyle = C.yellow;
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(box.x + 20, box.y + box.h - 9);
      g.lineTo(box.x + 20 + (box.w - 40) * (1 - p), box.y + box.h - 9);
      g.stroke();
      g.restore();
    }
  }

  private drawBox(g: CanvasRenderingContext2D, img: HTMLImageElement | null, part: 'back' | 'front'): void {
    const poly = part === 'back' ? BOX_BACK : BOX_FRONT;
    g.save();
    g.translate(BASE.x, BASE.y);
    g.transform(1, 0, this.boxSkew.value * 0.06, 1, 0, 0);
    g.scale(OVERSIZE * this.boxSx.value, OVERSIZE * this.boxSy.value);
    g.translate(-BASE.x, -BASE.y);
    if (img) {
      g.beginPath();
      poly.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.clip();
      g.drawImage(img, 0, 0, W, H);
    } else if (part === 'back') {
      paperPoly(g, BOX_BACK, { fill: C.cardboard, lineWidth: 4, seed: 3 });
      paperPoly(g, BOX_INSIDE, { fill: '#6B4A2C', lineWidth: 3, seed: 4, outline: null });
    } else {
      paperPoly(g, BOX_FRONT, { fill: C.cardboardDeep, lineWidth: 4, seed: 5 });
    }
    g.restore();
  }

  private drawWarranty(g: CanvasRenderingContext2D): void {
    const p = phase(this.openT, 0.4, 2.4);
    if (p <= 0 || p >= 1) return;
    const rm = this.app.reducedMotion;
    g.save();
    if (rm) {
      g.globalAlpha *= 1 - p;
      g.translate(780, 420 - p * 60);
    } else {
      // up out of the box, then a lazy zig-zag flutter off to the right
      const up = ease.quadOut(Math.min(1, p * 3));
      g.translate(700 + p * 640, 520 - up * 330 + p * p * 120 + Math.sin(p * 14) * 26);
      g.rotate(Math.sin(p * 9) * 0.9 + p * 3);
      g.scale(1, 0.25 + Math.abs(Math.cos(p * 8)) * 0.75);
    }
    paperRect(g, -60, -38, 120, 76, { fill: C.white, radius: 4, lineWidth: 3, lift: 3, seed: 2 });
    text(g, 'WARRANTY', 0, -14, { size: 17, family: 'body', weight: 800 });
    g.fillStyle = 'rgba(27,33,64,0.35)';
    for (let i = 0; i < 4; i++) g.fillRect(-44, 2 + i * 7, 88 - (i % 2) * 20, 2.5);
    g.restore();
    if (!rm && p > 0.15 && p < 0.55) text(g, '(unread)', 760 + p * 640, 440 - p * 200, { size: 20, family: 'body', weight: 800, colour: C.navy, alpha: 0.7 * Math.sin(((p - 0.15) / 0.4) * Math.PI) });
  }

  private drawWalker(g: CanvasRenderingContext2D, w: Walker, lookAt: Pt): void {
    const t = this.app.time;
    const lift = Math.max(0, -w.hop.value);
    const moving = w.wait <= 0;
    const near = Math.hypot(this.pointer.x - w.x, this.pointer.y - (w.y - 60)) < 130 && this.t - this.pointerSeen < 1;
    const opened = this.openT >= 0;
    const expr: TabExpression = !opened ? 'surprised' : lift > 4 ? 'cheer' : near ? 'happy' : this.openT < 3 ? 'laugh' : 'neutral';
    drawTab(g, {
      x: w.x, y: w.y, size: 78, colour: w.colour, accessory: w.accessory, expression: expr, t, seed: w.seed, lookAt: opened ? lookAt : { x: 640, y: 450 },
      lift, walk: moving && lift < 1 ? w.walk : undefined, tilt: moving ? Math.sin(w.walk) * 0.04 : 0,
      arms: lift > 4 || (opened && this.openT < 2) ? 'up' : near ? 'wave' : w.accessory === 'clipboard' ? 'hold' : 'down',
      sashText: w.name === 'Margo' ? 'MAYOR' : undefined,
    });
    if (w.say && w.sayT < 2.2) say(g, Math.max(150, Math.min(1130, w.x)), w.y - 150, w.say, { tail: { x: w.x, y: w.y - 90 }, scale: ease.backOut(Math.min(1, w.sayT * 5)) * (w.sayT > 1.9 ? (2.2 - w.sayT) / 0.3 : 1), size: 21, maxWidth: 260 });
  }

  private drawLogo(g: CanvasRenderingContext2D, t: number): void {
    const opened = this.openT >= 0;
    const rm = this.app.reducedMotion;
    // before the unboxing the logo waits off-screen; it lands letter by letter after the pop
    const lines: [string, number, number, string, number][] = [['TOTALLY UNDER', 82, 80, C.navy, 0.55], ['CONTROL', 168, 104, C.red, 0.95]];
    for (const [str, y, size, colour, start] of lines) {
      g.save();
      g.font = font(size, 800);
      const chars = [...str];
      const widths = chars.map((ch) => g.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0) + (str.length - 1) * 4;
      let x = 640 - total / 2;
      chars.forEach((ch, i) => {
        const w = widths[i];
        let drop = 0, alpha = 1, sq = 1;
        if (opened) {
          // the pop knocks every letter into the air; they land with a bounce, left to right
          const p = phase(this.openT, start - 0.3 + i * 0.035, 0.85);
          if (rm) alpha = 0.4 + 0.6 * Math.max(p, 0.001) ** 0.3;
          else if (p > 0 && p < 1) {
            if (p < 0.3) drop = -ease.quadOut(p / 0.3) * (80 + (i % 3) * 26);
            else drop = -(1 - ease.bounceOut((p - 0.3) / 0.7)) * (80 + (i % 3) * 26);
            const land = (p - 0.3) / 0.7;
            sq = land > 0.32 && land < 0.55 ? 1 - Math.sin(((land - 0.32) / 0.23) * Math.PI) * 0.2 : 1;
          }
        }
        if (ch !== ' ' && alpha > 0) {
          const wob = rm ? 0 : Math.sin(t * 2 + i * 0.9) * 0.03;
          const rot = (((i * 7919) % 11) / 11 - 0.5) * 0.12 + wob;
          const bob = rm ? 0 : Math.sin(t * 2.4 + i * 0.7) * 3;
          g.save();
          g.globalAlpha *= alpha;
          g.translate(x + w / 2, y + bob + drop + size * 0.4);
          g.scale(2 - sq, sq);
          g.translate(0, -size * 0.4);
          g.rotate(rot);
          text(g, ch, 4, 8, { size, colour: 'rgba(27,33,64,0.22)' });
          text(g, ch, 0, 0, { size, colour: C.navy, outline: C.navy, outlineWidth: size * 0.3 });
          text(g, ch, 0, 0, { size, colour, outline: C.white, outlineWidth: size * 0.16 });
          g.restore();
        }
        x += w + 4;
      });
      g.restore();
    }
  }
}
