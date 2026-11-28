/** Paper buttons with press squash, hover, keyboard focus and a click sound hook. */
import type { InputEvent, KeyName } from '../engine/input';
import { Spring } from '../engine/tween';
import { C } from './palette';
import { paperRect, type G } from './paper';
import { text } from './text';

export interface ButtonSpec {
  x: number; // centre
  y: number;
  w: number;
  h: number;
  label: string;
  sub?: string;
  fill?: string;
  colour?: string;
  size?: number;
  icon?: (g: G, x: number, y: number, size: number) => void;
  onPress: () => void;
  enabled?: boolean;
  rotate?: number;
  id?: string;
}

export class Button {
  spec: ButtonSpec;
  private squash = new Spring(1, 520, 18);
  pressed = false;
  focused = false;
  appear = 1;
  constructor(spec: ButtonSpec) {
    this.spec = spec;
  }
  get enabled(): boolean {
    return this.spec.enabled !== false;
  }
  hit(x: number, y: number): boolean {
    const s = this.spec;
    const pad = 10;
    return x >= s.x - s.w / 2 - pad && x <= s.x + s.w / 2 + pad && y >= s.y - s.h / 2 - pad && y <= s.y + s.h / 2 + pad;
  }
  bump(): void {
    this.squash.kick(-6);
  }
  update(dt: number): void {
    this.squash.target = this.pressed ? 0.9 : 1;
    this.squash.update(dt);
  }
  draw(g: G, t: number): void {
    const s = this.spec;
    if (this.appear <= 0.01) return;
    const k = this.squash.value * this.appear;
    g.save();
    g.translate(s.x, s.y);
    g.rotate((s.rotate ?? 0) + (this.focused ? Math.sin(t * 6) * 0.01 : 0));
    g.scale(k * (2 - this.squash.value), k);
    g.globalAlpha *= this.enabled ? 1 : 0.45;
    if (this.focused) {
      g.strokeStyle = C.cyan;
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(-s.w / 2 - 9, -s.h / 2 - 9, s.w + 18, s.h + 18, Math.min(s.h / 2 + 9, 30));
      g.stroke();
    }
    paperRect(g, -s.w / 2, -s.h / 2, s.w, s.h, {
      fill: s.fill ?? C.white, radius: Math.min(s.h / 2, 22), lineWidth: 4, lift: this.pressed ? 2 : 7, seed: s.label.length * 13 + s.w,
    });
    const size = s.size ?? Math.min(38, s.h * 0.44);
    const iconW = s.icon ? size * 1.1 : 0;
    if (s.icon) s.icon(g, s.label ? -s.w / 2 + s.h * 0.55 : 0, s.sub ? -size * 0.2 : 0, size);
    if (s.label) text(g, s.label, iconW / 2, s.sub ? -size * 0.22 : size * 0.06, { size, colour: s.colour ?? C.navy, maxWidth: s.w - 30 - iconW });
    if (s.sub) text(g, s.sub, iconW / 2, size * 0.62, { size: size * 0.5, family: 'body', weight: 700, colour: s.colour ?? C.navy, alpha: 0.75, maxWidth: s.w - 30 - iconW });
    g.restore();
  }
}

/** A set of buttons sharing pointer + keyboard handling. */
export class ButtonGroup {
  buttons: Button[] = [];
  private focus = -1;
  private armed: Button | null = null;
  constructor(private onClick?: () => void) {}

  add(spec: ButtonSpec): Button {
    const b = new Button(spec);
    this.buttons.push(b);
    return b;
  }

  clear(): void {
    this.buttons = [];
    this.focus = -1;
  }

  byId(id: string): Button | undefined {
    return this.buttons.find((b) => b.spec.id === id);
  }

