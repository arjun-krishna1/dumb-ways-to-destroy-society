/** Incident Log: locked silhouettes, a completion count, and a detail card per entry. */
import type { InputEvent, KeyName } from '../engine/input';
import type { Scene } from '../engine/scene';
import { sortedLog, type LogEntry } from '../content/log';
import { source } from '../content/sources';
import { getGame } from '../microgames/registry';
import {
  ButtonGroup, C, H, THEMES, W, drawBackdrop, drawOtto, drawTab, drawTokens, noteCard, paperRect, paragraph, stamp, text,
} from '../kit';
import type { App } from './app';

const COLS = 6;
const CW = 178, CH = 124, GX = 22, GY = 20;

export class LogScene implements Scene {
  readonly name = 'log';
  readonly bar = THEMES.paper.bar;
  private entries: LogEntry[] = sortedLog();
  private open: LogEntry | null = null;
  private buttons: ButtonGroup;
  private detailButtons: ButtonGroup;
  private focus = -1;

  constructor(private app: App) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.add({ x: 110, y: 58, w: 160, h: 60, label: '‹ Back', size: 28, onPress: () => app.toTitle(), id: 'back' });
    this.detailButtons = new ButtonGroup(() => app.audio.click());
  }

  private unlocked(e: LogEntry): boolean {
    return this.app.progress.data.log.includes(e.id);
  }

  private cell(i: number) {
    const total = COLS * CW + (COLS - 1) * GX;
    const x0 = (W - total) / 2;
    const c = i % COLS, r = Math.floor(i / COLS);
    return { x: x0 + c * (CW + GX), y: 146 + r * (CH + GY), w: CW, h: CH };
  }

  private openEntry(e: LogEntry): void {
    this.open = e;
    this.app.audio.sfx('paper');
    this.detailButtons.clear();
    this.detailButtons.add({ x: 1040, y: 628, w: 210, h: 60, label: 'Close', size: 28, onPress: () => (this.open = null), id: 'close' });
    const src = source(e.sources[0]);
    this.detailButtons.add({ x: 790, y: 628, w: 250, h: 60, label: 'Read source ›', size: 26, fill: C.yellow, onPress: () => {
      try {
        window.open(src.url, '_blank', 'noopener');
      } catch {
        /* blocked: the URL is printed on the card */
      }
    }, id: 'source' });
  }

  update(dt: number): void {
    this.buttons.update(dt);
    this.detailButtons.update(dt);
  }

  input(e: InputEvent): void {
    if (this.open) {
      if (!this.detailButtons.handle(e) && e.type === 'tap' && (e.y < 90 || e.y > 690)) this.open = null;
      return;
    }
    if (this.buttons.handle(e)) return;
    if (e.type !== 'tap') return;
    this.entries.forEach((en, i) => {
      const c = this.cell(i);
      if (e.x >= c.x && e.x <= c.x + c.w && e.y >= c.y && e.y <= c.y + c.h) {
        if (this.unlocked(en)) this.openEntry(en);
        else this.app.audio.sfx('wrong', { volume: 0.5 });
      }
    });
  }

  key(k: KeyName): void {
    if (this.open) {
      if (k === 'back') this.open = null;
      else this.detailButtons.key(k);
      return;
    }
    if (k === 'back') return this.app.toTitle();
    const n = this.entries.length;
    if (k === 'right' || k === 'next') this.focus = (this.focus + 1) % n;
    else if (k === 'left' || k === 'prev') this.focus = (this.focus - 1 + n) % n;
    else if (k === 'down') this.focus = Math.min(n - 1, this.focus + COLS);
    else if (k === 'up') this.focus = Math.max(0, this.focus - COLS);
    else if (k === 'primary' && this.focus >= 0 && this.unlocked(this.entries[this.focus])) this.openEntry(this.entries[this.focus]);
  }

  debug() {
    return { unlocked: this.app.progress.data.log.length, open: this.open?.id ?? '-' };
  }

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    drawBackdrop(g, 'paper', { t, plain: true });
    const n = this.entries.filter((e) => this.unlocked(e)).length;
    text(g, 'INCIDENT LOG', 640, 62, { size: 56, shadow: 4 });
    text(g, `${n} / ${this.entries.length} entries`, 640, 108, { size: 24, family: 'body', weight: 800, colour: C.red });
    this.entries.forEach((e, i) => {
      const c = this.cell(i);
      const un = this.unlocked(e);
      if (i === this.focus) {
        g.strokeStyle = C.cyan;
        g.lineWidth = 6;
        g.beginPath();
        g.roundRect(c.x - 7, c.y - 7, c.w + 14, c.h + 14, 16);
        g.stroke();
      }
      if (un) {
        paperRect(g, c.x, c.y, c.w, c.h, { fill: C.white, radius: 10, lineWidth: 3.5, lift: 6, seed: i + 3 });
        g.save();
        g.beginPath();
        g.rect(c.x + 6, c.y + 6, c.w - 12, c.h - 40);
        g.clip();
        drawEntryArt(g, e, { x: c.x + 6, y: c.y + 6, w: c.w - 12, h: c.h - 40 }, t);
        g.restore();
        text(g, e.title, c.x + c.w / 2, c.y + c.h - 18, { size: 17, family: 'body', weight: 800, maxWidth: c.w - 14 });
      } else {
        g.save();
        g.setLineDash([8, 7]);
        g.strokeStyle = 'rgba(27,33,64,0.4)';
        g.lineWidth = 3;
        g.beginPath();
        g.roundRect(c.x, c.y, c.w, c.h, 10);
        g.stroke();
        g.restore();
        text(g, '?', c.x + c.w / 2, c.y + c.h / 2 - 8, { size: 48, colour: 'rgba(27,33,64,0.3)' });
        text(g, e.order, c.x + c.w / 2, c.y + c.h - 18, { size: 16, family: 'body', weight: 800, colour: 'rgba(27,33,64,0.4)' });
      }
    });
    this.buttons.draw(g, t);
    if (this.open) this.drawDetail(g, this.open, t);
  }

  private drawDetail(g: CanvasRenderingContext2D, e: LogEntry, t: number): void {
    g.fillStyle = 'rgba(27,33,64,0.45)';
    g.fillRect(0, 0, W, H);
    noteCard(g, 640, 375, 1160, 600, { lines: false });
    const box = { x: 90, y: 110, w: 360, h: 300 };
    paperRect(g, box.x, box.y, box.w, box.h, { fill: C.white, radius: 10, lineWidth: 3.5, seed: 9 });
    g.save();
    g.beginPath();
    g.rect(box.x + 4, box.y + 4, box.w - 8, box.h - 8);
    g.clip();
    drawEntryArt(g, e, box, t);
    g.restore();
    let y = 118;
    const x = 490, w = 640;
    text(g, e.title, x, y + 16, { size: 40, align: 'left', maxWidth: w });
    y += 62;
    text(g, 'WHAT HAPPENED', x, y, { size: 22, align: 'left', colour: C.red });
    y += 20;
    y += paragraph(g, e.whatHappened, x, y, w, { size: 22, align: 'left', lineHeight: 29 }) + 12;
    text(g, 'THE REAL IDEA', x, y, { size: 22, align: 'left', colour: C.greenDeep });
    y += 20;
    y += paragraph(g, e.realIdea, x, y, w, { size: 22, align: 'left', lineHeight: 29 }) + 12;
    if (e.contested) {
      text(g, 'NOT EVERYONE AGREES', x, y, { size: 22, align: 'left', colour: C.red });
      y += 20;
      y += paragraph(g, e.contested, x, y, w, { size: 20, align: 'left', lineHeight: 26 }) + 12;
    }
    const srcs = [...new Set(e.sources.map((k) => source(k)))];
    text(g, 'WHERE THIS COMES FROM', 90, 450, { size: 20, align: 'left', colour: C.navy });
    srcs.forEach((s, i) => {
      paragraph(g, `${s.title} — ${s.author}${s.date ? ', ' + s.date : ''}`, 90, 470 + i * 64, 360, { size: 17, align: 'left', lineHeight: 21 });
      text(g, s.url.replace('https://', ''), 90, 470 + i * 64 + 48, { size: 12, family: 'body', weight: 600, align: 'left', colour: C.grey, maxWidth: 380 });
    });
    if (e.contested) stamp(g, 1010, 130, 'EXPERTS DISAGREE', { size: 26, rotate: 0.12 });
    this.detailButtons.draw(g, t);
  }
}

