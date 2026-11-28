/**
 * Town: a living Tabletop. Unlocked residents wander the desk, blink and look about; tap one
 * for their name, personality and a line. Locked residents stand on the ruler road as dashed
 * outlines with their unlock condition. Newly unlocked residents get a welcome on arrival.
 */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { RESIDENTS, unlockLabel, type Resident } from '../content/residents';
import { townLine } from '../content/townlines';
import { ButtonGroup, C, Spring, THEMES, W, clamp, drawBackdrop, drawOtto, drawTab, ease, paperRect, phase, say, sign, text, type Pt } from '../kit';
import type { App } from './app';

interface Walker {
  r: Resident;
  unlocked: boolean;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  wait: number;
  walk: number;
  hop: Spring;
  seed: number;
  talks: number;
  /** Drop-in welcome (0 = not arriving). */
  arriveAt: number;
}

const FLOOR = { x0: 70, x1: 1210, y0: 606, y1: 686 };
const ROAD_Y = 492;

export class TownScene implements Scene {
  readonly name = 'town';
  readonly bar = THEMES.mint.bar;
  private walkers: Walker[] = [];
  private locked: Walker[] = [];
  private buttons: ButtonGroup;
  private selected: Walker | null = null;
  private sayT = 0;
  private sayText = '';
  private focus = -1;
  private rng = new Rng(4242);
  private t = 0;
  private fx = new Particles(new Rng(43));
  private welcomes: Walker[] = [];
  private welcomeT = 0;
  private chatter = 4;
  private otto = { x: 1100, y: 200 };

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.add({ x: 104, y: 56, w: 160, h: 60, label: '‹ Back', size: 28, onPress: () => app.toTitle(), id: 'back' });
    const status = new Map(app.progress.residents().map((x) => [x.r.id, x.unlocked]));
    const fresh = new Set(app.progress.newResidents().map((r) => r.id));
    let li = 0, ui = 0;
    const lockedList = RESIDENTS.filter((r) => !status.get(r.id));
    RESIDENTS.forEach((r, i) => {
      const unlocked = !!status.get(r.id);
      const w: Walker = {
        r, unlocked, x: 0, y: 0, tx: 0, ty: 0, speed: 50 + ((i * 37) % 40), wait: 0.3 + ((i * 0.7) % 2.5), walk: 0, hop: new Spring(0, 240, 11), seed: i * 7 + 3, talks: i, arriveAt: 0,
      };
      if (unlocked) {
        w.x = FLOOR.x0 + 40 + ((ui * 263) % (FLOOR.x1 - FLOOR.x0 - 80));
        w.y = FLOOR.y0 + ((ui * 47) % (FLOOR.y1 - FLOOR.y0));
        w.tx = w.x;
        w.ty = w.y;
        ui++;
        if (fresh.has(r.id)) {
          w.arriveAt = 0.6 + this.welcomes.length * 2.1;
          this.welcomes.push(w);
        }
        this.walkers.push(w);
      } else {
        const gap = Math.min(150, (W - 140) / Math.max(1, lockedList.length - 1));
        w.x = 640 - ((lockedList.length - 1) * gap) / 2 + li * gap;
        w.y = ROAD_Y;
        li++;
        this.locked.push(w);
      }
    });
  }

  enter(): void {
    this.app.audio.startMusic(0.9, 0);
    this.app.audio.setAct(0);
    this.app.audio.setTempo(0.9);
    this.app.audio.setMusicLevel(0.6);
  }

  private all(): Walker[] {
    return [...this.walkers, ...this.locked];
  }

  private pick(w: Walker): void {
    this.selected = w;
    this.sayT = 0;
    if (w.unlocked) {
      w.hop.kick(-300);
      w.wait = 2.6;
      w.tx = w.x;
      w.ty = w.y;
      this.sayText = `${w.r.name}: ${w.r.blurb}`;
      if (w.talks++ % 2 === 1) this.sayText = `${w.r.name}: “${townLine(w.r.id, Math.floor(w.talks / 2))}”`;
      this.app.audio.sfx('boing', { pitch: 1.1 + (w.seed % 7) * 0.04, volume: 0.6 });
    } else {
      this.sayText = `Locked. Unlock: ${unlockLabel(w.r.unlock)}`;
      this.app.audio.sfx('wrong', { volume: 0.4 });
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.buttons.update(dt);
    this.fx.update(dt);
    this.sayT += dt;
    // welcomes
    if (this.welcomes.length) {
      this.welcomeT += dt;
      for (const w of this.welcomes) {
        if (this.welcomeT >= w.arriveAt + 0.55 && this.welcomeT - dt < w.arriveAt + 0.55) {
          this.app.audio.sfx('unlock');
          this.app.audio.sfx('cheer', { volume: 0.7 });
          w.hop.kick(-200);
          if (!this.app.reducedMotion) this.fx.confetti(w.x, w.y - 60, { count: 40, power: 620 });
          this.app.progress.mark('residentsMet', w.r.id);
          for (const o of this.walkers) if (o !== w && !this.arriving(o)) o.hop.kick(-200 - (o.seed % 5) * 30);
        }
      }
      const last = this.welcomes[this.welcomes.length - 1];
      if (this.welcomeT > last.arriveAt + 2.1) this.welcomes = [];
    }
    for (const w of this.walkers) {
      w.hop.update(dt);
      if (this.arriving(w)) continue;
      if (w.wait > 0) {
        w.wait -= dt;
        if (w.wait <= 0) {
          w.tx = clamp(w.x + this.rng.range(-320, 320), FLOOR.x0, FLOOR.x1);
          w.ty = this.rng.range(FLOOR.y0, FLOOR.y1);
        }
        continue;
      }
      const dx = w.tx - w.x, dy = w.ty - w.y;
      const d = Math.hypot(dx, dy);
      if (d < 3) {
        w.wait = this.rng.range(1.2, 4);
        continue;
      }
      const step = Math.min(d, w.speed * dt);
      w.x += (dx / d) * step;
      w.y += (dy / d) * step;
      w.walk += dt * 9;
    }
    // keep residents from standing inside each other
    for (let i = 0; i < this.walkers.length; i++) {
      for (let j = i + 1; j < this.walkers.length; j++) {
        const a = this.walkers[i], b = this.walkers[j];
        const dx = b.x - a.x, dy = (b.y - a.y) * 2.2;
        const d = Math.hypot(dx, dy);
        if (d < 84 && d > 0.01) {
          const push = ((84 - d) / d) * 0.5 * Math.min(1, dt * 14);
          a.x -= dx * push;
          b.x += dx * push;
          a.y = clamp(a.y - (dy / 2.2) * push, FLOOR.y0, FLOOR.y1);
          b.y = clamp(b.y + (dy / 2.2) * push, FLOOR.y0, FLOOR.y1);
        } else if (d <= 0.01) b.x += 1;
      }
    }
    for (const w of this.walkers) w.x = clamp(w.x, FLOOR.x0, FLOOR.x1);
    // somebody says something now and then
    this.chatter -= dt;
    if (this.chatter <= 0 && this.walkers.length && !this.welcomes.length) {
      this.chatter = this.rng.range(5, 9);
      if (!this.selected || this.sayT > 3) {
        const w = this.rng.pick(this.walkers);
        this.selected = w;
        this.sayT = 0;
        this.sayText = townLine(w.r.id, w.talks++);
      }
    }
    // Otto drifts over whoever is talking
    const target = this.selected?.unlocked ? { x: clamp(this.selected.x + 120, 200, 1180), y: 250 } : { x: 1100 + Math.sin(this.t * 0.4) * 60, y: 200 };
    this.otto.x += (target.x - this.otto.x) * Math.min(1, dt * 1.5);
    this.otto.y += (target.y - this.otto.y) * Math.min(1, dt * 1.5);
  }

  private arriving(w: Walker): boolean {
    return w.arriveAt > 0 && this.welcomes.includes(w) && this.welcomeT < w.arriveAt + 0.55;
  }

  input(e: InputEvent): void {
    if (this.buttons.handle(e) || e.type !== 'tap') return;
    if (this.welcomes.length) {
      // tap skips the welcome ceremony
      for (const w of this.welcomes) this.app.progress.mark('residentsMet', w.r.id);
      this.welcomes = [];
      return;
    }
    const hit = this.hit(e.x, e.y);
    if (hit) {
      this.focus = this.all().indexOf(hit);
      this.pick(hit);
    } else this.selected = null;
  }

  private hit(x: number, y: number): Walker | null {
    const list = this.all().slice().sort((a, b) => b.y - a.y);
    for (const w of list) {
      const s = this.size(w);
      const lift = Math.max(0, -w.hop.value);
      if (Math.abs(x - w.x) < s * 0.62 && y < w.y + 24 - lift && y > w.y - s * 1.45 - lift) return w;
    }
    return null;
  }

  private size(w: Walker): number {
    if (!w.unlocked) return 50;
    return 64 + ((w.y - FLOOR.y0) / (FLOOR.y1 - FLOOR.y0)) * 26;
  }

  key(k: KeyName): void {
    if (k === 'back') return this.app.toTitle();
    const list = this.all();
    const n = list.length;
    if (k === 'right' || k === 'next' || k === 'down') this.focus = (this.focus + 1) % n;
    else if (k === 'left' || k === 'prev' || k === 'up') this.focus = (this.focus - 1 + n) % n;
    else if (k === 'primary') {
      if (this.focus < 0) this.focus = 0;
    } else return;
    this.buttons.blur();
    this.pick(list[this.focus]);
  }

  debug() {
    return { unlocked: this.walkers.length, locked: this.locked.length, welcomes: this.welcomes.length, selected: this.selected?.r.id ?? '-' };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    drawBackdrop(g, 'mint', { t });
    // locked residents: outlines on the ruler road with their unlock condition
    for (const w of this.locked) {
      const focused = this.focus >= 0 && this.all()[this.focus] === w;
      if (focused) this.focusRing(g, w.x, w.y, 56);
      drawLockedTab(g, w.x, w.y, 50, this.selected === w ? Math.sin(this.sayT * 30) * 0.06 * Math.max(0, 1 - this.sayT * 2) : 0);
      const label = unlockLabel(w.r.unlock);
      sign(g, w.x, w.y + 22, label, { size: 14, family: 'body', fill: C.paper, lift: 2, w: Math.max(80, label.length * 7.6 + 18), h: 24 });
    }
    // residents, back to front
    const order = this.walkers.slice().sort((a, b) => a.y - b.y);
    for (const w of order) this.drawWalker(g, w, t);
    drawOtto(g, { x: this.otto.x, y: this.otto.y, radius: 40, version: this.app.progress.data.storyFinished ? 3 : 1, eye: 'happy', t, ground: null, lookAt: this.selected ? { x: this.selected.x, y: this.selected.y - 60 } : null });
    // header
    text(g, 'TABLETOP', 640, 56, { size: 58, colour: C.navy, outline: C.white, outlineWidth: 10 });
    const n = this.walkers.length;
    sign(g, 1110, 56, `${n} / ${RESIDENTS.length} residents`, { size: 26, rotate: 0.02 });
    text(g, this.walkers.length < RESIDENTS.length ? 'Tap a resident to say hello. Overtime scores, the story and the log bring new ones.' : 'Everyone’s here. Tap a resident to say hello.', 640, 104, { size: 19, family: 'body', weight: 800, colour: C.navy, outline: 'rgba(255,255,255,0.8)', outlineWidth: 5 });
    if (this.selected && this.sayText && this.sayT < 5) {
      const s = this.selected;
      const top = s.y - this.size(s) * 1.35 - Math.max(0, -s.hop.value);
      const bx = Math.max(240, Math.min(1040, s.x));
      const fade = this.sayT > 4.6 ? (5 - this.sayT) / 0.4 : 1;
      say(g, bx, Math.max(170, top - 80), this.sayText, { tail: { x: s.x, y: top + 6 }, scale: ease.backOut(Math.min(1, this.sayT * 5)) * fade, size: 22, maxWidth: 440 });
    }
    this.drawWelcome(g);
    this.buttons.draw(g, t);
    this.fx.draw(g);
  }

  private focusRing(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
    g.save();
    g.strokeStyle = C.navy;
    g.lineWidth = 9;
    g.beginPath();
    g.ellipse(x, y + 2, s * 0.75, s * 0.22, 0, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = C.cyan;
    g.lineWidth = 5;
    g.stroke();
    g.restore();
  }

  private drawWalker(g: CanvasRenderingContext2D, w: Walker, t: number): void {
    const s = this.size(w);
    let lift = Math.max(0, -w.hop.value);
    let alpha = 1;
    if (this.welcomes.includes(w)) {
      // drops in from the sky on a paper parachute
      const p = phase(this.welcomeT, w.arriveAt, 0.55);
      if (p <= 0) return;
      lift += (1 - ease.quadOut(p)) * 520;
      if (p < 1) {
        const cy = w.y - s * 1.3 - lift - 70;
        g.save();
        g.strokeStyle = C.navy;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(w.x - 50, cy + 10);
        g.lineTo(w.x - 20, w.y - s - lift);
        g.moveTo(w.x + 50, cy + 10);
        g.lineTo(w.x + 20, w.y - s - lift);
        g.stroke();
        paperRect(g, w.x - 60, cy - 30, 120, 40, { fill: C.coral, radius: 20, lineWidth: 3, lift: 3, seed: 5 });
        g.restore();
      }
      alpha = Math.min(1, p * 4);
    }
    const focused = this.focus >= 0 && this.all()[this.focus] === w;
    if (focused) this.focusRing(g, w.x, w.y, s);
    const moving = w.wait <= 0 && lift < 1;
    const talking = this.selected === w && this.sayT < 3;
    const look: Pt | null = talking ? { x: 640, y: 380 } : this.selected ? { x: this.selected.x, y: this.selected.y - 60 } : null;
    drawTab(g, {
      x: w.x, y: w.y, size: s, colour: w.r.colour, accessory: w.r.accessory, t, seed: w.seed, lift, alpha,
      expression: lift > 6 ? 'cheer' : talking ? 'laugh' : 'happy', lookAt: look, walk: moving ? w.walk : undefined, tilt: moving ? Math.sin(w.walk) * 0.04 : 0,
      arms: lift > 6 ? 'up' : talking ? 'wave' : w.r.accessory === 'clipboard' ? 'hold' : 'none', sashText: w.r.id === 'margo' ? 'MAYOR' : undefined,
    });
    text(g, w.r.name, w.x, w.y + 20, { size: 18, family: 'body', weight: 800, colour: C.navy, outline: 'rgba(255,255,255,0.85)', outlineWidth: 5 });
  }

  private drawWelcome(g: CanvasRenderingContext2D): void {
    const cur = this.welcomes.find((w) => this.welcomeT >= w.arriveAt + 0.4 && this.welcomeT < w.arriveAt + 2.1);
    if (!cur) return;
    const p = phase(this.welcomeT, cur.arriveAt + 0.4, 0.3);
    const out = phase(this.welcomeT, cur.arriveAt + 1.85, 0.25);
    const k = (this.app.reducedMotion ? 1 : ease.backOut(p)) * (1 - out);
    if (k <= 0) return;
    g.save();
    g.translate(640, 220);
    g.scale(k, k);
    g.rotate(-0.02);
    paperRect(g, -340, -56, 680, 112, { fill: C.yellow, radius: 16, lineWidth: 5, lift: 10, seed: 9 });
    text(g, `WELCOME, ${cur.r.name.toUpperCase()}!`, 0, -18, { size: 40, colour: C.navy });
    text(g, cur.r.blurb, 0, 24, { size: 21, family: 'body', weight: 800, maxWidth: 620 });
    g.restore();
  }
}

/** A resident who hasn't arrived yet: a dashed paper outline with a little lock. */
function drawLockedTab(g: CanvasRenderingContext2D, x: number, y: number, s: number, wiggle: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(wiggle);
  const top = -s * 1.32, h = s;
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.strokeStyle = 'rgba(27,33,64,0.9)';
  g.lineWidth = 3;
  g.setLineDash([7, 5]);
  g.beginPath();
  g.moveTo(-s / 2, top);
  g.lineTo(s / 2 - s * 0.22, top);
  g.lineTo(s / 2, top + s * 0.22);
  g.lineTo(s / 2, top + h);
  g.lineTo(-s / 2, top + h);
  g.closePath();
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-s * 0.16, top + h);
  g.lineTo(-s * 0.16, 0);
  g.moveTo(s * 0.16, top + h);
  g.lineTo(s * 0.16, 0);
  g.stroke();
  g.setLineDash([]);
  const ly = top + h * 0.55;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, ly - 6, 7, Math.PI, 0);
  g.stroke();
  g.fillStyle = C.navy;
  g.beginPath();
  g.roundRect(-10, ly - 6, 20, 15, 3);
  g.fill();
  g.restore();
}
