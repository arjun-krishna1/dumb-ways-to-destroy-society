/** Town: every resident unlocked so far, standing in Tabletop. Tap one to hear from them. */
import type { InputEvent, KeyName } from '../engine/input';
import type { Scene } from '../engine/scene';
import { RESIDENTS, unlockLabel, type Resident } from '../content/residents';
import { ButtonGroup, C, Spring, THEMES, drawBackdrop, drawOtto, drawTab, say, text } from '../kit';
import type { App } from './app';

interface Spot { r: Resident; x: number; y: number; size: number; unlocked: boolean; hop: Spring }

export class TownScene implements Scene {
  readonly name = 'town';
  readonly bar = THEMES.mint.bar;
  private spots: Spot[];
  private buttons: ButtonGroup;
  private selected: Spot | null = null;
  private say = 0;
  private focus = -1;

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.add({ x: 110, y: 58, w: 160, h: 60, label: '‹ Back', size: 28, onPress: () => app.toTitle(), id: 'back' });
    const back = RESIDENTS.slice(0, 8), front = RESIDENTS.slice(8);
    const status = new Map(app.progress.residents().map((x) => [x.r.id, x.unlocked]));
    this.spots = [
      ...back.map((r, i) => ({ r, x: 110 + i * 151, y: 505, size: 70, unlocked: !!status.get(r.id), hop: new Spring(0, 260, 12) })),
      ...front.map((r, i) => ({ r, x: 150 + i * 163, y: 650, size: 86, unlocked: !!status.get(r.id), hop: new Spring(0, 260, 12) })),
    ];
  }

  private pick(s: Spot): void {
    this.selected = s;
    this.say = 0;
    if (s.unlocked) {
      s.hop.kick(-260);
      this.app.audio.sfx('boing', { pitch: 1.2 + (s.size % 7) * 0.03, volume: 0.7 });
    } else this.app.audio.sfx('wrong', { volume: 0.5 });
  }

  update(dt: number): void {
    this.buttons.update(dt);
    this.say = Math.min(1, this.say + dt * 5);
    for (const s of this.spots) s.hop.update(dt);
  }

  input(e: InputEvent): void {
    if (this.buttons.handle(e) || e.type !== 'tap') return;
    const hit = this.spots.find((s) => Math.abs(e.x - s.x) < s.size * 0.6 && e.y < s.y + 20 && e.y > s.y - s.size * 1.45);
    if (hit) this.pick(hit);
    else this.selected = null;
  }

  key(k: KeyName): void {
    if (k === 'back') return this.app.toTitle();
    const n = this.spots.length;
    if (k === 'right' || k === 'next' || k === 'down') this.focus = (this.focus + 1) % n;
    else if (k === 'left' || k === 'prev' || k === 'up') this.focus = (this.focus - 1 + n) % n;
    else return;
    this.pick(this.spots[this.focus]);
  }

  debug() {
    return { unlocked: this.spots.filter((s) => s.unlocked).length };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    drawBackdrop(g, 'mint', { t });
    const n = this.spots.filter((s) => s.unlocked).length;
    text(g, 'TABLETOP', 640, 62, { size: 56, colour: C.navy, outline: C.white, outlineWidth: 10 });
    text(g, `${n} / ${this.spots.length} residents`, 1130, 62, { size: 30, colour: C.navy, outline: C.white, outlineWidth: 8 });
    drawOtto(g, { x: 1180, y: 190, radius: 40, t, eye: 'happy', ground: null, lookAt: this.selected ?? null });
    for (const s of this.spots) {
      const lift = -Math.min(0, s.hop.value);
      drawTab(g, {
        x: s.x, y: s.y, size: s.size, colour: s.r.colour, accessory: s.unlocked ? s.r.accessory : undefined, silhouette: !s.unlocked,
        expression: this.selected === s ? 'happy' : 'neutral', t, seed: s.x, lift, sashText: s.r.id === 'margo' ? 'MAYOR' : undefined,
        arms: this.selected === s && s.unlocked ? 'wave' : s.r.accessory === 'clipboard' ? 'hold' : 'none',
      });
      text(g, s.unlocked ? s.r.name : unlockLabel(s.r.unlock), s.x, s.y + 22, {
        size: s.unlocked ? 20 : 15, family: 'body', weight: 800, colour: s.unlocked ? C.navy : 'rgba(27,33,64,0.6)', outline: 'rgba(255,255,255,0.7)', outlineWidth: 5,
      });
    }
    if (this.selected) {
      const s = this.selected;
      const msg = s.unlocked ? `${s.r.name}: ${s.r.blurb}` : `Unlock: ${unlockLabel(s.r.unlock)}`;
      const bx = Math.max(250, Math.min(1030, s.x));
      say(g, bx, s.y - s.size * 1.35 - 90, msg, { tail: { x: s.x, y: s.y - s.size * 1.3 }, scale: this.say, size: 24, maxWidth: 420 });
    }
    this.buttons.draw(g, t);
  }
}
