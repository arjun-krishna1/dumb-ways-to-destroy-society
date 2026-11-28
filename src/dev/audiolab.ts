/**
 * Offline audio lab (dev/test only): renders the jingle and the stings through the real synth
 * voices into an OfflineAudioContext and measures the result, so music changes can be judged
 * with numbers instead of guesses. Driven by playtest/audio.mjs through window.__tuc.audioLab.
 */
import { INSTRUMENTS, type Voice } from '../engine/instruments';
import { SFX, type SfxName } from '../engine/sfx';
import { buildJingle, musicBpm, type MusicVariant, type Note } from '../engine/jingle';

const SR = 44100;

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  let seed = 12345;
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    d[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return b;
}

/** Same bus chain as AudioEngine: bus gain → master 0.8 → compressor → out. */
function chain(ctx: OfflineAudioContext, busGain: number): GainNode {
  const master = ctx.createGain();
  master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  const bus = ctx.createGain();
  bus.gain.value = busGain;
  bus.connect(master);
  return bus;
}

export interface RenderStats {
  seconds: number;
  peak: number;
  rms: number;
  clipped: number;
  /** RMS per bar (music) or per 50 ms (stings). */
  envelope: number[];
  /** Fraction of melody notes whose pitch is detectable in the mix (±60 cents, octave-tolerant). */
  melodyAudible?: number;
  /** Detected pitch (Hz) per melody note onset, for eyeballing. */
  pitches?: number[];
  /** Spectral centroid (Hz), a rough brightness measure. */
  centroid: number;
  /** First/last detected pitch for stings (Hz) — the contour that makes each one distinct. */
  contour?: number[];
}

function stats(data: Float32Array, frames: number): Omit<RenderStats, 'seconds' | 'envelope'> {
  let peak = 0, sum = 0, clipped = 0;
  for (let i = 0; i < data.length; i++) {
    const a = Math.abs(data[i]);
    if (a > peak) peak = a;
    if (a > 0.99) clipped++;
    sum += a * a;
  }
  return { peak, rms: Math.sqrt(sum / data.length), clipped, centroid: centroid(data, frames) };
}

function envelope(data: Float32Array, win: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < data.length; s += win) {
    let sum = 0;
    const e = Math.min(data.length, s + win);
    for (let i = s; i < e; i++) sum += data[i] * data[i];
    out.push(+Math.sqrt(sum / Math.max(1, e - s)).toFixed(4));
  }
  return out;
}

/** Normalised autocorrelation pitch estimate in [minHz, maxHz]. */
function pitchAt(data: Float32Array, start: number, len: number, minHz = 180, maxHz = 2000): number {
  const end = Math.min(data.length, start + len);
  const n = end - start;
  if (n < 512) return 0;
  const minLag = Math.floor(SR / maxHz), maxLag = Math.min(n - 1, Math.floor(SR / minHz));
  const rs: number[] = [];
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0, e1 = 0, e2 = 0;
    for (let i = start; i < end - lag; i++) {
      c += data[i] * data[i + lag];
      e1 += data[i] * data[i];
      e2 += data[i + lag] * data[i + lag];
    }
    const r = c / Math.sqrt(e1 * e2 + 1e-12);
    rs.push(r);
    if (r > best) best = r;
  }
  // the shortest lag that is a local peak within 90% of the best avoids sub-harmonic errors
  let bestLag = 0;
  for (let i = 1; i < rs.length - 1; i++) {
    if (rs[i] >= best * 0.9 && rs[i] >= rs[i - 1] && rs[i] >= rs[i + 1]) {
      bestLag = minLag + i;
      break;
    }
  }
  return best > 0.5 && bestLag ? SR / bestLag : 0;
}

function centroid(data: Float32Array, frames: number): number {
  // a few 2048-sample DFT frames (slow but fine for a dev tool)
  const N = 1024;
  let num = 0, den = 0;
  const hop = Math.max(N, Math.floor(data.length / frames));
  for (let s = 0; s + N < data.length; s += hop) {
    for (let k = 1; k < N / 2; k += 2) {
      let re = 0, im = 0;
      for (let i = 0; i < N; i++) {
        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
        const v = data[s + i] * w;
        const a = (2 * Math.PI * k * i) / N;
        re += v * Math.cos(a);
        im -= v * Math.sin(a);
      }
      const mag = Math.hypot(re, im);
      num += mag * (k * SR) / N;
      den += mag;
    }
  }
  return den ? Math.round(num / den) : 0;
}

function centsOff(f: number, target: number): number {
  if (!f) return 9999;
  let c = 1200 * Math.log2(f / target);
  // octave-tolerant: autocorrelation often locks onto an octave
  c = ((c % 1200) + 1800) % 1200 - 600;
  return Math.abs(c);
}

export async function renderMusic(variant: MusicVariant, tempo = 1, bars = 16, leadOnly = false): Promise<RenderStats> {
  const steps: Note[][] = buildJingle(variant);
  const stepDur = 60 / musicBpm(tempo) / 4;
  const total = Math.min(steps.length, bars * 16);
  const seconds = total * stepDur + 1;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const bus = chain(ctx, 0.36);
  const noise = noiseBuffer(ctx);
  const melody: { t: number; freq: number; dur: number }[] = [];
  for (let s = 0; s < total; s++) {
    const t = 0.05 + s * stepDur;
    for (const n of steps[s]) {
      if (leadOnly && !(n.lead)) continue;
      const v = { ctx, out: bus, noise, t } as unknown as Voice;
      INSTRUMENTS[n.inst](v, n.freq, n.len * stepDur, n.vel ?? 1);
      if (n.lead) melody.push({ t, freq: n.freq, dur: n.len * stepDur });
    }
  }
  const buf = await ctx.startRendering();
  const data = buf.getChannelData(0);
  const barSamples = Math.round(16 * stepDur * SR);
  const pitches: number[] = [];
  let heard = 0;
  for (const m of melody) {
    const start = Math.floor((m.t + Math.min(0.05, m.dur * 0.3)) * SR);
    const f = pitchAt(data, start, Math.min(Math.floor(m.dur * 0.6 * SR), 2048) + 1024);
    pitches.push(Math.round(f));
    if (centsOff(f, m.freq) < 60) heard++;
  }
  return {
    seconds, ...stats(data, 40), envelope: envelope(data, barSamples).slice(0, Math.ceil(total / 16)),
    melodyAudible: melody.length ? +(heard / melody.length).toFixed(3) : 0, pitches,
  };
}

export async function renderSfx(name: SfxName): Promise<RenderStats> {
  const seconds = 2.2;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * SR), SR);
  const bus = chain(ctx, 0.9);
  const v = { ctx, out: bus, noise: noiseBuffer(ctx), t: 0.02 } as unknown as Voice;
  SFX[name](v, { pitch: 1, volume: 1 });
  const buf = await ctx.startRendering();
  const data = buf.getChannelData(0);
  const env = envelope(data, Math.round(0.05 * SR));
  // trim: last window above -50 dB
  let last = 0;
  env.forEach((e, i) => { if (e > 0.003) last = i; });
  const contour: number[] = [];
  for (let t = 0.03; t < (last + 1) * 0.05; t += 0.1) {
    const f = Math.round(pitchAt(data, Math.floor(t * SR), 2048, 120, 2600));
    if (f > 0 && f < 2500) contour.push(f);
  }
  return { seconds: +((last + 1) * 0.05).toFixed(2), ...stats(data, 12), envelope: env.slice(0, last + 1), contour };
}
