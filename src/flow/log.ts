/**
 * Incident Log: a collection screen. Sections per act, a card per entry (the game's own
 * illustration, or a paper silhouette of it while locked), a completion meter, and a detail
 * card with "What happened", "The real idea", "Where this comes from" (real links laid over
 * the canvas + selectable URLs) and "Not everyone agrees" for contested entries.
 * Scrolls with touch drag (with fling), mouse wheel and keyboard. Renders whatever is in LOG.
 */
import type { InputEvent, KeyName } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import { LOG, sortedLog, type LogEntry } from '../content/log';
import { source, type Source } from '../content/sources';
import { getGame } from '../microgames/registry';
import {
  ButtonGroup, C, H, THEMES, W, clamp, drawOtto, drawTab, drawTokens, ease, noteCard, paperRect, paragraph, stamp, text, wrap, font,
} from '../kit';
import type { App } from './app';
import type { OverlaySpec } from './overlay';

const COLS = 5;
const CW = 214, CH = 158, GX = 24, GY = 24;
const TOP = 150;
const HEAD = 52;

interface Section { key: string; title: string; entries: LogEntry[] }
interface Cell { e: LogEntry; x: number; y: number; w: number; h: number; index: number }

export interface LogOptions {
  /** Open this entry's detail card straight away. */
  openId?: string;
  /** Where Back/Close goes (default: the title). Used when the log is opened from a run. */
  onBack?: () => void;
}

function sectionOf(e: LogEntry): string {
  if (e.kind === 'ending') return 'end';
  if (e.kind === 'act') return 'a' + e.id.replace(/\D/g, '');
  const act = getGame(e.id)?.meta.act;
  if (act === 'bonus') return 'bonus';
  if (act) return 'a' + act;
  const n = Math.floor(parseFloat(e.order));
  return n >= 1 && n <= 3 ? 'a' + n : n === 9 ? 'end' : 'bonus';
}

const SECTION_TITLES: Record<string, string> = {
  a1: 'Act 1 · Otto v1: it does what you say',
  a2: 'Act 2 · Otto v2: now you have to check its work',
  a3: 'Act 3 · Otto v3: no more do-overs',
  bonus: 'Overtime bonus games',
  end: 'Endings',
};

export class LogScene implements Scene {
  readonly name = 'log';
  readonly bar = THEMES.paper.bar;
  private sections: Section[] = [];
  private cells: Cell[] = [];
  private contentH = 0;
  private scroll = 0;
  private vel = 0;
  private dragging = false;
  private dragFrom = 0;
  private dragScroll = 0;
  private lastDragY = 0;
  private open: LogEntry | null = null;
  private openT = 0;
  private detailScroll = 0;
  private detailMax = 0;
  private buttons: ButtonGroup;
  private detailButtons: ButtonGroup;
  private focus = -1;
  private t = 0;
  private fx = new Particles(new Rng(17));
  private shown = 0;

  constructor(private app: App, private opts: LogOptions = {}) {
    this.buttons = new ButtonGroup(() => app.audio.click());
    this.buttons.add({ x: 104, y: 56, w: 160, h: 60, label: '‹ Back', size: 28, onPress: () => this.back(), id: 'back' });
    this.detailButtons = new ButtonGroup(() => app.audio.click());
    this.layout();
  }

  private back(): void {
    if (this.opts.onBack) this.opts.onBack();
    else this.app.toTitle();
  }

  enter(): void {
    this.app.audio.startMusic(0.9, 0);
    this.app.audio.setAct(0);
    this.app.audio.setTempo(0.9);
    this.app.audio.setMusicLevel(0.55);
    if (this.opts.openId) {
      const e = this.cells.find((c) => c.e.id === this.opts.openId);
      if (e) {
        this.openEntry(e.e, true);
        this.scrollTo(e.index);
        this.scroll = this.scrollTarget();
      }
    }
  }

  exit(): void {
    this.app.overlay.clear(this);
  }

