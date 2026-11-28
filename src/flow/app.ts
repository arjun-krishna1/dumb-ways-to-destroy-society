/**
 * The app: owns the stage, loop, input, audio, save data and scenes, and routes dev hashes.
 */
import { AudioEngine } from '../engine/audio';
import { sprites } from '../engine/assets';
import { DomInput, Gestures, type KeyName } from '../engine/input';
import { Loop } from '../engine/loop';
import { SceneManager, type Scene } from '../engine/scene';
import { Stage } from '../engine/stage';
import { Store } from '../engine/storage';
import { setBackdropResolution } from '../kit/backdrop';
import { C } from '../kit/palette';
import { MICROGAMES, getGame } from '../microgames/registry';
import type { Outcome, Tier, ActNumber } from '../microgames/types';
import { DebugOverlay } from '../dev/debug';
import { parseHash } from '../dev/hash';
import { Overtime, Single, Story, type GameInfo } from './modes';
import { Progress, type MotionSetting } from './save';
import { TitleScene } from './title';
import { RunScene } from './run';
import { LogScene } from './log';
import { TownScene } from './town';
import { EndingScene, ClosingScene } from './ending';
import { DomOverlay } from './overlay';
import { drawRotateHint } from './rotate';

export type AutoPolicy = Outcome | Outcome[] | null;

export class App {
  readonly stage: Stage;
  readonly store = new Store();
  readonly progress: Progress;
  readonly audio: AudioEngine;
  readonly scenes: SceneManager;
  readonly input: DomInput;
  readonly loop: Loop;
  private gestures: Gestures;
  private debug = new DebugOverlay(this);
  time = 0;
  unboxed = false;
  /** Test/autoplay: bots play every microgame and cards/interstitials advance by themselves. */
  auto: AutoPolicy = null;
  private autoQueue: Outcome[] = [];
  /** History of resolved rounds (tests read this through window.__tuc). */
  readonly results: { id: string; tier: Tier; outcome: Outcome; cause: string }[] = [];
  readonly events: string[] = [];
  private mql: MediaQueryList | null = null;
  readonly overlay: DomOverlay;
  /** Seconds since the stage last became portrait-letterboxed (for the rotate hint). */
  private tallFor = 0;
  hidden = false;

  constructor(host: HTMLElement) {
    this.stage = new Stage(host);
    this.progress = new Progress(this.store);
    this.audio = new AudioEngine(this.progress.data.muted);
    this.scenes = new SceneManager(() => this.reducedMotion);
    this.input = new DomInput(this.stage.canvas, (x, y) => this.stage.toLogical(x, y));
    this.input.onFirstGesture = () => {
      this.audio.unlock();
      this.audio.kick();
    };
    this.gestures = new Gestures((e) => this.scenes.current?.input?.(e));
    this.overlay = new DomOverlay(host, this.stage);
    document.addEventListener('visibilitychange', () => this.setHidden(document.hidden));
    window.addEventListener('pagehide', () => this.setHidden(true));
    window.addEventListener('pageshow', () => this.setHidden(document.hidden));
    try {
      this.mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    } catch {
      this.mql = null;
    }
    this.loop = new Loop((dt) => this.update(dt), (a) => this.draw(a));
  }

  get games(): GameInfo[] {
    return MICROGAMES.map((g) => ({ id: g.meta.id, act: g.meta.act }));
  }

  get reducedMotion(): boolean {
    const m: MotionSetting = this.progress.data.motion;
    if (m === 'reduced') return true;
    if (m === 'full') return false;
    return !!this.mql?.matches;
  }

  /** Tab hidden/shown: suspend audio cleanly and let timed scenes pause themselves. */
  setHidden(h: boolean): void {
    if (h === this.hidden) return;
    this.hidden = h;
    this.audio.setHidden(h);
    if (h) this.scenes.current?.pause?.();
    this.log(h ? 'hidden' : 'visible');
  }

  log(ev: string): void {
    this.events.push(ev);
    if (this.events.length > 300) this.events.shift();
  }

  start(): void {
    this.route(location.hash);
    window.addEventListener('hashchange', () => this.route(location.hash));
    this.loop.start();
  }

