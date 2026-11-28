/** Run results: the gentle "Tabletop needs a tidy-up" story result, and Overtime's score card. */
import type { InputEvent, KeyName } from '../engine/input';
import type { Scene } from '../engine/scene';
import { logEntry } from '../content/log';
import { ButtonGroup, C, THEMES, drawBackdrop, drawOtto, drawTab, noteCard, phase, stamp, text } from '../kit';
import type { App } from './app';
import type { RunMode } from './modes';

export class ResultsScene implements Scene {
  readonly name: string;
  readonly bar = THEMES.mint.bar;
  private buttons: ButtonGroup;
  private t = 0;
  private newBest = false;
  private unlockedBefore: Set<string>;

  constructor(private app: App, private mode: RunMode, private reason: 'tidy-up' | 'overtime') {
    this.name = `results-${reason}`;
    this.unlockedBefore = new Set(app.progress.residents().filter((r) => r.unlocked).map((r) => r.r.id));
    if (reason === 'overtime') this.newBest = app.progress.recordOvertime(mode.score);
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.add({ x: 520, y: 640, w: 260, h: 72, label: 'Retry', fill: C.yellow, onPress: () => (reason === 'overtime' ? app.startOvertime() : app.startStory(1)), id: 'retry' });
    this.buttons.add({ x: 780, y: 640, w: 220, h: 72, label: 'Title', onPress: () => app.toTitle(), id: 'title' });
  }

  enter(): void {
    this.app.audio.setMusicLevel(0.5);
    this.app.audio.setTempo(0.9);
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

  debug() {
    return { score: this.mode.score, newBest: this.newBest };
  }

  draw(g: CanvasRenderingContext2D): void {
    const at = this.app.time;
    drawBackdrop(g, 'mint', { t: at, dim: 0.3 });
    noteCard(g, 640, 330, 820, 440, { rotate: -0.01 });
    const title = this.reason === 'overtime' ? 'OVERTIME IS OVER' : 'TABLETOP NEEDS A TIDY-UP';
    text(g, title, 640, 158, { size: 48, colour: C.navy, maxWidth: 760 });
    text(g, `Cleared: ${this.mode.score}`, 640, 228, { size: 40, colour: C.greenDeep });
    if (this.reason === 'overtime') text(g, `Best: ${this.app.progress.data.bestOvertime}`, 640, 276, { size: 28, family: 'body', weight: 800, colour: C.grey });
    else text(g, 'The do-overs ran out. Nothing that a broom and a rethink can’t fix.', 640, 276, { size: 24, family: 'body', weight: 700, colour: C.navy, maxWidth: 740 });
    const entries = this.mode.played.map((id) => logEntry(id)?.title).filter(Boolean) as string[];
    text(g, 'Incident Log entries from this run', 640, 336, { size: 24, family: 'body', weight: 800, colour: C.red });
    entries.slice(0, 6).forEach((e, i) => text(g, '• ' + e, 640, 374 + i * 32, { size: 24, family: 'body', weight: 700 }));
    const fresh = this.app.progress.residents().filter((r) => r.unlocked && !this.unlockedBefore.has(r.r.id));
    if (fresh.length) text(g, `New resident in Town: ${fresh.map((f) => f.r.name).join(', ')}`, 640, 520, { size: 24, family: 'body', weight: 800, colour: C.greenDeep });
    if (this.newBest) stamp(g, 980, 200, 'NEW BEST', { size: 44, slam: phase(this.t, 0.3, 0.18), rotate: 0.18 });
    drawOtto(g, { x: 1130, y: 500, radius: 56, eye: 'sad', t: at, lookAt: { x: 640, y: 330 } });
    drawTab(g, { x: 150, y: 650, size: 90, colour: 'mint', expression: 'determined', arms: 'hips', t: at, seed: 4 });
    this.buttons.draw(g, at);
  }
}