  private layout(): void {
    const order = ['a1', 'a2', 'a3', 'bonus', 'end'];
    const all = sortedLog(LOG);
    this.sections = order.map((k) => ({ key: k, title: SECTION_TITLES[k], entries: all.filter((e) => sectionOf(e) === k) })).filter((s) => s.entries.length);
    const total = COLS * CW + (COLS - 1) * GX;
    const x0 = (W - total) / 2;
    let y = 0;
    this.cells = [];
    for (const s of this.sections) {
      y += HEAD;
      s.entries.forEach((e, i) => {
        const c = i % COLS, r = Math.floor(i / COLS);
        this.cells.push({ e, x: x0 + c * (CW + GX), y: y + r * (CH + GY), w: CW, h: CH, index: this.cells.length });
      });
      y += Math.ceil(s.entries.length / COLS) * (CH + GY) + 8;
    }
    this.contentH = y + 30;
  }

  private get maxScroll(): number {
    return Math.max(0, this.contentH - (H - TOP));
  }

  private unlocked(e: LogEntry): boolean {
    return this.app.progress.data.log.includes(e.id);
  }

  private isNew(e: LogEntry): boolean {
    return this.unlocked(e) && !this.app.progress.data.logRead.includes(e.id);
  }

  private unlockedCells(): Cell[] {
    return this.cells.filter((c) => this.unlocked(c.e));
  }

  // ---------------------------------------------------------------- detail

  private openEntry(e: LogEntry, instant = false): void {
    this.open = e;
    this.openT = instant ? 1 : 0;
    this.detailScroll = 0;
    this.app.audio.sfx('paper');
    if (this.app.progress.mark('logRead', e.id) && !this.app.reducedMotion) this.fx.stars(640, 120, { count: 8 });
    const d = this.detailButtons;
    d.clear();
    d.add({ x: 1086, y: 646, w: 170, h: 58, label: 'Close', size: 26, onPress: () => this.closeEntry(), id: 'close' });
    const list = this.unlockedCells();
    if (list.length > 1) {
      d.add({ x: 30, y: 375, w: 52, h: 96, label: '‹', size: 46, onPress: () => this.page(-1), id: 'prev', aria: 'Previous entry' });
      d.add({ x: 1250, y: 375, w: 52, h: 96, label: '›', size: 46, onPress: () => this.page(1), id: 'next', aria: 'Next entry' });
    }
    const srcs = this.sourcesOf(e);
    srcs.forEach((_s, i) => d.add({ x: 392, y: this.srcY(i) + 61, w: 108, h: 40, label: 'Open ↗', size: 21, fill: C.yellow, onPress: () => {}, id: 'src' + i }));
    this.syncOverlay();
  }

  private closeEntry(): void {
    if (this.opts.openId && this.opts.onBack) {
      // opened straight from a lesson card: closing goes back to the run
      this.opts.onBack();
      return;
    }
    this.open = null;
    this.app.overlay.clear(this);
  }

  private page(dir: number): void {
    const list = this.unlockedCells();
    if (!this.open || !list.length) return;
    const i = list.findIndex((c) => c.e.id === this.open!.id);
    const next = list[(i + dir + list.length) % list.length];
    this.openEntry(next.e, true);
    this.focus = next.index;
    this.scrollTo(next.index);
    this.app.audio.sfx('swish', { volume: 0.6 });
  }

  private sourcesOf(e: LogEntry): Source[] {
    const seen = new Set<string>();
    const out: Source[] = [];
    for (const k of e.sources) {
      const s = source(k);
      if (!seen.has(s.url)) {
        seen.add(s.url);
        out.push(s);
      }
    }
    return out.slice(0, 3);
  }

  private srcY(i: number): number {
    return 448 + i * 92;
  }

  private syncOverlay(): void {
    const e = this.open;
    if (!e) {
      this.app.overlay.clear(this);
      return;
    }
    const specs: OverlaySpec[] = [];
    this.sourcesOf(e).forEach((s, i) => {
      const y = this.srcY(i);
      specs.push({ id: 'src-link-' + i, kind: 'link', x: 338, y: y + 41, w: 108, h: 40, href: s.url, text: `Open source: ${s.title} (opens in a new tab)`, onClick: () => this.app.audio.click() });
      specs.push({ id: 'src-url-' + i, kind: 'text', x: 76, y: y + 48, w: 252, h: 26, text: s.url, size: 13, colour: '#5A6280' });
    });
    this.app.overlay.set(this, specs);
  }

