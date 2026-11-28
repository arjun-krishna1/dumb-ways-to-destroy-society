/**
 * The run loop: prompt card → microgame → gag → concept stamp (win) / lesson card (loss) → next.
 * Mode logic (story / overtime / single) lives in modes.ts; this scene only presents it.
 */
import type { InputEvent, KeyName, RawType } from '../engine/input';
import { Particles } from '../engine/particles';
import { Rng } from '../engine/rng';
import type { Scene } from '../engine/scene';
import {
  C, H, W, THEMES, actTheme, sign, drawBackdrop, drawHud, drawOtto, drawTab, ease, noteCard, paragraph, phase, pulse, stamp, text,
} from '../kit';
import { MicrogameRun } from '../microgames/harness';
import { getGame } from '../microgames/registry';
import type { MicrogameDef } from '../microgames/types';
import type { App } from './app';
import { InterstitialScene, Act3RuleScene } from './interstitial';
import { EndingScene } from './ending';
import { ResultsScene } from './results';
import type { GameStep, RunMode } from './modes';
import { Story, Overtime } from './modes';

type Phase = 'prompt' | 'play' | 'stamp' | 'card';

const PROMPT = 0.9;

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

  constructor(private app: App, readonly mode: RunMode) {}

  get bar(): string {
    return THEMES[actTheme(this.step?.act ?? 1)].bar;
  }

  private leaving = false;

  enter(): void {
    // first entry, and every return from an interstitial / Act 3 rule, moves the run on
    this.leaving = false;
    this.advance();
  }

  exit(): void {
    this.app.audio.setMusicLevel(1);
  }

  private advance(): void {
    const s = this.mode.next();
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
    this.step = step;
    this.def = def;
    this.newLog = false;
    this.lastTick = 99;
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
        this.app.audio.setMusicLevel(0.55);
      },
    });
    this.phase = 'prompt';
    this.t = 0;
    this.app.audio.startMusic(step.tempo);
    this.app.audio.setTempo(step.tempo);
    this.app.audio.setMusicLevel(0.8);
    this.app.audio.sfx('whoosh', { volume: 0.6 });
    this.app.log(`prompt:${step.id}:t${step.tier}`);
  }

  private continue(): void {
    if (this.leaving) return;
    this.app.audio.click();
    this.advance();
  }

  update(dt: number): void {
    if (this.leaving) return;
    this.t += dt;
    this.ui.update(dt);
    const run = this.run;
    if (!run) return;
    const auto = this.app.auto !== null;
    if (this.phase === 'prompt') {
      if (this.t >= PROMPT) {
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
        } else {
          this.phase = 'card';
          this.cardLeft = this.mode.tokens().filter((s) => s === 'full').length;
          this.app.audio.setMusicLevel(0.3);
        }
      }
      return;
    }
    // keep particles from the gag alive under the overlay
    run.fx.update(dt);
    if (this.phase === 'stamp') {
      if (this.t >= 0.18 && this.t - dt < 0.18) {
        this.app.audio.sfx('stamp');
        this.ui.confetti(640, 300, { count: 30, power: 520 });
      }
      if (this.t >= (auto ? 0.8 : 1.25)) this.continue();
    } else if (this.phase === 'card') {
      if (auto && this.t >= 0.8) this.continue();
    }
  }

  raw(type: RawType, x: number, y: number): boolean {
    if (this.phase === 'play' && this.run && this.run.phase === 'play') {
      this.run.pointer(type, x, y);
      return true;
    }
    return false;
  }

  input(e: InputEvent): void {
    if (e.type !== 'tap' && e.type !== 'up') return;
    if (this.phase === 'stamp' && this.t > 0.4) this.continue();
    else if (this.phase === 'card' && this.t > 0.7) this.continue();
  }

  key(k: KeyName): void {
    if (this.phase === 'play' && this.run) {
      this.run.key(k);
      return;
    }
    if (k === 'back') {
      this.app.toTitle();
      return;
    }
    if (k === 'primary') {
      if (this.phase === 'stamp' && this.t > 0.3) this.continue();
      else if (this.phase === 'card' && this.t > 0.5) this.continue();
    }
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
      seed: this.step?.seed ?? 0, score: this.mode.score,
    };
  }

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

    const tokens = this.mode.tokens();
    const remaining = this.phase === 'prompt' ? 1 : run.phase === 'play' ? run.ctx.timeLeft / run.duration : Math.max(0, (run.duration - run.time) / run.duration);
    drawHud(g, {
      verb: def.meta.verb,
      verbPop: this.phase === 'prompt' ? ease.backOut(phase(this.t, PROMPT - 0.2, 0.2)) : 1,
      tokens,
      remaining,
      burning: this.phase === 'play' && run.phase === 'play',
      t: this.app.time,
      label: this.mode.kind === 'overtime' ? String(this.mode.score) : undefined,
    });

    if (this.phase === 'prompt') this.drawPrompt(g, step, def);
    else if (this.phase === 'stamp') this.drawStamp(g, def);
    else if (this.phase === 'card') this.drawCard(g, def);
    this.ui.draw(g);
  }

  private drawPrompt(g: CanvasRenderingContext2D, step: GameStep, def: MicrogameDef): void {
    const t = this.t;
    const inP = ease.backOut(phase(t, 0, 0.28));
    const outP = ease.backIn(phase(t, PROMPT - 0.16, 0.16));
    g.fillStyle = `rgba(27,33,64,${0.45 * (1 - outP)})`;
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(640, 360 - outP * 560);
    g.rotate(-0.03 + (1 - inP) * 0.2);
    g.scale(0.4 + 0.6 * inP, 0.4 + 0.6 * inP);
    noteCard(g, 0, 0, 760, 300, { lines: false });
    text(g, step.label, 0, -96, { size: 26, family: 'body', weight: 800, colour: C.grey, letterSpacing: 2 });
    text(g, def.meta.verb, 0, 22, { size: 118, colour: C.navy, maxWidth: 680, shadow: 6 });
    const r = 34 * Math.min(2.2, this.mode.ottoScale()) * (step.ottoVersion === 1 ? 1 : step.ottoVersion === 2 ? 1.2 : 1.4);
    drawOtto(g, { x: 340, y: -150 - r * 0.2, radius: r, version: step.ottoVersion, eye: 'happy', t: this.app.time, ground: null, tilt: 0.2 });
    g.restore();
  }

  private drawStamp(g: CanvasRenderingContext2D, def: MicrogameDef): void {
    const t = this.t;
    g.fillStyle = `rgba(255,247,219,${0.35 * Math.min(1, t * 4)})`;
    g.fillRect(0, 0, W, H);
    stamp(g, 640, 330, def.meta.stamp.toUpperCase(), { size: 76, slam: phase(t, 0, 0.18), rotate: -0.09, sub: 'CONCEPT UNLOCKED', seed: def.meta.id.length });
    if (this.newLog) sign(g, 640, 486, '+ New Incident Log entry', { size: 24, family: 'body', fill: C.white, colour: C.greenDeep, alpha: phase(t, 0.3, 0.2), rotate: 0.02 });
  }

  private drawCard(g: CanvasRenderingContext2D, def: MicrogameDef): void {
    const t = this.t;
    const k = ease.backOut(phase(t, 0, 0.45));
    g.fillStyle = `rgba(27,33,64,${0.42 * Math.min(1, t * 3)})`;
    g.fillRect(0, 0, W, H);
    const cy = 360 + (1 - k) * 520;
    drawTab(g, { x: 168, y: 640 + (1 - k) * 300, size: 92, colour: 'lilac', expression: 'worried', accessory: 'clipboard', arms: 'hold', t: this.app.time, seed: 21, lookAt: { x: 640, y: 300 } });
    g.save();
    g.translate(640, cy);
    g.rotate(-0.012);
    noteCard(g, 0, 0, 900, 380);
    const left = -390;
    text(g, def.meta.contested ? 'EXPERTS DISAGREE' : 'WHAT JUST HAPPENED', left, -140, { size: 36, align: 'left', colour: C.red });
    text(g, def.meta.title, left, -100, { size: 22, align: 'left', family: 'body', weight: 800, colour: C.grey });
    paragraph(g, def.meta.lesson, left, -68, 780, { size: 31, family: 'body', weight: 600, lineHeight: 42, align: 'left', colour: C.navy });
    const note = this.newLog ? '+ New entry in your Incident Log' : 'In your Incident Log';
    text(g, note, left, 150, { size: 22, align: 'left', family: 'body', weight: 800, colour: C.greenDeep });
    if (this.mode instanceof Story && !this.mode.inAct3) {
      text(g, `Do-overs left: ${this.cardLeft}`, 120, 150, { size: 22, family: 'body', weight: 800, colour: C.navy });
    } else if (this.mode instanceof Overtime) {
      text(g, `Do-overs left: ${this.cardLeft}`, 120, 150, { size: 22, family: 'body', weight: 800, colour: C.navy });
    }
    if (t > 0.7) text(g, 'Tap to continue ›', 330, 150, { size: 26, colour: C.navy, alpha: 0.55 + 0.45 * pulse((t * 0.8) % 1) });
    g.restore();
  }
}
