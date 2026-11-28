/**
 * The run loop: prompt card → microgame → gag → concept stamp (win) / lesson card (loss) →
 * between-game beat (score tick, act pips, do-over loss, "FASTER!") → next.
 * Mode logic (story / overtime / single) lives in modes.ts; this scene only presents it.
 */
import type { InputEvent, KeyName, RawType } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import {
  ButtonGroup, C, H, W, THEMES, actTheme, drawBackdrop, drawHud, drawOtto, drawTab, drawTokens, ease, font, handHint, noteCard,
  paperRect, paragraph, phase, pulse, sign, speakerIcon, stamp, text, type TokenState,
} from '../kit';
import { logEntry } from '../content/log';
import { MicrogameRun } from '../microgames/harness';
import { getGame } from '../microgames/registry';
import type { MicrogameDef, Outcome } from '../microgames/types';
import type { App } from './app';
import { InterstitialScene, Act3RuleScene } from './interstitial';
import { EndingScene } from './ending';
import { ResultsScene } from './results';
import { LogScene } from './log';
import type { GameStep, RunMode, Step } from './modes';
import { Story, Overtime } from './modes';

type Phase = 'prompt' | 'play' | 'stamp' | 'card' | 'beat';

const PROMPT = 0.9;
const FASTER = 0.65;
const STAMP = 2.1;
const CARD_AUTO = 3.5;
const CHEERS = ['NICELY DONE', 'GOOD CATCH', 'THAT’S THE ONE', 'WELL SPOTTED'];

export class RunScene implements Scene {
  readonly name = 'run';
  private step: GameStep | null = null;
  private def: MicrogameDef | null = null;
  private run: MicrogameRun | null = null;
  private phase: Phase = 'prompt';
  private t = 0;
  private newLog = false;
  private lastTick = 99;
  private ui = new Particles(new Rng(5));
  private cardLeft = 0;
  private leaving = false;
  private pending: Step | null = null;
  private lastTempo = 0;
  private faster = false;
  private promptLen = PROMPT;
  private beatLen = 0.8;
  private beatFaster = false;
  private tokensBefore: TokenState[] = [];
  private lostToken = -1;
  private scoreBefore = 0;
  private cardSticky = false;
  private cardButtons: ButtonGroup;
  private pauseButtons: ButtonGroup;
  private paused = false;
  private pauseT = 0;
  private resumeAfterLog = false;
  /** Results of the current act (story) for the progress pips. */
  private actResults: Outcome[] = [];
  private actOf = 0;

  constructor(private app: App, readonly mode: RunMode) {
    this.cardButtons = new ButtonGroup(() => app.audio.click());
    this.pauseButtons = new ButtonGroup(() => app.audio.click());
  }

  get bar(): string {
    return THEMES[actTheme(this.step?.act ?? 1)].bar;
  }

  enter(): void {
    this.leaving = false;
    this.paused = false;
    if (this.resumeAfterLog) {
      // back from "Read more in the Log": carry on where the card left off
      this.resumeAfterLog = false;
      this.startBeat();
      return;
    }
    // first entry, and every return from an interstitial / Act 3 rule, moves the run on
    this.advance();
  }

  exit(): void {
    this.app.audio.setMusicLevel(1);
  }

  private advance(next?: Step): void {
    const s = next ?? this.mode.next();
    const app = this.app;
    if (s.kind !== 'game') this.leaving = true;
    switch (s.kind) {
      case 'game':
        this.begin(s);
        return;
      case 'interstitial':
        app.progress.unlockLog(s.version === 2 ? 'act2' : 'act3');
        app.go(new InterstitialScene(app, s.version, () => app.go(this)));
        return;
      case 'act3-rule':
        app.go(new Act3RuleScene(app, () => app.go(this)));
        return;
      case 'ending':
        app.go(new EndingScene(app, s.which, this.mode instanceof Story ? this.mode : null));
        return;
      case 'results':
        app.go(new ResultsScene(app, this.mode, s.reason));
        return;
    }
  }