  // ---------------------------------------------------------------- update / input

  update(dt: number): void {
    this.t += dt;
    this.buttons.update(dt);
    this.detailButtons.update(dt);
    this.fx.update(dt);
    this.openT = Math.min(1, this.openT + dt * 4);
    this.shown = Math.min(1, this.shown + dt * 2.2);
    if (!this.dragging) {
      this.scroll += this.vel * dt;
      this.vel *= Math.exp(-dt * 5);
      if (Math.abs(this.vel) < 4) this.vel = 0;
      // rubber band back inside the range
      const target = clamp(this.scroll, 0, this.maxScroll);
      if (target !== this.scroll) {
        this.scroll += (target - this.scroll) * Math.min(1, dt * 14);
        this.vel *= 0.6;
      }
    }
    // keyboard scroll target
    if (this.kbTarget !== null) {
      this.scroll += (this.kbTarget - this.scroll) * Math.min(1, dt * 12);
      if (Math.abs(this.kbTarget - this.scroll) < 0.5) this.kbTarget = null;
    }
  }

  private kbTarget: number | null = null;

  private scrollTarget(): number {
    return this.kbTarget ?? this.scroll;
  }

  private scrollTo(index: number): void {
    const c = this.cells[index];
    if (!c) return;
    const view = H - TOP;
    let s = this.scrollTarget();
    if (c.y - HEAD < s) s = c.y - HEAD;
    else if (c.y + c.h + 20 > s + view) s = c.y + c.h + 20 - view;
    this.kbTarget = clamp(s, 0, this.maxScroll);
  }

  wheel(dy: number): void {
    if (this.open) {
      this.detailScroll = clamp(this.detailScroll + dy, 0, this.detailMax);
      return;
    }
    this.kbTarget = clamp(this.scrollTarget() + dy, 0, this.maxScroll);
    this.vel = 0;
  }

  input(e: InputEvent): void {
    if (this.open) {
      if (this.detailButtons.handle(e)) return;
      if (e.type === 'drag' && this.detailMax > 0) this.detailScroll = clamp(this.detailScroll - (e.y - this.lastDragY), 0, this.detailMax);
      if (e.type === 'down' || e.type === 'drag') this.lastDragY = e.y;
      if (e.type === 'tap' && (e.y < 50 || e.y > 700 || e.x < 50 || e.x > 1230)) this.closeEntry();
      return;
    }
    if (this.buttons.handle(e)) return;
    if (e.type === 'down') {
      this.vel = 0;
      this.kbTarget = null;
      this.dragFrom = e.y;
      this.dragScroll = this.scroll;
      this.lastDragY = e.y;
    } else if (e.type === 'dragstart' && e.startY > TOP - 20) {
      this.dragging = true;
    } else if (e.type === 'drag' && this.dragging) {
      let s = this.dragScroll - (e.y - this.dragFrom);
      if (s < 0) s *= 0.4;
      else if (s > this.maxScroll) s = this.maxScroll + (s - this.maxScroll) * 0.4;
      this.vel = ((this.lastDragY - e.y) * 60) * 0.6 + this.vel * 0.4;
      this.lastDragY = e.y;
      this.scroll = s;
    } else if (e.type === 'dragend' || e.type === 'cancel') {
      this.dragging = false;
    } else if (e.type === 'tap' && e.y > TOP - 10) {
      const hit = this.cells.find((c) => this.inCell(c, e.x, e.y));
      if (!hit) return;
      this.focus = hit.index;
      if (this.unlocked(hit.e)) this.openEntry(hit.e);
      else {
        this.app.audio.sfx('wrong', { volume: 0.4 });
        this.lockedWiggle = { id: hit.e.id, t: 0 };
      }
    }
  }

  private lockedWiggle: { id: string; t: number } | null = null;