  /** Returns true if the event was consumed. */
  handle(e: InputEvent): boolean {
    if (e.type === 'down') {
      const b = this.buttons.find((b) => b.enabled && b.appear > 0.5 && b.hit(e.x, e.y));
      if (b) {
        this.armed = b;
        b.pressed = true;
        return true;
      }
      return false;
    }
    if (e.type === 'up' || e.type === 'cancel') {
      const b = this.armed;
      this.armed = null;
      if (!b) return false;
      b.pressed = false;
      if (e.type === 'up' && b.hit(e.x, e.y)) this.fire(b);
      return true;
    }
    if (e.type === 'move' && this.armed) {
      this.armed.pressed = this.armed.hit(e.x, e.y);
      return true;
    }
    return false;
  }

  private fire(b: Button): void {
    this.onClick?.();
    b.bump();
    b.spec.onPress();
  }

  key(k: KeyName): boolean {
    const live = this.buttons.filter((b) => b.enabled && b.appear > 0.5);
    if (!live.length) return false;
    const cur = this.focus >= 0 ? this.buttons[this.focus] : null;
    if (k === 'primary') {
      if (cur && cur.enabled) {
        this.fire(cur);
        return true;
      }
      this.setFocus(this.buttons.indexOf(live[0]));
      return true;
    }
    const dir = k === 'next' || k === 'down' || k === 'right' ? 1 : k === 'prev' || k === 'up' || k === 'left' ? -1 : 0;
    if (!dir) return false;
    const idx = cur ? live.indexOf(cur) : -1;
    const nextIdx = idx < 0 ? 0 : (idx + dir + live.length) % live.length;
    this.setFocus(this.buttons.indexOf(live[nextIdx]));
    return true;
  }

  private setFocus(i: number): void {
    this.focus = i;
    this.buttons.forEach((b, j) => (b.focused = j === i));
  }

  update(dt: number): void {
    for (const b of this.buttons) b.update(dt);
  }

  draw(g: G, t: number): void {
    for (const b of this.buttons) b.draw(g, t);
  }
}

/** Speaker icon for the mute toggle. */
export function speakerIcon(muted: boolean) {
  return (g: G, x: number, y: number, s: number) => {
    g.save();
    g.translate(x, y);
    g.fillStyle = C.navy;
    g.strokeStyle = C.navy;
    g.lineWidth = s * 0.1;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-s * 0.42, -s * 0.16);
    g.lineTo(-s * 0.2, -s * 0.16);
    g.lineTo(s * 0.05, -s * 0.38);
    g.lineTo(s * 0.05, s * 0.38);
    g.lineTo(-s * 0.2, s * 0.16);
    g.lineTo(-s * 0.42, s * 0.16);
    g.closePath();
    g.fill();
    if (muted) {
      g.beginPath();
      g.moveTo(s * 0.18, -s * 0.16);
      g.lineTo(s * 0.46, s * 0.16);
      g.moveTo(s * 0.46, -s * 0.16);
      g.lineTo(s * 0.18, s * 0.16);
      g.stroke();
    } else {
      g.beginPath();
      g.arc(s * 0.08, 0, s * 0.22, -0.8, 0.8);
      g.stroke();
      g.beginPath();
      g.arc(s * 0.08, 0, s * 0.4, -0.8, 0.8);
      g.stroke();
    }
    g.restore();
  };
}

/** Motion icon: wavy lines (full) or a straight line (reduced). */
export function motionIcon(reduced: boolean) {
  return (g: G, x: number, y: number, s: number) => {
    g.save();
    g.translate(x, y);
    g.strokeStyle = C.navy;
    g.lineWidth = s * 0.1;
    g.lineCap = 'round';
    for (let i = -1; i <= 1; i++) {
      g.beginPath();
      for (let k = 0; k <= 8; k++) {
        const px = -s * 0.4 + (k / 8) * s * 0.8;
        const py = i * s * 0.24 + (reduced ? 0 : Math.sin(k * 1.3 + i) * s * 0.07);
        if (k === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
    }
    g.restore();
  };
}