/** The small picture for an entry: the game's own illustration, or a stock scene for acts/endings. */
export function drawEntryArt(g: CanvasRenderingContext2D, e: LogEntry, box: { x: number; y: number; w: number; h: number }, t: number): void {
  const game = e.kind === 'game' ? getGame(e.id) : undefined;
  if (game?.illustration) {
    game.illustration(g, box, t);
    return;
  }
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const s = box.h / 100;
  if (e.id.startsWith('act')) {
    const v = Number(e.id.slice(3)) as 1 | 2 | 3;
    drawOtto(g, { x: cx + 10 * s, y: cy + (v === 3 ? 30 : 6) * s, radius: [18, 28, 50][v - 1] * s, version: v, t, ground: null, eye: 'happy' });
    drawTab(g, { x: cx - 34 * s, y: box.y + box.h - 6 * s, size: 26 * s, colour: 'white', expression: 'worried', t, seed: 3 });
  } else if (e.id === 'ending-good') {
    g.fillStyle = C.sky;
    g.fillRect(box.x, box.y, box.w, box.h);
    drawOtto(g, { x: cx, y: cy, radius: 30 * s, version: 3, eye: 'happy', t, ground: null });
  } else if (e.id === 'ending-bad') {
    g.fillStyle = C.night;
    g.fillRect(box.x, box.y, box.w, box.h);
    g.save();
    g.translate(cx, cy);
    g.scale(s * 0.9, s * 0.9);
    drawTokens(g, ['removed', 'removed', 'removed'], { right: 80, y: 0 });
    g.restore();
  }
}
