/**
 * All audio is synthesised with WebAudio: no files. The context is created lazily on the first
 * user gesture (browsers block audio before that), and every call is a safe no-op until then.
 */
import { SFX, type SfxName, type SfxOptions, type Voice } from './sfx';
import { buildJingle, musicBpm, type MusicVariant, type Note } from './jingle';
import { INSTRUMENTS as SFX_INSTRUMENTS } from './instruments';

export type { SfxName, SfxOptions };

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private _muted = false;
  private musicOn = false;
  private tempo = 1;
  private musicLevel = 1;
  private step = 0;
  private nextTime = 0;
  private timer: number | null = null;
  private act: MusicVariant['act'] = 1;
  private pendingAct: MusicVariant['act'] | null = null;
  private scores = new Map<number, Note[][]>();
  private hidden = false;
  /** Names of sfx played (ring buffer) — handy for tests and the debug overlay. */
  readonly recent: string[] = [];

  constructor(muted: boolean) {
    this._muted = muted;
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running';
  }

  get muted(): boolean {
    return this._muted;
  }

  /** Call from a user gesture handler. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
        this.master = this.ctx.createGain();
        this.master.gain.value = this._muted ? 0 : 0.8;
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        this.master.connect(comp).connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.36;
        this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = 0.9;
        this.sfxBus.connect(this.master);
        this.noise = makeNoise(this.ctx);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  setMuted(m: boolean): void {
    this._muted = m;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  private voice(): Voice | null {
    if (!this.ctx || !this.sfxBus || !this.noise || this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.sfxBus, noise: this.noise, t: this.ctx.currentTime + 0.005 };
  }

  sfx(name: SfxName, opts: SfxOptions = {}): void {
    this.recent.push(name);
    if (this.recent.length > 40) this.recent.shift();
    const v = this.voice();
    if (!v) return;
    const recipe = SFX[name];
    if (!recipe) return;
    try {
      recipe(v, { pitch: 1, volume: 1, ...opts });
    } catch {
      /* never let audio break the game */
    }
  }

  /** Win sting: rising marimba arpeggio with a whistle flourish. */
  win(): void {
    this.sfx('win');
  }

  /** Lose: a slide-whistle "whoops". */
  lose(): void {
    this.sfx('whoops');
  }

  click(): void {
    this.sfx('click');
  }

  // ----- music -----

  /** Start (or keep) the jingle. tempo 1 = Act 1 speed; it follows game speed. */
  startMusic(tempo = 1, act?: MusicVariant['act']): void {
    this.setTempo(tempo);
    if (act !== undefined) this.setAct(act);
    if (this.musicOn) return;
    this.musicOn = true;
    if (!this.ctx) return;
    this.step = 0;
    if (this.pendingAct !== null) {
      this.act = this.pendingAct;
      this.pendingAct = null;
    }
    this.nextTime = this.ctx.currentTime + 0.08;
    this.schedule();
  }

  stopMusic(): void {
    this.musicOn = false;
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
  }

  get playing(): boolean {
    return this.musicOn;
  }

  setTempo(tempo: number): void {
    this.tempo = Math.max(0.6, Math.min(2.6, tempo));
  }

  /**
   * Arrangement per act (0 = menus): key up a step and an extra layer each act. The change
   * lands on the next bar line so the groove never stumbles.
   */
  setAct(act: MusicVariant['act']): void {
    if (act === this.act && this.pendingAct === null) return;
    if (!this.musicOn || !this.ctx) {
      this.act = act;
      this.pendingAct = null;
      return;
    }
    this.pendingAct = act;
  }

  private score(act: MusicVariant['act']): Note[][] {
    let s = this.scores.get(act);
    if (!s) {
      s = buildJingle({ act });
      this.scores.set(act, s);
    }
    return s;
  }

  /** 0..1 music level, e.g. duck under cards. */
  setMusicLevel(level: number): void {
    this.musicLevel = level;
    if (this.ctx && this.musicBus) this.musicBus.gain.setTargetAtTime(0.36 * level, this.ctx.currentTime, 0.12);
  }

  /** Resume scheduling after unlock if music was requested before the first gesture. */
  kick(): void {
    if (this.musicOn && this.ctx && this.timer === null && !this.hidden) {
      this.step = 0;
      this.nextTime = this.ctx.currentTime + 0.08;
      this.schedule();
    }
  }

  /**
   * Tab hidden: stop scheduling and suspend the context so nothing piles up. On return the
   * music restarts from the next bar line, slightly in the future, so there is no burst of
   * stale notes and no click.
   */
  setHidden(hidden: boolean): void {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    const ctx = this.ctx;
    if (hidden) {
      if (this.timer !== null) window.clearTimeout(this.timer);
      this.timer = null;
      if (ctx && this.master) {
        try {
          this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
          void ctx.suspend();
        } catch {
          /* ignore */
        }
      }
      return;
    }
    if (!ctx || !this.master) return;
    const master = this.master;
    void ctx.resume().then(() => {
      if (this.hidden) return;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setValueAtTime(0, ctx.currentTime);
      master.gain.setTargetAtTime(this._muted ? 0 : 0.8, ctx.currentTime + 0.05, 0.08);
      if (this.musicOn && this.timer === null) {
        this.step = Math.ceil(this.step / 16) * 16;
        this.nextTime = ctx.currentTime + 0.12;
        this.schedule();
      }
    }, () => {});
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicOn || !this.musicBus || !this.noise || this.hidden) {
      this.timer = null;
      return;
    }
    const stepDur = 60 / musicBpm(this.tempo) / 4; // 16th notes
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.14) {
      if (this.pendingAct !== null && this.step % 16 === 0) {
        this.act = this.pendingAct;
        this.pendingAct = null;
      }
      const score = this.score(this.act);
      const notes = score[this.step % score.length];
      for (const n of notes) this.playNote(n, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step++;
    }
    this.timer = window.setTimeout(() => this.schedule(), 30);
  }

  private playNote(n: Note, t: number, stepDur: number): void {
    const v: Voice = { ctx: this.ctx!, out: this.musicBus!, noise: this.noise!, t };
    const dur = n.len * stepDur;
    try {
      SFX_INSTRUMENTS[n.inst](v, n.freq, dur, n.vel ?? 1);
    } catch {
      /* ignore */
    }
  }

  get debugInfo(): string {
    return `${this.ctx ? this.ctx.state : 'locked'}${this._muted ? ' muted' : ''} bpm ${Math.round(musicBpm(this.tempo))} act ${this.act} lvl ${this.musicLevel.toFixed(2)}`;
  }
}


function makeNoise(ctx: AudioContext): AudioBuffer {
  const len = ctx.sampleRate;
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return b;
}
