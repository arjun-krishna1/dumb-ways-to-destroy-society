/** Title: Otto in a box, "Tap to unbox", then the main menu. */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { LOG } from '../content/log';
import { RESIDENTS } from '../content/residents';
import {
  ButtonGroup, C, Spring, THEMES, W, drawBackdrop, drawOtto, drawSprite, drawTab, ease, hasSprite, motionIcon, paperRect, phase,
  pulse, sign, speakerIcon, text, font,
} from '../kit';
import type { App } from './app';

const RIM = 535;

export class TitleScene implements Scene {
  readonly name = 'title';
  readonly bar = THEMES.mint.bar;
  private t = 0;
  private openT = -1;
  private ottoY = new Spring(575, 140, 11);
  private squash = new Spring(1, 300, 9);
  private fx = new Particles(new Rng(3));
  private buttons: ButtonGroup;

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    if (app.unboxed) {
      this.openT = 10;
      this.ottoY.snap(335);
      this.makeMenu();
    }
  }

  enter(): void {
    if (this.app.unboxed) {
      this.app.audio.startMusic(0.9);
      this.app.audio.setTempo(0.9);
      this.app.audio.setMusicLevel(0.7);
    }
  }

  private unbox(): void {
    if (this.openT >= 0) return;
    this.openT = 0;
    this.app.unboxed = true;
    this.app.audio.unlock();
    this.app.audio.sfx('whoosh');
    this.app.audio.sfx('spring');
    this.ottoY.target = 335;
    this.ottoY.kick(-200);
    this.squash.kick(6);
    this.fx.confetti(640, 470, { count: 50, power: 760 });
    this.app.audio.startMusic(0.9);
    this.app.audio.setTempo(0.9);
    this.app.audio.setMusicLevel(0.7);
    this.makeMenu();
  }

  private makeMenu(): void {
    const a = this.app, p = a.progress.data;
    const logCount = LOG.filter((e) => p.log.includes(e.id)).length;
    const res = a.progress.residents().filter((r) => r.unlocked).length;
    this.buttons.clear();
    this.buttons.add({ x: 215, y: 300, w: 330, h: 92, label: 'Play Story', fill: C.yellow, size: 42, onPress: () => a.startStory(1), id: 'story' });
    this.buttons.add({ x: 215, y: 412, w: 330, h: 84, label: 'Overtime', sub: p.bestOvertime ? `Best ${p.bestOvertime}` : 'Endless', fill: C.white, onPress: () => a.startOvertime(), id: 'overtime' });
    this.buttons.add({ x: 1065, y: 300, w: 330, h: 84, label: 'Incident Log', sub: `${logCount} / ${LOG.length}`, fill: C.white, onPress: () => a.route('#log'), id: 'log' });
    this.buttons.add({ x: 1065, y: 412, w: 330, h: 84, label: 'Town', sub: `${res} / ${RESIDENTS.length} residents`, fill: C.white, onPress: () => a.route('#town'), id: 'town' });
    const mute = this.buttons.add({ x: 1200, y: 655, w: 76, h: 64, label: '', icon: speakerIcon(a.audio.muted), onPress: () => { a.toggleMute(); mute.spec.icon = speakerIcon(a.audio.muted); }, id: 'mute' });
    const motionLabel = () => ({ auto: 'Motion: auto', reduced: 'Motion: less', full: 'Motion: full' })[a.progress.data.motion];
    const motion = this.buttons.add({ x: 1020, y: 655, w: 250, h: 64, label: motionLabel(), size: 24, icon: motionIcon(a.reducedMotion), onPress: () => { a.cycleMotion(); motion.spec.label = motionLabel(); motion.spec.icon = motionIcon(a.reducedMotion); }, id: 'motion' });
    this.buttons.buttons.forEach((b) => (b.appear = 0));
  }

  update(dt: number): void {
    this.t += dt;
    this.ottoY.update(dt);
    this.squash.update(dt);
    this.fx.update(dt);
    this.buttons.update(dt);
    if (this.openT >= 0) {
      this.openT += dt;
      this.buttons.buttons.forEach((b, i) => (b.appear = ease.backOut(phase(this.openT, 0.5 + i * 0.07, 0.3))));
    }
  }

  input(e: InputEvent): void {
    if (this.openT < 0) {
      if (e.type === 'tap' || e.type === 'up') this.unbox();
      return;
    }
    this.buttons.handle(e);
  }

  key(k: KeyName): void {
    if (this.openT < 0) {
      if (k === 'primary') this.unbox();
      return;
    }
    this.buttons.key(k);
  }

  debug() {
    return { unboxed: this.openT >= 0 };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    const spriteBg = hasSprite('bg-title');
    drawBackdrop(g, 'mint', { t, sprite: spriteBg ? 'bg-title' : undefined });
    if (!spriteBg) {
      paperRect(g, 470, 440, 340, 100, { fill: C.cardboardDeep, radius: 4 });
    }
    // Otto rises out of the box: clip him to above the box's front rim
    const opened = this.openT >= 0;
    const peek = opened ? 0 : Math.sin(t * 2.2) * 8;
    const oy = this.ottoY.value + peek;
    g.save();
    if (oy + 72 > RIM) {
      g.beginPath();
      g.rect(0, 0, W, RIM);
      g.clip();
    }
    drawOtto(g, {
      x: 640, y: oy, radius: 72, version: 1, eye: opened ? (this.openT < 1.2 ? 'happy' : 'dot') : 'dot', t, squash: this.squash.value,
      lookAt: opened ? this.app.scenes.current === this ? { x: 640 + Math.sin(t * 0.7) * 300, y: 420 } : null : { x: 640, y: 200 },
      ground: oy + 72 < RIM - 20 ? RIM - 10 : null, armL: opened && this.openT < 1.6 ? { to: { x: 540, y: oy - 80 + Math.sin(t * 12) * 10 } } : null,
    });
    g.restore();
    if (!spriteBg) {
      if (!drawSprite(g, 'ui-box-front', 640, 700, { w: 420, anchor: [0.5, 1] })) paperRect(g, 450, RIM, 380, 150, { fill: C.cardboard, radius: 6 });
    }

    // warranty card flutters away unread
    if (opened && this.openT < 2.5) {
      const p = phase(this.openT, 0.05, 1.8);
      g.save();
      g.translate(700 + p * 520, 470 - p * 420 + Math.sin(p * 12) * 20);
      g.rotate(p * 9);
      g.scale(1, Math.abs(Math.cos(p * 7)) * 0.8 + 0.2);
      paperRect(g, -50, -30, 100, 60, { fill: C.white, radius: 4, lineWidth: 3, lift: 3, seed: 2 });
      text(g, 'WARRANTY', 0, 2, { size: 15, family: 'body', weight: 800 });
      g.restore();
    }

    drawTab(g, { x: 345, y: 610, size: 92, colour: 'yellow', expression: opened ? 'cheer' : 'surprised', t, seed: 1, lookAt: { x: 640, y: oy }, arms: opened ? 'up' : 'none', lift: opened ? Math.max(0, Math.sin(t * 6)) * 18 : 0 });
    drawTab(g, { x: 930, y: 620, size: 84, colour: 'lilac', expression: opened ? 'happy' : 'neutral', accessory: 'clipboard', arms: 'hold', t, seed: 3, lookAt: { x: 640, y: oy } });

    this.drawTitle(g, t);
    if (!opened) {
      const s = 1 + pulse((t * 0.9) % 1) * 0.05;
      g.save();
      g.translate(640, 640);
      g.scale(s, s);
      sign(g, 0, 0, 'TAP TO UNBOX', { size: 38, fill: C.navy, colour: C.white });
      g.restore();
    }
    this.buttons.draw(g, t);
    this.fx.draw(g);
  }

  private drawTitle(g: CanvasRenderingContext2D, t: number): void {
    const lines: [string, number, number, string][] = [['TOTALLY UNDER', 88, 84, C.navy], ['CONTROL', 178, 108, C.red]];
    for (const [str, y, size, colour] of lines) {
      g.save();
      g.font = font(size, 800);
      const widths = [...str].map((ch) => g.measureText(ch).width);
      const total = widths.reduce((a, b) => a + b, 0) + (str.length - 1) * 4;
      let x = 640 - total / 2;
      [...str].forEach((ch, i) => {
        const w = widths[i];
        if (ch !== ' ') {
          const wob = Math.sin(t * 2 + i * 0.9) * 0.03;
          const rot = (((i * 7919) % 11) / 11 - 0.5) * 0.12 + wob;
          const bob = Math.sin(t * 2.4 + i * 0.7) * 3;
          g.save();
          g.translate(x + w / 2, y + bob);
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