  private begin(step: GameStep): void {
    const def = getGame(step.id);
    if (!def) throw new Error('Unknown microgame ' + step.id);
    if (step.act !== this.actOf) {
      this.actOf = step.act;
      this.actResults = [];
    }
    this.faster = this.lastTempo > 0 && step.tempo > this.lastTempo + 0.01 && !this.beatFaster;
    this.beatFaster = false;
    this.lastTempo = step.tempo;
    this.promptLen = PROMPT + (this.faster ? FASTER : 0);
    this.step = step;
    this.def = def;
    this.newLog = false;
    this.lastTick = 99;
    this.tokensBefore = this.mode.tokens();
    this.scoreBefore = this.mode.score;
    this.lostToken = -1;
    this.run = new MicrogameRun(def, {
      tier: step.tier, baseDuration: step.baseDuration, seed: step.seed, tempo: step.tempo, act: step.act,
      ottoVersion: step.ottoVersion, reducedMotion: this.app.reducedMotion,
      sfx: (n, o) => this.app.audio.sfx(n, o),
      inject: (a) => this.app.dispatchPointer(a.type, a.x, a.y),
      onResolve: (outcome, cause) => {
        this.app.results.push({ id: step.id, tier: step.tier, outcome, cause });
        this.app.log(`result:${step.id}:t${step.tier}:${outcome}:${cause}`);
        this.newLog = this.app.progress.unlockLog(step.id);
        this.mode.report(step.id, outcome);
        this.actResults.push(outcome);
        const after = this.mode.tokens();
        this.lostToken = this.tokensBefore.findIndex((s, i) => s === 'full' && after[i] !== 'full');
        this.app.audio.setMusicLevel(0.55);
      },
    });
    this.phase = 'prompt';
    this.t = 0;
    this.app.audio.startMusic(step.tempo, step.act);
    this.app.audio.setAct(step.act);
    this.app.audio.setMusicLevel(0.8);
    if (this.faster) this.app.audio.sfx('faster');
    else this.app.audio.sfx('whoosh', { volume: 0.6 });
    this.app.log(`prompt:${step.id}:t${step.tier}`);
  }

  /** Leave the stamp / lesson card. */
  private continue(): void {
    if (this.leaving || (this.phase !== 'stamp' && this.phase !== 'card')) return;
    this.app.audio.click();
    this.startBeat();
  }

  private startBeat(): void {
    this.pending = this.mode.next();
    const next = this.pending;
    this.beatFaster = next.kind === 'game' && this.lastTempo > 0 && next.tempo > this.lastTempo + 0.01 && this.mode.kind === 'overtime';
    // Single (practice) mode skips the beat; endings and cutscenes get a short one.
    if (this.mode.kind === 'single') {
      this.advance(next);
      return;
    }
    const auto = this.app.auto !== null;
    const lost = this.lostToken >= 0;
    this.beatLen = auto ? (this.beatFaster ? 1.1 : 0.45) : 0.85 + (lost ? 0.5 : 0) + (this.beatFaster ? 0.45 : 0);
    if (next.kind === 'ending' && next.which === 'bad') this.beatLen = auto ? 0.3 : 0.5;
    this.phase = 'beat';
    this.t = 0;
    this.app.audio.setMusicLevel(0.8);
    if (lost) this.app.audio.sfx('token', { volume: 0.9 });
    if (this.beatFaster) this.app.audio.sfx('faster');
    this.app.log('beat');
  }

  private endBeat(): void {
    const next = this.pending;
    this.pending = null;
    if (!next) return this.advance();
    this.advance(next);
  }

  private openInLog(): void {
    const id = this.step?.id;
    if (!id || this.leaving) return;
    this.resumeAfterLog = true;
    this.leaving = true;
    this.app.go(new LogScene(this.app, { openId: id, onBack: () => this.app.go(this) }));
  }

  private makeCardButtons(): void {
    const b = this.cardButtons;
    b.clear();
    b.add({ x: 806, y: 462, w: 250, h: 64, label: 'Continue ›', fill: C.yellow, size: 30, onPress: () => this.continue(), id: 'continue' });
    b.add({ x: 544, y: 462, w: 250, h: 64, label: 'Read more', sub: 'in your Incident Log', size: 24, onPress: () => this.openInLog(), id: 'log' });
    b.buttons.forEach((x) => (x.appear = 0));
  }

  // ---------------------------------------------------------------- pause

  pause(): void {
    if (this.paused || this.leaving) return;
    if (this.phase !== 'play' && this.phase !== 'prompt') return;
    this.openPause();
  }