  private inCell(c: Cell, x: number, y: number): boolean {
    const cy = TOP + c.y - this.scroll;
    return x >= c.x && x <= c.x + c.w && y >= cy && y <= cy + c.h && y > TOP - 10;
  }

  key(k: KeyName): void {
    if (this.open) {
      if (k === 'back') this.closeEntry();
      else if (k === 'left') this.page(-1);
      else if (k === 'right') this.page(1);
      else if (k === 'down' || k === 'up') this.detailScroll = clamp(this.detailScroll + (k === 'down' ? 60 : -60), 0, this.detailMax);
      else if (k === 'primary' && !this.detailButtons.focused) this.closeEntry();
      else {
        this.detailButtons.key(k);
        // a focused "Open ↗" hands focus to the real link so Enter opens it natively
        const f = this.detailButtons.focused?.spec.id;
        if (f?.startsWith('src')) this.app.overlay.focus('src-link-' + f.slice(3));
        else this.app.stage.canvas.focus({ preventScroll: true });
      }
      return;
    }
    if (k === 'back') return this.back();
    const n = this.cells.length;
    if (!n) return;
    if (this.focus < 0 && k !== 'primary') {
      this.focus = 0;
      this.buttons.blur();
      this.scrollTo(0);
      return;
    }
    if (k === 'next' || k === 'right') this.focus = (this.focus + 1) % n;
    else if (k === 'prev' || k === 'left') this.focus = (this.focus - 1 + n) % n;
    else if (k === 'down' || k === 'up') this.focus = this.vertical(this.focus, k === 'down' ? 1 : -1);
    else if (k === 'primary') {
      const c = this.cells[this.focus];
      if (!c) {
        this.focus = 0;
        return;
      }
      if (this.unlocked(c.e)) this.openEntry(c.e);
      else this.app.audio.sfx('wrong', { volume: 0.4 });
      return;
    }
    this.scrollTo(this.focus);
  }

  /** Nearest card straight above / below (sections have ragged rows). */
  private vertical(i: number, dir: number): number {
    const cur = this.cells[i];
    let best = i, bestD = Infinity;
    for (const c of this.cells) {
      const dy = (c.y - cur.y) * dir;
      if (dy <= 0) continue;
      const d = dy * 3 + Math.abs(c.x - cur.x);
      if (d < bestD) {
        bestD = d;
        best = c.index;
      }
    }
    return best;
  }

  debug() {
    return { unlocked: this.app.progress.data.log.length, total: LOG.length, open: this.open?.id ?? '-', scroll: Math.round(this.scroll), maxScroll: Math.round(this.maxScroll), focus: this.focus };
  }