  route(hash: string): void {
    const r = parseHash(hash);
    this.log('route:' + r.kind);
    switch (r.kind) {
      case 'single': {
        if (getGame(r.id)) this.startSingle(r.id, r.tier);
        else this.toTitle();
        break;
      }
      case 'story': this.startStory(r.act); break;
      case 'overtime': this.startOvertime(); break;
      case 'ending': this.go(new EndingScene(this, r.which, null)); break;
      case 'closing': this.go(new ClosingScene(this)); break;
      case 'log': this.go(new LogScene(this)); break;
      case 'town': this.go(new TownScene(this)); break;
      default: this.toTitle();
    }
  }

  go(scene: Scene, instant = false): void {
    this.log('scene:' + scene.name);
    this.scenes.go(scene, instant);
  }

  toTitle(): void {
    this.go(new TitleScene(this));
  }

  startStory(act: ActNumber = 1): void {
    const story = new Story(this.games, this.seed(), { startAct: act });
    if (act === 1) this.progress.unlockLog('act1');
    this.go(new RunScene(this, story));
  }

  startOvertime(): void {
    this.go(new RunScene(this, new Overtime(this.games.length ? this.games : [], this.seed())));
  }

  startSingle(id: string, tier: Tier): void {
    this.go(new RunScene(this, new Single(id, tier, this.seed())));
  }

  seed(): number {
    return (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
  }

  /** Next bot outcome under autoplay, or null when a human is playing. */
  nextAutoOutcome(): Outcome | null {
    if (!this.auto) return null;
    if (typeof this.auto === 'string') return this.auto;
    return this.autoQueue.shift() ?? 'win';
  }

  setAuto(p: AutoPolicy): void {
    this.auto = p;
    this.autoQueue = Array.isArray(p) ? p.slice() : [];
  }

  toggleMute(): void {
    const m = !this.audio.muted;
    this.audio.setMuted(m);
    this.progress.set('muted', m);
  }

  cycleMotion(): void {
    const order: MotionSetting[] = ['auto', 'reduced', 'full'];
    const cur = order.indexOf(this.progress.data.motion);
    this.progress.set('motion', order[(cur + 1) % order.length]);
  }

  /** Dispatch a real DOM pointer event at a stage position (used by bots). */
  dispatchPointer(type: 'down' | 'move' | 'up', x: number, y: number): void {
    const p = this.stage.toClient(x, y);
    const name = type === 'down' ? 'pointerdown' : type === 'move' ? 'pointermove' : 'pointerup';
    const ev = new PointerEvent(name, {
      bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'touch', isPrimary: true,
      button: type === 'move' ? -1 : 0, buttons: type === 'up' ? 0 : 1,
    });
    this.stage.canvas.dispatchEvent(ev);
  }

  private update(dt: number): void {
    this.time += dt;
    const scene = this.scenes.current;
    for (const r of this.input.pointerQueue.splice(0)) {
      if (this.scenes.transitioning) continue;
      if (scene?.raw?.(r.type, r.x, r.y)) continue;
      this.gestures.feed(r.type, r.x, r.y, r.fromKey);
    }
    this.gestures.update(dt);
    for (const k of this.input.keyQueue.splice(0)) this.key(k);
    const wheel = this.input.wheelQueue.splice(0).reduce((a, b) => a + b, 0);
    if (wheel && !this.scenes.transitioning) this.scenes.current?.wheel?.(wheel / Math.max(0.2, this.stage.scale));
    this.scenes.update(dt);
    this.tallFor = this.stage.tallBars ? this.tallFor + dt : 0;
  }

  private key(k: KeyName): void {
    if (k === 'debug') {
      this.debug.toggle();
      return;
    }
    if (k === 'mute') {
      this.toggleMute();
      return;
    }
    if (k.startsWith('debug')) {
      if (this.debug.open) this.debug.key(k);
      return;
    }
    if (this.scenes.transitioning) return;
    this.scenes.current?.key?.(k);
  }

  private draw(alpha: number): void {
    setBackdropResolution(this.stage.scale * this.stage.dpr);
    const g = this.stage.begin(C.navy);
    this.scenes.draw(g, alpha);
    this.debug.draw(g);
    this.stage.end();
    if (this.stage.tallBars) drawRotateHint(this.stage, this.tallFor, this.reducedMotion);
    this.overlay.sync(this.scenes.transitioning ? null : this.scenes.current);
  }

  get spriteCount(): number {
    return sprites.loaded;
  }
}