  private openPause(): void {
    this.paused = true;
    this.pauseT = 0;
    this.app.audio.setMusicLevel(0.25);
    const b = this.pauseButtons, a = this.app;
    b.clear();
    b.add({ x: 640, y: 352, w: 340, h: 80, label: 'Resume', fill: C.yellow, size: 36, onPress: () => this.resume(), id: 'resume' });
    const mute = b.add({ x: 640, y: 450, w: 340, h: 70, label: a.audio.muted ? 'Sound: off' : 'Sound: on', icon: speakerIcon(a.audio.muted), size: 28, onPress: () => {
      a.toggleMute();
      mute.spec.label = a.audio.muted ? 'Sound: off' : 'Sound: on';
      mute.spec.icon = speakerIcon(a.audio.muted);
    }, id: 'mute' });
    b.add({ x: 640, y: 540, w: 340, h: 70, label: 'Quit to title', size: 28, onPress: () => a.toTitle(), id: 'quit' });
    b.focusId('resume');
    this.app.log('paused');
  }

  private resume(): void {
    this.paused = false;
    this.app.audio.setMusicLevel(this.phase === 'play' ? 1 : 0.8);
    this.app.log('resumed');
  }

  // ---------------------------------------------------------------- update

  update(dt: number): void {
    if (this.leaving) return;
    if (this.paused) {
      this.pauseT += dt;
      this.pauseButtons.update(dt);
      return;
    }
    this.t += dt;
    this.ui.update(dt);
    this.cardButtons.update(dt);
    const run = this.run;
    if (!run) return;
    const auto = this.app.auto !== null;
    if (this.phase === 'prompt') {
      if (this.t >= this.promptLen) {
        this.phase = 'play';
        this.t = 0;
        this.app.audio.sfx('go');
        this.app.audio.setMusicLevel(1);
        const bot = this.app.nextAutoOutcome();
        if (bot) run.startBot(bot);
        this.app.log('play:' + this.step?.id);
      }
      return;
    }
    if (this.phase === 'play') {
      run.update(dt);
      if (run.phase === 'play') {
        const left = run.ctx.timeLeft;
        if (left < 1.05) {
          const tick = Math.ceil(left * 4);
          if (tick < this.lastTick) {
            this.lastTick = tick;
            this.app.audio.sfx('tick', { pitch: 1 + (4 - tick) * 0.1 });
          }
        }
      }
      if (run.phase === 'done') {
        this.t = 0;
        if (run.outcome === 'win') {
          this.phase = 'stamp';
          if (this.newLog) this.app.audio.sfx('unlock', { volume: 0.7 });
        } else {
          this.phase = 'card';
          const id = this.step?.id ?? '';
          this.cardSticky = !this.app.progress.data.cardsSeen.includes(id);
          this.app.progress.mark('cardsSeen', id);
          this.cardLeft = this.mode.tokens().filter((s) => s === 'full').length;
          this.makeCardButtons();
          this.app.audio.setMusicLevel(0.3);
          this.app.audio.sfx('paper');
        }
      }
      return;
    }
    // keep particles from the gag alive under the overlay
    run.fx.update(dt);
    if (this.phase === 'stamp') {
      const slamAt = this.app.reducedMotion ? 0.12 : 0.24;
      if (this.t >= slamAt && this.t - dt < slamAt) {
        this.app.audio.sfx('stamp');
        if (!this.app.reducedMotion) this.ui.confetti(640, 300, { count: 34, power: 560 });
      }
      if (this.t >= (auto ? 0.8 : STAMP)) this.continue();
    } else if (this.phase === 'card') {
      this.cardButtons.buttons.forEach((b, i) => (b.appear = ease.backOut(phase(this.t, 0.45 + i * 0.06, 0.25))));
      if (this.t > 0.7 && !this.cardButtons.focused && this.cardButtons.buttons.length) this.cardButtons.focusId('continue');
      if (auto && this.t >= 0.8) this.continue();
      else if (!this.cardSticky && this.t >= CARD_AUTO) this.continue();
    } else if (this.phase === 'beat') {
      if (this.lostToken >= 0 && this.t >= 0.3 && this.t - dt < 0.3 && !this.app.reducedMotion) {
        this.ui.puff(1010 + (this.lostToken - 1) * 74, 352, { count: 8, size: 22, colours: [C.yellow, C.white] });
      }
      if (this.t >= this.beatLen) this.endBeat();
    }
  }

  raw(type: RawType, x: number, y: number): boolean {
    if (this.paused) return false;
    if (this.phase === 'play' && this.run && this.run.phase === 'play') {
      this.run.pointer(type, x, y);
      return true;
    }
    return false;
  }