  // ---------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D): void {
    const t = this.app.time;
    drawLogBook(g, this.scroll);
    if (this.lockedWiggle) {
      this.lockedWiggle.t += 1 / 60;
      if (this.lockedWiggle.t > 0.5) this.lockedWiggle = null;
    }
    // grid (clipped under the header)
    g.save();
    g.beginPath();
    g.rect(0, TOP - 16, W, H - TOP + 16);
    g.clip();
    for (const s of this.sections) {
      const first = this.cells.find((c) => c.e === s.entries[0])!;
      const hy = TOP + first.y - HEAD - this.scroll + 26;
      const got = s.entries.filter((e) => this.unlocked(e)).length;
      if (hy > TOP - 60 && hy < H + 20) {
        text(g, s.title, first.x, hy, { size: 26, align: 'left', colour: C.navy });
        text(g, `${got} / ${s.entries.length}`, W - first.x, hy, { size: 22, align: 'right', family: 'body', weight: 800, colour: got === s.entries.length ? C.greenDeep : C.grey });
        g.strokeStyle = 'rgba(27,33,64,0.15)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(first.x, hy + 20);
        g.lineTo(W - first.x, hy + 20);
        g.stroke();
      }
    }
    for (const c of this.cells) {
      const y = TOP + c.y - this.scroll;
      if (y > H + 10 || y + c.h < TOP - 20) continue;
      const appear = this.app.reducedMotion ? 1 : ease.backOut(clamp(this.shown * 2.2 - c.index * 0.05));
      if (appear <= 0) continue;
      g.save();
      g.translate(c.x + c.w / 2, y + c.h / 2);
      const wig = this.lockedWiggle?.id === c.e.id ? Math.sin(this.lockedWiggle.t * 40) * 0.04 * (1 - this.lockedWiggle.t * 2) : 0;
      g.rotate(wig + ((c.index * 7) % 5 - 2) * 0.004);
      g.scale(appear, appear);
      this.drawCell(g, c, -c.w / 2, -c.h / 2, t);
      g.restore();
    }
    g.restore();
    // scrollbar
    if (this.maxScroll > 0) {
      const track = H - TOP - 30;
      const th = Math.max(60, track * ((H - TOP) / this.contentH));
      const ty = TOP + (track - th) * clamp(this.scroll / this.maxScroll);
      g.fillStyle = 'rgba(27,33,64,0.12)';
      g.beginPath();
      g.roundRect(W - 22, TOP, 10, track, 5);
      g.fill();
      g.fillStyle = 'rgba(27,33,64,0.5)';
      g.beginPath();
      g.roundRect(W - 22, ty, 10, th, 5);
      g.fill();
    }
    this.drawHeader(g, t);
    if (this.open) this.drawDetail(g, this.open, t);
    this.fx.draw(g);
  }

  private drawHeader(g: CanvasRenderingContext2D, t: number): void {
    // paper header band so cards scroll underneath it
    paperRect(g, -20, -20, W + 40, TOP - 6, { fill: C.paper, radius: 0, outline: null, lift: 6, seed: 3 });
    g.strokeStyle = 'rgba(27,33,64,0.2)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, TOP - 26);
    g.lineTo(W, TOP - 26);
    g.stroke();
    const n = LOG.filter((e) => this.unlocked(e)).length;
    const total = LOG.length;
    text(g, 'INCIDENT LOG', 640, 52, { size: 56, shadow: 4 });
    // completion meter
    const bx = 470, bw = 340, by = 94;
    paperRect(g, bx, by, bw, 22, { fill: C.white, radius: 11, lineWidth: 3, lift: 2, seed: 4 });
    const p = total ? n / total : 0;
    if (p > 0) {
      g.fillStyle = p >= 1 ? C.green : C.yellowDeep;
      g.beginPath();
      g.roundRect(bx + 4, by + 4, Math.max(14, (bw - 8) * p), 14, 7);
      g.fill();
    }
    text(g, `${n} / ${total} entries`, bx + bw + 18, by + 12, { size: 22, family: 'body', weight: 800, align: 'left', colour: p >= 1 ? C.greenDeep : C.red });
    if (p >= 1) stamp(g, 1110, 64, 'COMPLETE', { size: 34, rotate: 0.12, colour: C.greenDeep });
    else {
      const fresh = LOG.filter((e) => this.isNew(e)).length;
      if (fresh) text(g, `${fresh} unread`, 1150, 60, { size: 22, family: 'body', weight: 800, colour: C.red });
    }
    drawOtto(g, { x: 1215, y: 106, radius: 22, eye: 'happy', t, ground: null, lookAt: { x: 640, y: 300 } });
    this.buttons.draw(g, t);
  }

  private drawCell(g: CanvasRenderingContext2D, c: Cell, x: number, y: number, t: number): void {
    const e = c.e;
    const un = this.unlocked(e);
    if (c.index === this.focus && !this.open) {
      g.strokeStyle = C.navy;
      g.lineWidth = 10;
      g.beginPath();
      g.roundRect(x - 9, y - 9, c.w + 18, c.h + 18, 18);
      g.stroke();
      g.strokeStyle = C.cyan;
      g.lineWidth = 6;
      g.stroke();
    }
    const art = { x: x + 8, y: y + 8, w: c.w - 16, h: c.h - 50 };
    if (un) {
      paperRect(g, x, y, c.w, c.h, { fill: C.white, radius: 12, lineWidth: 3.5, lift: 6, seed: c.index + 3 });
      g.save();
      g.beginPath();
      g.roundRect(art.x, art.y, art.w, art.h, 8);
      g.clip();
      g.fillStyle = e.kind === 'ending' ? (e.id === 'ending-good' ? C.sky : C.night) : C.offWhite;
      g.fillRect(art.x, art.y, art.w, art.h);
      drawEntryArt(g, e, art, t);
      g.restore();
      text(g, e.title, x + c.w / 2, y + c.h - 21, { size: 19, family: 'body', weight: 800, maxWidth: c.w - 18 });
      tag(g, x + 6, y + 6, e.order.startsWith('9') ? '★' : e.order, C.navy);
      if (this.isNew(e)) {
        g.save();
        g.translate(x + c.w - 22, y + 10);
        g.rotate(0.18 + Math.sin(t * 4 + c.index) * 0.05);
        paperRect(g, -30, -14, 60, 28, { fill: C.red, radius: 14, lineWidth: 3, lift: 4, seed: 6 });
        text(g, 'NEW', 0, 1, { size: 17, colour: C.white });
        g.restore();
      }
      if (e.contested) tag(g, x + c.w - 40, y + c.h - 76, '≠', C.red);
    } else {
      paperRect(g, x, y, c.w, c.h, { fill: '#EFE6C4', radius: 12, lineWidth: 0, outline: null, lift: 0, seed: c.index + 3 });
      g.save();
      g.setLineDash([9, 7]);
      g.strokeStyle = 'rgba(27,33,64,0.35)';
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(x + 1.5, y + 1.5, c.w - 3, c.h - 3, 12);
      g.stroke();
      g.restore();
      drawSilhouette(g, e, art);
      text(g, '???', x + c.w / 2, y + c.h - 21, { size: 20, colour: 'rgba(27,33,64,0.35)' });
      tag(g, x + 6, y + 6, e.order.startsWith('9') ? '★' : e.order, 'rgba(27,33,64,0.35)');
    }
  }

  private drawDetail(g: CanvasRenderingContext2D, e: LogEntry, t: number): void {
    const rm = this.app.reducedMotion;
    const k = rm ? this.openT : ease.backOut(this.openT);
    g.fillStyle = `rgba(27,33,64,${0.5 * Math.min(1, this.openT * 2)})`;
    g.fillRect(0, 0, W, H);
    g.save();
    if (!rm) {
      g.translate(640, 375);
      g.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
      g.translate(-640, -375 + (1 - k) * 40);
    } else g.globalAlpha *= k;
    noteCard(g, 640, 375, 1150, 640, { lines: false });
    // left column: picture + sources
    const box = { x: 76, y: 84, w: 370, h: 280 };
    paperRect(g, box.x, box.y, box.w, box.h, { fill: C.white, radius: 10, lineWidth: 3.5, seed: 9 });
    g.save();
    g.beginPath();
    g.roundRect(box.x + 5, box.y + 5, box.w - 10, box.h - 10, 7);
    g.clip();
    g.fillStyle = e.kind === 'ending' ? (e.id === 'ending-good' ? C.sky : C.night) : C.offWhite;
    g.fillRect(box.x, box.y, box.w, box.h);
    drawEntryArt(g, e, { x: box.x + 5, y: box.y + 5, w: box.w - 10, h: box.h - 10 }, t);
    g.restore();
    text(g, 'WHERE THIS COMES FROM', 76, 410, { size: 22, align: 'left', colour: C.navy });
    this.sourcesOf(e).forEach((s, i) => {
      const y = this.srcY(i);
      const lines = wrap(g, s.title, 370, font(19, 800, 'body'));
      text(g, lines[0] + (lines.length > 1 ? '…' : ''), 76, y + 6, { size: 19, family: 'body', weight: 800, align: 'left', maxWidth: 370 });
      text(g, `${s.author}${s.date ? ', ' + s.date : ''}`, 76, y + 29, { size: 15, family: 'body', weight: 700, align: 'left', colour: '#5A6280', maxWidth: 370 });
      // the URL itself is real, selectable DOM text laid over this strip
      paperRect(g, 76, y + 48, 252, 26, { fill: C.offWhite, radius: 6, lineWidth: 2, lift: 0, seed: 12 + i, outline: 'rgba(27,33,64,0.25)' });
    });
    // right column
    const x = 490, w = 640;
    const bottom = 610;
    tag(g, x, 70, e.kind === 'game' ? `GAME ${e.order}` : e.kind === 'act' ? 'ACT' : 'ENDING', C.navy);
    text(g, e.title, x, 128, { size: 44, align: 'left', maxWidth: w - (e.contested ? 210 : 0) });
    g.save();
    g.beginPath();
    g.rect(x - 10, 158, w + 30, bottom - 158);
    g.clip();
    let y = 172 - this.detailScroll;
    const sec = (title: string, colour: string, body: string, size = 22) => {
      text(g, title, x, y + 10, { size: 22, align: 'left', colour });
      y += 30;
      y += paragraph(g, body, x, y, w, { size, align: 'left', lineHeight: size * 1.36, weight: 600 }) + 18;
    };
    sec('WHAT HAPPENED', C.red, e.whatHappened);
    sec('THE REAL IDEA', C.greenDeep, e.realIdea);
    if (e.contested) sec('NOT EVERYONE AGREES', C.coralDeep, e.contested, 21);
    g.restore();
    this.detailMax = Math.max(0, y + this.detailScroll - bottom);
    if (this.detailMax > 0) {
      const more = this.detailScroll < this.detailMax - 2;
      if (more) text(g, 'scroll for more ▾', x + w, bottom + 12, { size: 18, family: 'body', weight: 800, align: 'right', colour: C.grey });
    }
    if (e.contested) stamp(g, 1040, 116, 'EXPERTS DISAGREE', { size: 24, rotate: 0.1, seed: 7 });
    // games: the concept stamp a winner earns, when there is room for it
    const game = e.kind === 'game' ? getGame(e.id) : undefined;
    if (game && y + this.detailScroll < 520) stamp(g, 760, 566, game.meta.stamp.toUpperCase(), { size: 34, rotate: -0.05, sub: 'THE CONCEPT', seed: 3, colour: C.greenDeep });
    g.restore();
    if (this.openT > 0.6) this.detailButtons.draw(g, t);
  }
}

