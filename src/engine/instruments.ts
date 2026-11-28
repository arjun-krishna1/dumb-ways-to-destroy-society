/** Small synth voices shared by the jingle and the sfx kit. */
export interface Voice {
  ctx: AudioContext;
  out: AudioNode;
  noise: AudioBuffer;
  /** Start time (AudioContext seconds). */
  t: number;
}

export type Instrument = (v: Voice, freq: number, dur: number, vel: number) => void;

export function env(g: GainNode, t: number, peak: number, attack: number, decay: number): void {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

export function osc(v: Voice, type: OscillatorType, freq: number, start: number, stop: number, dest: AudioNode): OscillatorNode {
  const o = v.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, start);
  o.connect(dest);
  o.start(start);
  o.stop(stop + 0.05);
  return o;
}

export function gain(v: Voice, dest: AudioNode = v.out): GainNode {
  const g = v.ctx.createGain();
  g.connect(dest);
  return g;
}

export function noiseSrc(v: Voice, start: number, dur: number, dest: AudioNode): AudioBufferSourceNode {
  const s = v.ctx.createBufferSource();
  s.buffer = v.noise;
  s.loop = true;
  s.connect(dest);
  s.start(start, Math.random() * 0.5);
  s.stop(start + dur + 0.05);
  return s;
}

export function filter(v: Voice, type: BiquadFilterType, freq: number, q = 1, dest: AudioNode = v.out): BiquadFilterNode {
  const f = v.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(dest);
  return f;
}

/** Wooden bar: fundamental plus a quickly decaying 4th harmonic. */
const marimba: Instrument = (v, f, dur, vel) => {
  const t = v.t;
  const g = gain(v);
  env(g, t, 0.32 * vel, 0.004, Math.min(0.5, 0.18 + dur));
  osc(v, 'sine', f, t, t + 0.7, g);
  const g2 = gain(v);
  env(g2, t, 0.09 * vel, 0.002, 0.06);
  osc(v, 'sine', f * 4, t, t + 0.12, g2);
};

/** Plucked nylon string: bright saw through a closing low-pass. */
const uke: Instrument = (v, f, _dur, vel) => {
  const t = v.t;
  const lp = filter(v, 'lowpass', 3200, 2);
  lp.frequency.setValueAtTime(3200, t);
  lp.frequency.exponentialRampToValueAtTime(500, t + 0.25);
  const g = gain(v, lp);
  env(g, t, 0.12 * vel, 0.003, 0.32);
  osc(v, 'sawtooth', f, t, t + 0.4, g);
  osc(v, 'triangle', f * 1.003, t, t + 0.4, g);
};

/** Whistle: sine with delayed vibrato and a soft breathy attack. */
const whistle: Instrument = (v, f, dur, vel) => {
  const t = v.t;
  const g = gain(v);
  const len = Math.max(0.08, dur * 0.92);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.17 * vel, t + 0.035);
  g.gain.setValueAtTime(0.17 * vel, t + len - 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  const o = osc(v, 'sine', f * 0.985, t, t + len, g);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
  const lfo = v.ctx.createOscillator();
  lfo.frequency.value = 5.6;
  const lg = v.ctx.createGain();
  lg.gain.setValueAtTime(0, t);
  lg.gain.linearRampToValueAtTime(f * 0.012, t + Math.min(0.2, len));
  lfo.connect(lg).connect(o.frequency);
  lfo.start(t);
  lfo.stop(t + len + 0.05);
};

/** Plucked bass: triangle body plus a quiet 2nd/3rd harmonic so it still reads on phone speakers. */
const bass: Instrument = (v, f, dur, vel) => {
  const t = v.t;
  const g = gain(v);
  env(g, t, 0.3 * vel, 0.006, Math.min(0.35, dur + 0.05));
  osc(v, 'triangle', f, t, t + 0.45, g);
  const h = gain(v);
  env(h, t, 0.07 * vel, 0.004, Math.min(0.18, dur));
  osc(v, 'sine', f * 2, t, t + 0.25, h);
  osc(v, 'sine', f * 3, t, t + 0.2, h);
};

/** Glockenspiel: bright sine partials with a long ring. */
const glock: Instrument = (v, f, dur, vel) => {
  const t = v.t;
  for (const [m, a, d] of [[1, 0.08, 1.2], [2.76, 0.025, 0.4], [5.4, 0.012, 0.2]] as const) {
    const g = gain(v);
    env(g, t, a * vel, 0.002, Math.min(d, 0.3 + dur));
    osc(v, 'sine', f * m, t, t + Math.min(d, 0.3 + dur) + 0.05, g);
  }
};

/** Handclap: three quick bandpassed noise slaps. */
const clap: Instrument = (v, _f, _dur, vel) => {
  const t = v.t;
  const bp = filter(v, 'bandpass', 1500, 1.2);
  const g = gain(v, bp);
  g.gain.setValueAtTime(0.0001, t);
  for (let i = 0; i < 3; i++) {
    g.gain.linearRampToValueAtTime(0.32 * vel, t + i * 0.011 + 0.002);
    g.gain.linearRampToValueAtTime(0.04 * vel, t + i * 0.011 + 0.009);
  }
  g.gain.linearRampToValueAtTime(0.2 * vel, t + 0.036);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  noiseSrc(v, t, 0.16, g);
};

/** Closed hi-hat tick. */
const hat: Instrument = (v, _f, _dur, vel) => {
  const t = v.t;
  const hp = filter(v, 'highpass', 8000, 0.8);
  const g = gain(v, hp);
  env(g, t, 0.06 * vel, 0.001, 0.03);
  noiseSrc(v, t, 0.05, g);
};

const shaker: Instrument = (v, _f, _dur, vel) => {
  const t = v.t;
  const hp = filter(v, 'highpass', 6500, 0.7);
  const g = gain(v, hp);
  env(g, t, 0.09 * vel, 0.004, 0.05);
  noiseSrc(v, t, 0.08, g);
};

const block: Instrument = (v, f, _dur, vel) => {
  const t = v.t;
  const g = gain(v);
  env(g, t, 0.16 * vel, 0.001, 0.05);
  const o = osc(v, 'sine', f, t, t + 0.08, g);
  o.frequency.exponentialRampToValueAtTime(f * 0.7, t + 0.05);
};

const kick: Instrument = (v, _f, _dur, vel) => {
  const t = v.t;
  const g = gain(v);
  env(g, t, 0.35 * vel, 0.002, 0.16);
  const o = osc(v, 'sine', 140, t, t + 0.2, g);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
};

export const INSTRUMENTS = { marimba, uke, whistle, bass, shaker, block, kick, glock, clap, hat } satisfies Record<string, Instrument>;
export type InstrumentName = keyof typeof INSTRUMENTS;