  input(e: InputEvent): void {
    if (this.paused) {
      this.pauseButtons.handle(e);
      return;
    }
    if (this.phase === 'card' && this.cardButtons.handle(e)) return;
    if (e.type !== 'tap') return;
    if (this.phase === 'stamp' && this.t > 0.45) this.continue();
    else if (this.phase === 'card' && this.t > 0.7) this.continue();
  }

  key(k: KeyName): void {
    if (this.paused) {
      if (k === 'back') this.resume();
      else this.pauseButtons.key(k);
      return;
    }
    if (k === 'back') {
      if (this.phase === 'play' || this.phase === 'prompt') this.openPause();
      else if (this.phase === 'card' || this.phase === 'stamp') this.continue();
      return;
    }
    if (this.phase === 'play' && this.run) {
      this.run.key(k);
      return;
    }
    if (this.phase === 'card') {
      if (this.t > 0.5) this.cardButtons.key(k);
      return;
    }
    if (k === 'primary' && this.phase === 'stamp' && this.t > 0.3) this.continue();
  }

  debugCommand(c: string): void {
    const run = this.run;
    if (!run) return;
    if (this.phase === 'play' && run.phase === 'play') {
      if (c === 'win') run.resolve('win', 'player');
      if (c === 'lose') run.resolve('lose', 'player');
    } else if (c === 'next' && (this.phase === 'stamp' || this.phase === 'card')) this.continue();
  }

  debug(): Record<string, unknown> {
    const r = this.run;
    return {
      mode: this.mode.kind, phase: this.phase, game: this.step?.id ?? '-', tier: this.step?.tier ?? 0,
      runPhase: r?.phase ?? '-', time: r?.time ?? 0, left: r?.ctx.timeLeft ?? 0, outcome: r?.outcome ?? '-',
      seed: this.step?.seed ?? 0, score: this.mode.score, paused: this.paused, sticky: this.cardSticky, faster: this.faster || this.beatFaster,
      lostToken: this.lostToken,
    };
  }

  // ---------------------------------------------------------------- draw

  draw(g: CanvasRenderingContext2D, alpha: number): void {
    const step = this.step, run = this.run, def = this.def;
    if (!step || !run || !def) {
      g.fillStyle = C.navy;
      g.fillRect(0, 0, W, H);
      return;
    }
    const theme = actTheme(step.act);
    if (def.meta.backdrop !== 'none') drawBackdrop(g, theme, { t: this.app.time, dim: 0.16 });
    run.draw(g, alpha);

    let tokens = this.mode.tokens();
    // the lost token stays on the HUD until the beat knocks it off
    if (this.lostToken >= 0 && (this.phase === 'stamp' || this.phase === 'card' || (this.phase === 'beat' && this.t < 0.25))) tokens = this.tokensBefore;
    const remaining = this.phase === 'prompt' ? 1 : run.phase === 'play' ? run.ctx.timeLeft / run.duration : Math.max(0, (run.duration - run.time) / run.duration);
    const promptBody = this.promptLen - PROMPT;
    drawHud(g, {
      verb: def.meta.verb,
      verbPop: this.phase === 'prompt' ? ease.backOut(phase(this.t, this.promptLen - 0.2, 0.2)) : 1,
      tokens,
      remaining,
      burning: this.phase === 'play' && run.phase === 'play',
      t: this.app.time,
      label: this.mode.kind === 'overtime' ? String(this.mode.score) : undefined,
    });

    if (this.phase === 'prompt') {
      if (this.faster && this.t < promptBody) this.drawFaster(g, this.t, promptBody);
      else this.drawPrompt(g, step, def, this.t - promptBody);
    } else if (this.phase === 'stamp') this.drawStamp(g, def);
    else if (this.phase === 'card') this.drawCard(g, def);
    else if (this.phase === 'beat') this.drawBeat(g, step);
    this.ui.draw(g);
    if (this.paused) this.drawPause(g);
  }