/** A ruled log-book page: paper, faint blue lines that scroll with the content, a red margin. */
function drawLogBook(g: CanvasRenderingContext2D, scroll: number): void {
  paperRect(g, -12, -12, W + 24, H + 24, { fill: C.paper, radius: 0, outline: null, lift: 0, seed: 1, sheen: false });
  g.save();
  g.strokeStyle = 'rgba(57,198,232,0.16)';
  g.lineWidth = 2;
  const off = -(scroll % 36);
  for (let y = TOP + off; y < H; y += 36) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.strokeStyle = 'rgba(216,64,47,0.25)';
  g.beginPath();
  g.moveTo(36, 0);
  g.lineTo(36, H);
  g.stroke();
  // binder holes
  g.fillStyle = 'rgba(27,33,64,0.12)';
  for (let y = 200; y < H; y += 180) {
    g.beginPath();
    g.arc(18, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function tag(g: CanvasRenderingContext2D, x: number, y: number, label: string, fill: string): void {
  g.save();
  g.font = font(16, 800, 'body');
  const w = g.measureText(label).width + 18;
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, 26, 8);
  g.fill();
  g.restore();
  text(g, label, x + w / 2, y + 14, { size: 16, family: 'body', weight: 800, colour: C.white });
}

// ---------------------------------------------------------------- art

/** The small picture for an entry: the game's own illustration, or a stock scene for acts/endings. */
export function drawEntryArt(g: CanvasRenderingContext2D, e: LogEntry, box: { x: number; y: number; w: number; h: number }, t: number): void {
  const game = e.kind === 'game' ? getGame(e.id) : undefined;
  if (game?.illustration) {
    try {
      game.illustration(g, box, t);
    } catch {
      /* a broken illustration never breaks the log */
    }
    return;
  }
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const s = box.h / 100;
  if (e.id.startsWith('act')) {
    const v = Number(e.id.slice(3)) as 1 | 2 | 3;
    if (v === 1) {
      // Otto peeking out of the box
      paperRect(g, cx - 34 * s, cy + 8 * s, 68 * s, 40 * s, { fill: C.cardboard, radius: 3, lineWidth: 2.5, seed: 4 });
      drawOtto(g, { x: cx, y: cy + 2 * s, radius: 20 * s, version: 1, t, ground: null, eye: 'happy' });
      paperRect(g, cx - 38 * s, cy + 14 * s, 76 * s, 34 * s, { fill: C.cardboardDeep, radius: 3, lineWidth: 2.5, seed: 5 });
      drawTab(g, { x: cx - 64 * s, y: box.y + box.h - 4 * s, size: 22 * s, colour: 'yellow', expression: 'cheer', arms: 'up', t, seed: 3 });
    } else {
      drawOtto(g, { x: cx + 14 * s, y: cy + (v === 3 ? 34 : 6) * s, radius: (v === 2 ? 30 : 56) * s, version: v, t, ground: null, eye: 'happy' });
      drawTab(g, { x: cx - 52 * s, y: box.y + box.h - 4 * s, size: 24 * s, colour: 'white', expression: 'worried', accessory: 'glasses', arms: 'hold', t, seed: 3 });
      paperRect(g, cx - 66 * s, box.y + box.h - 30 * s, 26 * s, 18 * s, { fill: C.paper, radius: 2, lineWidth: 2, seed: 2 });
    }
  } else if (e.id === 'ending-good') {
    g.fillStyle = C.mintDeep;
    g.fillRect(box.x, cy + 26 * s, box.w, box.h);
    drawOtto(g, { x: cx, y: cy - 2 * s, radius: 26 * s, version: 3, eye: 'happy', t, ground: null });
    drawTab(g, { x: cx - 52 * s, y: cy + 44 * s, size: 22 * s, colour: 'yellow', expression: 'cheer', arms: 'up', t, seed: 1 });
    drawTab(g, { x: cx + 52 * s, y: cy + 44 * s, size: 22 * s, colour: 'pink', expression: 'cheer', arms: 'up', t, seed: 2 });
  } else if (e.id === 'ending-bad') {
    g.save();
    g.translate(cx, cy);
    g.scale(s * 0.9, s * 0.9);
    drawTokens(g, ['removed', 'removed', 'removed'], { right: 80, y: 0, dash: 'rgba(255,255,255,0.6)' });
    g.restore();
  }
}

const silCache = new Map<string, HTMLCanvasElement | OffscreenCanvas | null>();

/** A flat paper-coloured silhouette of the entry's picture, for locked cards. */
function drawSilhouette(g: CanvasRenderingContext2D, e: LogEntry, box: { x: number; y: number; w: number; h: number }): void {
  const key = `${e.id}:${box.w}x${box.h}`;
  let cv = silCache.get(key);
  if (cv === undefined) {
    cv = null;
    try {
      const sc = 2;
      const w = Math.ceil(box.w * sc), h = Math.ceil(box.h * sc);
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const cg = c.getContext('2d') as CanvasRenderingContext2D | null;
      if (cg) {
        cg.scale(sc, sc);
        const local = { ...box, x: 0, y: 0 };
        if (e.kind === 'ending') {
          drawOtto(cg, { x: box.w / 2, y: box.h / 2, radius: box.h * 0.3, version: 3, ground: null, bob: false });
        } else drawEntryArt(cg, e, local, 0);
        cg.globalCompositeOperation = 'source-in';
        cg.fillStyle = 'rgba(27,33,64,0.16)';
        cg.fillRect(0, 0, box.w, box.h);
        cv = c;
      }
    } catch {
      cv = null;
    }
    silCache.set(key, cv);
  }
  if (cv) g.drawImage(cv as CanvasImageSource, box.x, box.y, box.w, box.h);
  else text(g, '?', box.x + box.w / 2, box.y + box.h / 2, { size: 48, colour: 'rgba(27,33,64,0.3)' });
}
