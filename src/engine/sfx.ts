import { env, filter, gain, noiseSrc, osc, INSTRUMENTS, type Voice } from './instruments';

export type { Voice };

export interface SfxOptions {
  /** Pitch multiplier (1 = normal). Vary it slightly on repeats so sounds don't machine-gun. */
  pitch?: number;
  /** Volume multiplier (1 = normal). */
  volume?: number;
}

type Recipe = (v: Voice, o: Required<SfxOptions>) => void;

const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function at(v: Voice, dt: number): Voice {
  return { ...v, t: v.t + dt };
}

/** A short bandpassed noise burst (paper, snaps, whooshes). */
function noiseBurst(v: Voice, type: BiquadFilterType, f0: number, f1: number, dur: number, peak: number, q = 1): void {
  const t = v.t;
  const f = filter(v, type, f0, q);
  f.frequency.setValueAtTime(f0, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = gain(v, f);
  env(g, t, peak, Math.min(0.02, dur * 0.3), dur);
  noiseSrc(v, t, dur + 0.05, g);
}

function blip(v: Voice, type: OscillatorType, f0: number, f1: number, dur: number, peak: number): void {
  const t = v.t;
  const g = gain(v);
  env(g, t, peak, 0.003, dur);
  const o = osc(v, type, f0, t, t + dur + 0.05, g);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
}

const R: Record<string, Recipe> = {
  // ---- UI ----
  click: (v, o) => blip(v, 'triangle', 1800 * o.pitch, 1200 * o.pitch, 0.04, 0.22 * o.volume),
  tick: (v, o) => blip(v, 'square', 2400 * o.pitch, 2400 * o.pitch, 0.02, 0.06 * o.volume),
  hover: (v, o) => blip(v, 'sine', 1400 * o.pitch, 1500 * o.pitch, 0.03, 0.06 * o.volume),

  // ---- generic interaction ----
  tap: (v, o) => blip(v, 'sine', 900 * o.pitch, 600 * o.pitch, 0.06, 0.25 * o.volume),
  grab: (v, o) => {
    blip(v, 'sine', 500 * o.pitch, 900 * o.pitch, 0.07, 0.2 * o.volume);
    noiseBurst(v, 'bandpass', 3000, 2000, 0.05, 0.08 * o.volume, 2);
  },
  drop: (v, o) => {
    blip(v, 'sine', 300 * o.pitch, 140 * o.pitch, 0.1, 0.25 * o.volume);
    noiseBurst(v, 'lowpass', 1200, 400, 0.08, 0.1 * o.volume);
  },
  pop: (v, o) => blip(v, 'sine', 420 * o.pitch, 1300 * o.pitch, 0.07, 0.3 * o.volume),
  snap: (v, o) => {
    noiseBurst(v, 'highpass', 3000, 5000, 0.04, 0.35 * o.volume);
    blip(v, 'triangle', 1600 * o.pitch, 900 * o.pitch, 0.05, 0.15 * o.volume);
  },
  whoosh: (v, o) => noiseBurst(v, 'bandpass', 400 * o.pitch, 2600 * o.pitch, 0.28, 0.22 * o.volume, 1.5),
  swish: (v, o) => noiseBurst(v, 'bandpass', 2600 * o.pitch, 600 * o.pitch, 0.18, 0.16 * o.volume, 1.5),
  boing: (v, o) => {
    const t = v.t;
    const g = gain(v);
    env(g, t, 0.3 * o.volume, 0.005, 0.45);
    const s = osc(v, 'sine', 180 * o.pitch, t, t + 0.5, g);
    s.frequency.setValueAtTime(180 * o.pitch, t);
    s.frequency.exponentialRampToValueAtTime(420 * o.pitch, t + 0.06);
    s.frequency.exponentialRampToValueAtTime(200 * o.pitch, t + 0.45);
    const lfo = v.ctx.createOscillator();
    lfo.frequency.value = 18;
    const lg = v.ctx.createGain();
    lg.gain.value = 40 * o.pitch;
    lfo.connect(lg).connect(s.frequency);
    lfo.start(t);
    lfo.stop(t + 0.5);
  },
  spring: (v, o) => blip(v, 'triangle', 220 * o.pitch, 880 * o.pitch, 0.18, 0.22 * o.volume),
  thud: (v, o) => {
    blip(v, 'sine', 160 * o.pitch, 50 * o.pitch, 0.18, 0.45 * o.volume);
    noiseBurst(v, 'lowpass', 800, 200, 0.12, 0.15 * o.volume);
  },
  ding: (v, o) => {
    const t = v.t;
    for (const [m, a] of [[1, 0.22], [2.01, 0.08], [3.98, 0.04]] as const) {
      const g = gain(v);
      env(g, t, a * o.volume, 0.002, 0.9 / m);
      osc(v, 'sine', 1320 * o.pitch * m, t, t + 1, g);
    }
  },
  buzz: (v, o) => {
    const lp = filter(v, 'lowpass', 900);
    const g = gain(v, lp);
    env(g, v.t, 0.18 * o.volume, 0.01, 0.22);
    osc(v, 'square', 110 * o.pitch, v.t, v.t + 0.25, g);
    osc(v, 'square', 116 * o.pitch, v.t, v.t + 0.25, g);
  },
  wrong: (v, o) => {
    blip(v, 'triangle', 420 * o.pitch, 300 * o.pitch, 0.1, 0.22 * o.volume);
    blip(at(v, 0.1), 'triangle', 300 * o.pitch, 210 * o.pitch, 0.16, 0.22 * o.volume);
  },
  clink: (v, o) => {
    blip(v, 'sine', 2600 * o.pitch, 2500 * o.pitch, 0.12, 0.14 * o.volume);
    blip(at(v, 0.05), 'sine', 3300 * o.pitch, 3200 * o.pitch, 0.1, 0.1 * o.volume);
  },
  paper: (v, o) => noiseBurst(v, 'bandpass', 2500 * o.pitch, 1500 * o.pitch, 0.12, 0.18 * o.volume, 0.8),
  tape: (v, o) => {
    // a ripping strip: amplitude-wobbled noise
    const t = v.t;
    const f = filter(v, 'bandpass', 1800 * o.pitch, 0.9);
    const g = gain(v, f);
    g.gain.setValueAtTime(0.0001, t);
    for (let i = 0; i < 7; i++) {
      g.gain.linearRampToValueAtTime(0.3 * o.volume, t + i * 0.03 + 0.01);
      g.gain.linearRampToValueAtTime(0.05 * o.volume, t + i * 0.03 + 0.028);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    noiseSrc(v, t, 0.3, g);
  },
  stamp: (v, o) => {
    blip(v, 'sine', 120 * o.pitch, 60 * o.pitch, 0.14, 0.5 * o.volume);
    noiseBurst(v, 'lowpass', 2200, 300, 0.1, 0.3 * o.volume);
  },
  squeak: (v, o) => blip(v, 'sine', 1200 * o.pitch, 2200 * o.pitch, 0.09, 0.16 * o.volume),
  zap: (v, o) => {
    blip(v, 'sawtooth', 1800 * o.pitch, 120 * o.pitch, 0.16, 0.14 * o.volume);
    noiseBurst(v, 'highpass', 4000, 2000, 0.1, 0.12 * o.volume);
  },
  powerdown: (v, o) => {
    const t = v.t;
    const lp = filter(v, 'lowpass', 2400);
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(150, t + 0.8);
    const g = gain(v, lp);
    env(g, t, 0.2 * o.volume, 0.01, 0.85);
    const s = osc(v, 'sawtooth', 620 * o.pitch, t, t + 0.9, g);
    s.frequency.exponentialRampToValueAtTime(70 * o.pitch, t + 0.85);
  },
  powerup: (v, o) => {
    const t = v.t;
    const g = gain(v);
    env(g, t, 0.16 * o.volume, 0.05, 0.5);
    const s = osc(v, 'triangle', 180 * o.pitch, t, t + 0.6, g);
    s.frequency.exponentialRampToValueAtTime(900 * o.pitch, t + 0.5);
  },
  zzz: (v, o) => {
    const t = v.t;
    const g = gain(v);
    env(g, t, 0.12 * o.volume, 0.08, 0.5);
    const s = osc(v, 'triangle', 150 * o.pitch, t, t + 0.6, g);
    s.frequency.linearRampToValueAtTime(110 * o.pitch, t + 0.55);
  },
  alert: (v, o) => {
    blip(v, 'square', 1046 * o.pitch, 1046 * o.pitch, 0.06, 0.08 * o.volume);
    blip(at(v, 0.08), 'square', 1318 * o.pitch, 1318 * o.pitch, 0.08, 0.08 * o.volume);
  },
  alarm: (v, o) => {
    for (let i = 0; i < 4; i++) blip(at(v, i * 0.14), 'square', (i % 2 ? 880 : 660) * o.pitch, (i % 2 ? 880 : 660) * o.pitch, 0.12, 0.1 * o.volume);
  },
  bell: (v, o) => {
    for (let i = 0; i < 6; i++) {
      const g = gain(v);
      env(g, v.t + i * 0.07, 0.12 * o.volume, 0.002, 0.25);
      osc(v, 'sine', 2093 * o.pitch, v.t + i * 0.07, v.t + i * 0.07 + 0.3, g);
      osc(v, 'sine', 2793 * o.pitch, v.t + i * 0.07, v.t + i * 0.07 + 0.3, g);
    }
  },
  laugh: (v, o) => {
    // a little "ha-ha-ha" of falling chirps
    for (let i = 0; i < 4; i++) {
      const p = o.pitch * (1 - i * 0.07);
      const bp = filter(v, 'bandpass', 1100 * p, 3);
      const g = gain(v, bp);
      env(g, v.t + i * 0.11, 0.5 * o.volume, 0.01, 0.07);
      osc(v, 'sawtooth', 330 * p, v.t + i * 0.11, v.t + i * 0.11 + 0.1, g);
    }
  },
  cheer: (v, o) => {
    noiseBurst(v, 'bandpass', 1400, 1800, 0.5, 0.12 * o.volume, 0.8);
    for (let i = 0; i < 5; i++) blip(at(v, 0.04 * i), 'sine', (700 + i * 160) * o.pitch, (900 + i * 200) * o.pitch, 0.12, 0.06 * o.volume);
  },
  gasp: (v, o) => noiseBurst(v, 'bandpass', 900 * o.pitch, 1700 * o.pitch, 0.22, 0.14 * o.volume, 4),
  fuse: (v, o) => noiseBurst(v, 'highpass', 5000, 7000, 0.05, 0.06 * o.volume),
  sparkle: (v, o) => {
    [84, 88, 91, 96].forEach((m, i) => INSTRUMENTS.marimba(at(v, i * 0.05), hz(m) * o.pitch, 0.2, 0.5 * o.volume));
  },
  count: (v, o) => INSTRUMENTS.marimba(v, 880 * o.pitch, 0.2, 0.8 * o.volume),

  // ---- stings ----
  go: (v, o) => {
    INSTRUMENTS.marimba(v, hz(72) * o.pitch, 0.2, o.volume);
    INSTRUMENTS.marimba(at(v, 0.08), hz(79) * o.pitch, 0.3, o.volume);
  },
  win: (v, o) => {
    [72, 76, 79, 84].forEach((m, i) => INSTRUMENTS.marimba(at(v, i * 0.075), hz(m) * o.pitch, 0.3, 1 * o.volume));
    INSTRUMENTS.whistle(at(v, 0.3), hz(88) * o.pitch, 0.12, 0.8 * o.volume);
    INSTRUMENTS.whistle(at(v, 0.42), hz(91) * o.pitch, 0.35, 0.8 * o.volume);
    INSTRUMENTS.uke(at(v, 0.3), hz(60) * o.pitch, 0.3, 0.8 * o.volume);
    INSTRUMENTS.uke(at(v, 0.3), hz(64) * o.pitch, 0.3, 0.8 * o.volume);
    INSTRUMENTS.uke(at(v, 0.3), hz(67) * o.pitch, 0.3, 0.8 * o.volume);
  },
  /** Something new in the log / town: a glockenspiel sparkle up to a held major-seventh chord. */
  unlock: (v, o) => {
    [79, 84, 88, 91].forEach((m, i) => INSTRUMENTS.glock(at(v, i * 0.06), hz(m) * o.pitch, 0.3, 2.6 * o.volume));
    for (const m of [72, 76, 79, 83]) INSTRUMENTS.glock(at(v, 0.26), hz(m + 12) * o.pitch, 0.6, 1.4 * o.volume);
    INSTRUMENTS.marimba(at(v, 0.26), hz(72) * o.pitch, 0.4, 0.45 * o.volume);
  },
  /** Otto upgrade: three rising uke-and-whistle chords (I – IV – V) and a sweep. */
  upgrade: (v, o) => {
    const chords = [[60, 64, 67], [65, 69, 72], [67, 71, 74]];
    chords.forEach((c, i) => {
      for (const m of c) INSTRUMENTS.uke(at(v, i * 0.13), hz(m) * o.pitch, 0.2, 0.9 * o.volume);
      INSTRUMENTS.marimba(at(v, i * 0.13), hz(c[0] - 12) * o.pitch, 0.2, 0.8 * o.volume);
    });
    INSTRUMENTS.whistle(at(v, 0.39), hz(84) * o.pitch, 0.3, 0.9 * o.volume);
    const t = v.t + 0.05;
    const g = gain(v);
    env(g, t, 0.06 * o.volume, 0.15, 0.3);
    const sw = osc(v, 'triangle', 300 * o.pitch, t, t + 0.5, g);
    sw.frequency.exponentialRampToValueAtTime(1400 * o.pitch, t + 0.42);
  },
  /** Tempo up: two quick wood-block hits and a short upward whistle "whip". */
  faster: (v, o) => {
    INSTRUMENTS.block(v, 1300 * o.pitch, 0.05, 1.5 * o.volume);
    INSTRUMENTS.block(at(v, 0.08), 1700 * o.pitch, 0.05, 1.5 * o.volume);
    const t = v.t + 0.16;
    const g = gain(v);
    env(g, t, 0.24 * o.volume, 0.02, 0.2);
    const s = osc(v, 'sine', 700 * o.pitch, t, t + 0.25, g);
    s.frequency.exponentialRampToValueAtTime(2100 * o.pitch, t + 0.18);
  },
  /** A do-over token pops off and rolls away: pop, then three falling ticks. */
  token: (v, o) => {
    blip(v, 'sine', 500 * o.pitch, 1500 * o.pitch, 0.07, 0.42 * o.volume);
    [0, 1, 2].forEach((i) => INSTRUMENTS.block(at(v, 0.12 + i * 0.09 + i * i * 0.02), (1200 - i * 220) * o.pitch, 0.05, (1.4 - i * 0.3) * o.volume));
  },
  /** Good ending: a bright cadence (IV – V – I) with a whistle on top and a cymbal-ish shimmer. */
  fanfare: (v, o) => {
    const seq: [number[], number, number][] = [[[65, 69, 72], 0, 0.22], [[67, 71, 74], 0.22, 0.22], [[72, 76, 79], 0.44, 0.8]];
    for (const [c, dt, len] of seq) {
      for (const m of c) INSTRUMENTS.uke(at(v, dt), hz(m) * o.pitch, len, 0.95 * o.volume);
      INSTRUMENTS.marimba(at(v, dt), hz(c[0] - 12) * o.pitch, len, 0.9 * o.volume);
    }
    INSTRUMENTS.whistle(at(v, 0.0), hz(81) * o.pitch, 0.2, 0.8 * o.volume);
    INSTRUMENTS.whistle(at(v, 0.22), hz(83) * o.pitch, 0.2, 0.8 * o.volume);
    INSTRUMENTS.whistle(at(v, 0.44), hz(84) * o.pitch, 0.7, 0.9 * o.volume);
    noiseBurst(at(v, 0.44), 'highpass', 6000, 9000, 0.7, 0.05 * o.volume);
  },
  whoops: (v, o) => {
    // slide whistle falling, then a soft low boing
    const t = v.t;
    const g = gain(v);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * o.volume, t + 0.04);
    g.gain.setValueAtTime(0.22 * o.volume, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    const s = osc(v, 'sine', 1100 * o.pitch, t, t + 0.72, g);
    s.frequency.setValueAtTime(1100 * o.pitch, t);
    s.frequency.exponentialRampToValueAtTime(1250 * o.pitch, t + 0.08);
    s.frequency.exponentialRampToValueAtTime(260 * o.pitch, t + 0.65);
    const lfo = v.ctx.createOscillator();
    lfo.frequency.value = 6;
    const lg = v.ctx.createGain();
    lg.gain.value = 18;
    lfo.connect(lg).connect(s.frequency);
    lfo.start(t);
    lfo.stop(t + 0.75);
    R.boing(at(v, 0.62), { pitch: 0.55 * o.pitch, volume: 0.8 * o.volume });
  },
};

/**
 * Names microgames can pass to ctx.sfx(). Add new recipes above and they become available
 * everywhere — keep them short (< 0.6 s) and quiet enough to sit under the jingle.
 */
export const SFX_NAMES = [
  'click', 'tick', 'hover', 'tap', 'grab', 'drop', 'pop', 'snap', 'whoosh', 'swish', 'boing', 'spring', 'thud',
  'ding', 'buzz', 'wrong', 'clink', 'paper', 'tape', 'stamp', 'squeak', 'zap', 'powerdown', 'powerup', 'zzz',
  'alert', 'alarm', 'bell', 'laugh', 'cheer', 'gasp', 'fuse', 'sparkle', 'count', 'go', 'win', 'whoops',
  'unlock', 'upgrade', 'faster', 'token', 'fanfare',
] as const;
export type SfxName = (typeof SFX_NAMES)[number];

export const SFX = R as Record<SfxName, Recipe>;
