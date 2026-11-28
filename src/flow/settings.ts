/** Settings panel (title screen): sound, reduced motion (auto / on / off), reset progress with an in-page confirm. */
import type { InputEvent, KeyName } from '../engine/input';
import { ButtonGroup, C, H, W, ease, noteCard, phase, speakerIcon, text, motionIcon } from '../kit';
import type { App } from './app';
import type { MotionSetting } from './save';

export class SettingsPanel {
  private buttons: ButtonGroup;
  private t = 0;
  private confirming = false;
  private note = '';
  private noteT = 0;
  closing = false;

  constructor(private app: App, private onClose: () => void, private onReset: () => void) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.build();
  }

  private build(): void {
    const a = this.app, b = this.buttons;
    const focus = b.focused?.spec.id;
    b.clear();
    if (this.confirming) {
      b.add({ x: 520, y: 470, w: 220, h: 70, label: 'Cancel', size: 30, onPress: () => this.setConfirm(false), id: 'cancel' });
      b.add({ x: 770, y: 470, w: 260, h: 70, label: 'Yes, reset', size: 30, fill: C.coral, onPress: () => this.doReset(), id: 'confirm-reset' });
      b.focusId('cancel');
      return;
    }
    const muted = a.audio.muted;
    b.add({ x: 752, y: 260, w: 150, h: 62, label: 'On', size: 28, selected: !muted, onPress: () => this.setMuted(false), id: 'sound-on' });
    b.add({ x: 914, y: 260, w: 150, h: 62, label: 'Off', size: 28, selected: muted, onPress: () => this.setMuted(true), id: 'sound-off' });
    const m = a.progress.data.motion;
    const opts: [MotionSetting, string][] = [['auto', 'Auto'], ['reduced', 'On'], ['full', 'Off']];
    opts.forEach(([v, label], i) => b.add({ x: 720 + i * 116, y: 352, w: 106, h: 62, label, size: 28, selected: m === v, onPress: () => this.setMotion(v), id: 'motion-' + v }));
    b.add({ x: 640, y: 466, w: 340, h: 66, label: 'Reset progress…', size: 28, onPress: () => this.setConfirm(true), id: 'reset' });
    b.add({ x: 640, y: 566, w: 240, h: 70, label: 'Done', size: 32, fill: C.yellow, onPress: () => this.close(), id: 'done' });
    if (focus) b.focusId(focus);
  }

  private setMuted(m: boolean): void {
    if (this.app.audio.muted !== m) this.app.toggleMute();
    this.build();
  }

  private setMotion(v: MotionSetting): void {
    this.app.progress.set('motion', v);
    this.build();
  }

  private setConfirm(c: boolean): void {
    this.confirming = c;
    this.build();
  }

  private doReset(): void {
    this.app.progress.reset();
    this.confirming = false;
    this.note = 'Progress reset. Tabletop is good as new.';
    this.noteT = 0;
    this.app.audio.sfx('paper');
    this.build();
    this.buttons.focusId('done');
    this.onReset();
  }

  close(): void {
    if (this.confirming) return this.setConfirm(false);
    this.closing = true;
    this.onClose();
  }

  update(dt: number): void {
    this.t += dt;
    this.noteT += dt;
    this.buttons.update(dt);
  }

  input(e: InputEvent): void {
    // the tap that opened the panel must not also close it
    if (this.t < 0.2) return;
    if (this.buttons.handle(e)) return;
    if (e.type === 'tap' && (e.x < 260 || e.x > 1020 || e.y < 110 || e.y > 640)) this.close();
  }

  key(k: KeyName): void {
    if (k === 'back') this.close();
    else this.buttons.key(k);
  }

  get state(): Record<string, unknown> {
    return { settings: this.confirming ? 'confirm' : 'open' };
  }

  draw(g: CanvasRenderingContext2D): void {
    const rm = this.app.reducedMotion;
    const k = rm ? phase(this.t, 0, 0.12) : ease.backOut(phase(this.t, 0, 0.3));
    g.fillStyle = `rgba(27,33,64,${0.5 * Math.min(1, this.t * 5)})`;
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(640, 375 + (rm ? 0 : (1 - k) * 300));
    if (rm) g.globalAlpha *= k;
    noteCard(g, 0, 0, 760, 520, { lines: false, rotate: -0.008 });
    g.restore();
    if (k < 0.85) return;
    text(g, 'SETTINGS', 640, 170, { size: 52, shadow: 4 });
    if (this.confirming) {
      text(g, 'Reset all progress?', 640, 290, { size: 40, colour: C.red });
      text(g, 'Your Incident Log, best Overtime score, story', 640, 346, { size: 22, family: 'body', weight: 700 });
      text(g, 'rank and Town residents will be cleared.', 640, 376, { size: 22, family: 'body', weight: 700 });
    } else {
      text(g, 'Sound', 330, 262, { size: 32, align: 'left' });
      text(g, 'Reduce motion', 330, 342, { size: 32, align: 'left' });
      const auto = this.app.progress.data.motion === 'auto';
      text(g, auto ? `Auto follows your device (now: ${this.app.reducedMotion ? 'on' : 'off'})` : this.app.reducedMotion ? 'Calmer: no shake, quick fades' : 'Full squash, stretch and confetti', 330, 384, { size: 17, family: 'body', weight: 700, colour: C.grey, align: 'left' });
      motionIcon(this.app.reducedMotion)(g, 302, 342, 30);
      speakerIcon(this.app.audio.muted)(g, 302, 262, 30);
      text(g, 'Keyboard: arrows/Tab to move, Space/Enter to press, Esc to go back, M to mute.', 640, 612, { size: 15, family: 'body', weight: 700, colour: C.grey, maxWidth: 700 });
    }
    this.buttons.draw(g, this.app.time);
    if (this.note && this.noteT < 3) text(g, this.note, 640, 515, { size: 20, family: 'body', weight: 800, colour: C.greenDeep, alpha: Math.min(1, (3 - this.noteT) * 2) });
  }
}