  private drawPrompt(g: CanvasRenderingContext2D, step: GameStep, def: MicrogameDef, t: number): void {
    const rm = this.app.reducedMotion;
    const inP = rm ? phase(t, 0, 0.12) : ease.backOut(phase(t, 0, 0.3));
    const outP = rm ? phase(t, PROMPT - 0.14, 0.14) : ease.backIn(phase(t, PROMPT - 0.17, 0.17));
    g.fillStyle = `rgba(27,33,64,${0.45 * (1 - outP) * Math.min(1, inP * 2)})`;
    g.fillRect(0, 0, W, H);
    g.save();
    if (rm) {
      g.globalAlpha = inP * (1 - outP);
      g.translate(640, 360);
    } else {
      g.translate(640 + (1 - inP) * 700, 360 - outP * 600);
      g.rotate(-0.035 + (1 - inP) * 0.25 - outP * 0.2);
    }
    noteCard(g, 0, 0, 780, 320, { lines: false });
    // act sticker
    const theme = THEMES[actTheme(step.act)];
    g.save();
    g.translate(-300, -132);
    g.rotate(-0.08);
    paperRect(g, -112, -24, 224, 48, { fill: this.mode.kind === 'overtime' ? C.navy : theme.accent, radius: 10, lineWidth: 3.5, lift: 5, seed: 8 });
    text(g, step.label, 0, 2, { size: 22, family: 'body', weight: 800, colour: C.white, maxWidth: 200, letterSpacing: 1 });
    g.restore();
    // verb: letters pop in one after another
    const verb = def.meta.verb;
    g.save();
    let size = 124;
    g.font = font(size, 800);
    const full = g.measureText(verb).width;
    if (full > 690) size *= 690 / full;
    g.font = font(size, 800);
    const chars = [...verb];
    const ws = chars.map((c) => g.measureText(c).width);
    let x = -ws.reduce((a, b) => a + b, 0) / 2;
    chars.forEach((ch, i) => {
      const p = rm ? 1 : ease.backOut(phase(t, 0.08 + i * 0.025, 0.2));
      if (p > 0) {
        g.save();
        g.translate(x + ws[i] / 2, 6 - (1 - p) * 30);
        g.scale(p, p);
        g.rotate((((i * 37) % 7) - 3) * 0.012);
        text(g, ch, 0, 0, { size, colour: C.navy, shadow: 6 });
        g.restore();
      }
      x += ws[i];
    });
    g.restore();
    // what to do with your finger
    const verbIn = def.meta.input[0];
    const mode = verbIn === 'drag' ? 'drag' : verbIn === 'hold' || verbIn === 'release' ? 'hold' : 'tap';
    if (t > 0.18) handHint(g, 300, 100, this.app.time, mode, mode === 'drag' ? { x: 360, y: 80 } : undefined);
    const r = 34 * Math.min(2.2, this.mode.ottoScale()) * (step.ottoVersion === 1 ? 1 : step.ottoVersion === 2 ? 1.2 : 1.4);
    drawOtto(g, { x: 336, y: -158 - r * 0.2, radius: r, version: step.ottoVersion, eye: 'happy', t: this.app.time, ground: null, tilt: 0.2 });
    g.restore();
  }

  private drawFaster(g: CanvasRenderingContext2D, t: number, len: number): void {
    const rm = this.app.reducedMotion;
    const inP = rm ? phase(t, 0, 0.1) : ease.elasticOut(phase(t, 0, 0.45));
    const outP = phase(t, len - 0.12, 0.12);
    g.fillStyle = `rgba(27,33,64,${0.5 * (1 - outP)})`;
    g.fillRect(0, 0, W, H);
    drawFasterBanner(g, t, inP, outP, rm);
  }

  private drawStamp(g: CanvasRenderingContext2D, def: MicrogameDef): void {
    const t = this.t, rm = this.app.reducedMotion;
    const inP = rm ? phase(t, 0, 0.12) : ease.backOut(phase(t, 0, 0.26));
    const slamAt = rm ? 0.12 : 0.24;
    g.fillStyle = `rgba(255,247,219,${0.55 * Math.min(1, t * 5)})`;
    g.fillRect(0, 0, W, H);
    // a paper slip behind the stamp so it is legible on any scene
    g.save();
    g.translate(640, 318 - (1 - inP) * (rm ? 0 : 420));
    g.rotate(-0.025);
    g.globalAlpha *= rm ? inP : 1;
    paperRect(g, -380, -128, 760, 256, { fill: C.white, radius: 14, lineWidth: 4, lift: 10, seed: 23 });
    text(g, CHEERS[def.meta.id.length % CHEERS.length], 0, -92, { size: 24, family: 'body', weight: 800, colour: C.greenDeep, letterSpacing: 3 });
    const label = def.meta.stamp.toUpperCase();
    g.font = font(74, 800);
    const size = Math.min(74, 74 * 600 / (g.measureText(label).width + 74 * 0.9));
    stamp(g, 0, 22, label, { size, slam: rm ? (t >= slamAt ? 1 : 0) : phase(t, slamAt, 0.16), rotate: -0.06, sub: 'CONCEPT UNLOCKED', seed: def.meta.id.length });
    g.restore();
    const e = logEntry(def.meta.id);
    const a = phase(t, slamAt + 0.25, 0.25);
    if (a > 0) {
      const lbl = this.newLog ? `★ New in your Incident Log: ${e?.title ?? def.meta.title}` : `In your Incident Log: ${e?.title ?? def.meta.title}`;
      sign(g, 640, 500 + (1 - ease.backOut(a)) * 30, lbl, { size: 24, family: 'body', fill: this.newLog ? C.yellow : C.white, colour: C.navy, alpha: a, rotate: 0.015 });
    }
    this.drawTapHint(g, t, 0.6, this.app.auto ? 0.8 : STAMP);
  }

  private drawCard(g: CanvasRenderingContext2D, def: MicrogameDef): void {
    const t = this.t, rm = this.app.reducedMotion;
    const k = rm ? phase(t, 0, 0.15) : ease.backOut(phase(t, 0, 0.45));
    g.fillStyle = `rgba(27,33,64,${0.48 * Math.min(1, t * 3)})`;
    g.fillRect(0, 0, W, H);
    const cy = 316 + (rm ? 0 : (1 - k) * 560);
    drawTab(g, { x: 140, y: 660 + (rm ? 0 : (1 - k) * 300), size: 96, colour: 'lilac', expression: 'worried', accessory: 'clipboard', arms: 'hold', t: this.app.time, seed: 21, lookAt: { x: 640, y: 300 } });
    g.save();
    if (rm) g.globalAlpha *= k;
    g.translate(640, cy);
    g.rotate(-0.012);
    noteCard(g, 0, 0, 920, 448);
    const left = -400;
    text(g, 'WHAT JUST HAPPENED', left, -160, { size: 38, align: 'left', colour: C.red });
    text(g, def.meta.title, left, -122, { size: 22, align: 'left', family: 'body', weight: 800, colour: C.grey });
    paragraph(g, def.meta.lesson, left, -94, 800, { size: 30, family: 'body', weight: 600, lineHeight: 40, align: 'left', colour: C.navy });
    if (def.meta.contested) stamp(g, 300, -150, 'EXPERTS DISAGREE', { size: 26, rotate: 0.1, slam: rm ? 1 : phase(t, 0.5, 0.15), seed: 4 });
    // footer: log note + do-overs
    const note = this.newLog ? '★ New entry in your Incident Log' : 'Already in your Incident Log';
    text(g, note, left, 86, { size: 20, align: 'left', family: 'body', weight: 800, colour: C.greenDeep });
    if ((this.mode instanceof Story && !this.mode.inAct3) || this.mode instanceof Overtime) {
      const lbl = this.cardLeft === 0 ? 'No do-overs left' : this.cardLeft === 1 ? '1 do-over left' : `${this.cardLeft} do-overs left`;
      text(g, lbl, 400, 86, { size: 20, align: 'right', family: 'body', weight: 800, colour: this.cardLeft ? C.navy : C.red });
    } else if (this.mode instanceof Story && this.mode.inAct3) {
      text(g, 'No do-overs in Act 3', 400, 86, { size: 20, align: 'right', family: 'body', weight: 800, colour: C.red });
    }
    // auto-dismiss countdown (only once this card has been read before)
    if (!this.cardSticky && !this.app.auto) {
      const left2 = 1 - Math.min(1, t / CARD_AUTO);
      g.strokeStyle = 'rgba(27,33,64,0.25)';
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-420, 200);
      g.lineTo(420, 200);
      g.stroke();
      g.strokeStyle = C.navy;
      g.beginPath();
      g.moveTo(-420, 200);
      g.lineTo(-420 + 840 * left2, 200);
      g.stroke();
    }
    g.restore();
    if (k > 0.9) this.cardButtons.draw(g, this.app.time);
    if (this.cardSticky && t > 1.4) text(g, 'Take your time. Tap when you’re ready.', 640, 580, { size: 20, family: 'body', weight: 700, colour: C.white, alpha: 0.75 });
  }

  /** Between games: score tick, act pips, a lost do-over rolling away, "FASTER!". */
  private drawBeat(g: CanvasRenderingContext2D, step: GameStep): void {
    const t = this.t, rm = this.app.reducedMotion, len = this.beatLen;
    const won = this.run?.outcome === 'win';
    const inP = rm ? phase(t, 0, 0.1) : ease.backOut(phase(t, 0, 0.22));
    const outP = rm ? phase(t, len - 0.1, 0.1) : ease.backIn(phase(t, len - 0.16, 0.16));
    g.fillStyle = `rgba(27,33,64,${0.35 * Math.min(inP, 1 - outP)})`;
    g.fillRect(0, 0, W, H);
    // a paper strip across the middle
    g.save();
    g.translate(rm ? 0 : -(1 - inP) * 1400 + outP * 1400, 0);
    if (rm) g.globalAlpha *= Math.min(inP, 1 - outP);
    paperRect(g, -20, 270, W + 40, 170, { fill: C.paper, radius: 0, lineWidth: 5, lift: 8, seed: 31 });
    // Otto reacts
    const hop = won && !rm ? Math.abs(Math.sin(t * 9)) * 16 : 0;
    drawOtto(g, { x: 200, y: 350 - hop, radius: 46, version: step.ottoVersion, eye: won ? 'happy' : 'sad', t: this.app.time, ground: 404, tilt: won ? Math.sin(t * 8) * 0.1 : -0.12 });
    if (this.mode instanceof Overtime) {
      // big score counter ticking up
      const tick = won && t > 0.2;
      const shown = tick ? this.mode.score : this.scoreBefore;
      const pop = tick ? 1 + (rm ? 0 : Math.max(0, 0.35 - (t - 0.2)) * 1.4) : 1;
      text(g, 'CLEARED', 640, 300, { size: 22, family: 'body', weight: 800, colour: C.grey, letterSpacing: 3 });
      g.save();
      g.translate(640, 362);
      g.scale(pop, pop);
      text(g, String(shown), 0, 0, { size: 84, colour: C.navy, shadow: 5 });
      g.restore();
      if (tick && !rm) text(g, '+1', 720, 330 - (t - 0.2) * 60, { size: 40, colour: C.greenDeep, alpha: 1 - phase(t, 0.5, 0.3) });
      text(g, `Best ${Math.max(this.app.progress.data.bestOvertime, this.mode.score)}`, 640, 418, { size: 22, family: 'body', weight: 800, colour: C.grey });
    } else {
      // act progress pips
      const total = Math.max(step.total, this.actResults.length);
      const gap = 86, x0 = 640 - ((total - 1) * gap) / 2;
      text(g, `ACT ${step.act}`, 640, 298, { size: 24, family: 'body', weight: 800, colour: C.grey, letterSpacing: 3 });
      for (let i = 0; i < total; i++) {
        const r = this.actResults[i];
        const isNew = i === this.actResults.length - 1;
        const p = isNew && !rm ? ease.backOut(phase(t, 0.12, 0.3)) : 1;
        const x = x0 + i * gap, y = 362;
        paperRect(g, x - 30, y - 30, 60, 60, { fill: r ? (r === 'win' ? C.mint : C.coral) : C.offWhite, radius: 30, lineWidth: 4, lift: r ? 5 : 1, seed: 40 + i, alpha: r ? 1 : 0.7 });
        if (r && p > 0) {
          g.save();
          g.translate(x, y);
          g.scale(p, p);
          g.strokeStyle = C.navy;
          g.lineWidth = 7;
          g.lineCap = 'round';
          g.lineJoin = 'round';
          g.beginPath();
          if (r === 'win') {
            g.moveTo(-13, 1);
            g.lineTo(-3, 11);
            g.lineTo(15, -11);
          } else {
            g.moveTo(-10, -10);
            g.lineTo(10, 10);
            g.moveTo(10, -10);
            g.lineTo(-10, 10);
          }
          g.stroke();
          g.restore();
        }
      }
      text(g, `Score ${this.mode.score}`, 640, 418, { size: 24, colour: C.navy });
      if (won && !rm && t > 0.12) text(g, '+1', 712, 404 - (t - 0.12) * 50, { size: 34, colour: C.greenDeep, alpha: 1 - phase(t, 0.5, 0.3) });
    }
    g.restore();
    // a lost do-over pops out of the strip and rolls away
    if (this.lostToken >= 0) {
      const n = this.tokensBefore.length;
      const sx = rm ? 0 : -(1 - inP) * 1400 + outP * 1400;
      const bx = (i: number) => 1010 + sx + (i - (n - 1) / 2) * 74;
      text(g, 'DO-OVERS', 1010 + sx, 300, { size: 20, family: 'body', weight: 800, colour: C.grey, letterSpacing: 3 });
      for (let i = 0; i < n; i++) {
        g.save();
        g.translate(bx(i), 352);
        g.scale(1.35, 1.35);
        const st = i === this.lostToken ? 'spent' : this.tokensBefore[i];
        drawTokens(g, [st], { right: 22, y: 0 });
        g.restore();
      }
      const p = phase(t, 0.3, rm ? 0.3 : 0.95);
      if (p < 1) {
        g.save();
        const x0 = bx(this.lostToken);
        if (rm || p <= 0) {
          g.globalAlpha *= 1 - Math.max(0, p);
          g.translate(x0, 352);
        } else {
          // anticipation squash, pop up, then bounce off down-left and away
          g.translate(x0 - p * 330, 352 - Math.sin(Math.min(1, p * 1.6) * Math.PI) * 110 + Math.max(0, p - 0.62) ** 2 * 2400);
          g.rotate(-p * 10);
        }
        const sq = p <= 0 ? 1 - Math.sin(phase(t, 0.12, 0.18) * Math.PI) * 0.25 : 1;
        g.scale(1.35 * (2 - sq), 1.35 * sq);
        drawTokens(g, ['full'], { right: 22, y: 0 });
        g.restore();
      }
      const left = this.mode.tokens().filter((s) => s === 'full').length;
      const msg = left === 0 ? 'Last do-over used!' : left === 1 ? 'One do-over left' : `${left} do-overs left`;
      text(g, msg, 1010 + sx, 410, { size: 24, colour: left === 0 ? C.red : C.navy, alpha: phase(t, 0.5, 0.2) });
    }
    if (this.beatFaster) {
      const ft = t - 0.3;
      if (ft > 0) drawFasterBanner(g, ft, rm ? 1 : ease.elasticOut(phase(ft, 0, 0.45)), outP, rm);
    }
  }

  private drawTapHint(g: CanvasRenderingContext2D, t: number, from: number, total: number): void {
    if (t < from) return;
    const a = phase(t, from, 0.3);
    const x = 1150, y = 650;
    g.save();
    g.globalAlpha *= a;
    g.strokeStyle = 'rgba(27,33,64,0.25)';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(x, y, 20, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = C.navy;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(x, y, 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, t / total));
    g.stroke();
    g.restore();
    text(g, 'Tap to continue', x - 34, y, { size: 22, align: 'right', family: 'body', weight: 800, colour: C.navy, alpha: a * (0.6 + 0.4 * pulse((t * 0.8) % 1)) });
  }

  private drawPause(g: CanvasRenderingContext2D): void {
    const a = Math.min(1, this.pauseT * 6);
    g.fillStyle = `rgba(27,33,64,${0.6 * a})`;
    g.fillRect(0, 0, W, H);
    noteCard(g, 640, 410, 480, 420, { lines: false, rotate: -0.01 });
    text(g, 'PAUSED', 640, 258, { size: 60, colour: C.navy, shadow: 4 });
    this.pauseButtons.draw(g, this.app.time);
    drawOtto(g, { x: 900, y: 230, radius: 40, version: this.step?.ottoVersion ?? 1, eye: 'closed', t: this.app.time, ground: null, tilt: 0.25 });
    text(g, 'z', 950, 180 - (this.app.time * 20) % 30, { size: 30, colour: C.white, alpha: 0.8 });
  }
}

/** "FASTER!" banner with speed lines. */
function drawFasterBanner(g: CanvasRenderingContext2D, t: number, inP: number, outP: number, rm: boolean): void {
  g.save();
  g.globalAlpha *= 1 - outP;
  if (!rm) {
    g.strokeStyle = 'rgba(255,247,219,0.7)';
    g.lineCap = 'round';
    for (let i = 0; i < 9; i++) {
      const y = 200 + i * 40;
      const x = ((t * 2400 + i * 397) % 1700) - 200;
      g.lineWidth = 6 + (i % 3) * 3;
      g.beginPath();
      g.moveTo(W - x, y);
      g.lineTo(W - x + 140 + (i % 4) * 40, y);
      g.stroke();
    }
  }
  g.translate(640, 360);
  g.rotate(-0.06);
  g.scale(inP, inP);
  paperRect(g, -330, -88, 660, 176, { fill: C.yellow, radius: 18, lineWidth: 6, lift: 12, seed: 61 });
  text(g, 'FASTER!', 0, 8, { size: 120, colour: C.red, outline: C.white, outlineWidth: 16, shadow: 6 });
  g.restore();
}
