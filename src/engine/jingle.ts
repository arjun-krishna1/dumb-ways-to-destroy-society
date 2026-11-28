import type { InstrumentName } from './instruments';

/**
 * "Tabletop", the game's original theme: 16 bars of 16th-note steps in F major.
 *
 *   A (bars 1–8)  the hook: a skipping "da-da-da DAA" figure, stated, answered, sequenced
 *                 down a step and stated again, ending on a half cadence to the tonic.
 *   B (bars 9–16) longer, lower, legato phrases over Dm–Bb–F–C, climbing to a G7 → C7
 *                 turnaround that throws back to the hook.
 *
 * Layers: whistle lead, marimba arpeggios, ukulele chucks, triangle bass, kick / shaker /
 * wood block. Each act changes the arrangement (MusicVariant):
 *   act 0 (title)  light: no kick, softer, melody on whistle
 *   act 1          full band
 *   act 2          up a whole step + glockenspiel countermelody + handclaps
 *   act 3          up another whole step + 16th hats + the lead doubled an octave up
 * Rules the note data obeys (checked in tests/music.test.ts): every lead note on a beat is a
 * tone of the bar's chord, the lead stays within an octave and a sixth, bars 1 and 5 are
 * identical (the hook comes back), and the bass plays the chord root on every downbeat.
 */
export interface Note {
  inst: InstrumentName;
  freq: number;
  len: number;
  vel?: number;
  /** Marks lead-melody notes (for analysis). */
  lead?: boolean;
  /** MIDI number before transposition (for analysis). */
  midi?: number;
}

export interface MusicVariant {
  /** 0 = title/menus, 1–3 = acts (Overtime uses its tier). */
  act: 0 | 1 | 2 | 3;
}

export const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Beats per minute for a game tempo (1 = Act 1). Follows game speed, compressed so Overtime stays musical. */
export function musicBpm(tempo: number): number {
  return 112 * (1 + (tempo - 1) * 0.6);
}

/** [midi, step, length] per bar; F major, F4 = 65. */
export type Phrase = [number, number, number][];

export const MELODY: Phrase[] = [
  // ---- A ----
  [[72, 0, 2], [72, 2, 1], [69, 3, 1], [72, 4, 2], [76, 6, 2], [77, 8, 3], [79, 11, 1], [81, 12, 4]], // F   hook
  [[79, 0, 2], [76, 2, 2], [72, 4, 4], [67, 8, 2], [72, 10, 2], [76, 12, 4]], //                         C   answer
  [[74, 0, 2], [74, 2, 1], [70, 3, 1], [74, 4, 2], [76, 6, 2], [77, 8, 3], [79, 11, 1], [82, 12, 4]], // Bb  hook, down a step
  [[79, 0, 3], [77, 3, 1], [76, 4, 2], [74, 6, 2], [72, 8, 6], [74, 14, 2]], //                        C   breath
  [[72, 0, 2], [72, 2, 1], [69, 3, 1], [72, 4, 2], [76, 6, 2], [77, 8, 3], [79, 11, 1], [81, 12, 4]], // F   hook again
  [[81, 0, 2], [79, 2, 2], [77, 4, 2], [76, 6, 2], [74, 8, 2], [72, 10, 2], [69, 12, 4]], //            Dm7 tumble (D F A C)
  [[74, 0, 2], [77, 2, 2], [82, 4, 2], [81, 6, 2], [79, 8, 2], [76, 10, 2], [72, 12, 2], [74, 14, 2]], // Bb | C
  [[77, 0, 6], [72, 8, 2], [69, 10, 2], [72, 12, 4]], //                                                F   home
  // ---- B ----
  [[69, 0, 4], [74, 4, 2], [72, 6, 2], [69, 8, 6], [65, 14, 2]], //                                    Dm
  [[70, 0, 4], [74, 4, 2], [77, 6, 2], [74, 8, 6], [72, 14, 2]], //                                    Bb
  [[72, 0, 4], [77, 4, 2], [76, 6, 2], [72, 8, 4], [69, 12, 2], [67, 14, 2]], //                       F
  [[67, 0, 6], [64, 8, 2], [67, 10, 2], [72, 12, 4]], //                                               C
  [[74, 0, 2], [77, 2, 2], [81, 4, 2], [79, 6, 2], [77, 8, 6], [76, 14, 2]], //                        Dm
  [[74, 0, 2], [77, 2, 2], [82, 4, 2], [81, 6, 2], [77, 8, 6], [74, 14, 2]], //                        Bb
  [[79, 0, 4], [71, 4, 2], [74, 6, 2], [77, 8, 4], [74, 12, 4]], //                                    G7
  [[76, 0, 4], [79, 4, 4], [82, 8, 2], [79, 10, 2], [76, 12, 2], [74, 14, 2]], //                      C7
];

export interface Chord { root: number; tones: number[] }
const F = { root: 41, tones: [65, 69, 72] };
const C_ = { root: 36, tones: [64, 67, 72] };
const Bb = { root: 34, tones: [62, 65, 70] };
const Dm = { root: 38, tones: [62, 65, 69] };
const Dm7 = { root: 38, tones: [62, 65, 69, 72] };
const G7 = { root: 43, tones: [62, 65, 67, 71] };
const C7 = { root: 36, tones: [64, 67, 70, 72] };

/** Chord per half bar (two entries per bar). */
export const HARMONY: Chord[][] = [
  [F, F], [C_, C_], [Bb, Bb], [C_, C_], [F, F], [Dm7, Dm7], [Bb, C_], [F, F],
  [Dm, Dm], [Bb, Bb], [F, F], [C_, C_], [Dm, Dm], [Bb, Bb], [G7, G7], [C7, C7],
];

export const BARS = MELODY.length;

/** Glockenspiel countermelody (Act 2+): one long chord tone per half bar, high and soft. */
function counter(ch: Chord, half: number): number {
  const t = ch.tones;
  return t[(half + 1) % t.length] + 12;
}

export function buildJingle(variant: MusicVariant = { act: 1 }): Note[][] {
  const act = variant.act;
  const shift = act === 2 ? 2 : act === 3 ? 4 : 0;
  const steps: Note[][] = Array.from({ length: BARS * 16 }, () => []);
  const put = (s: number, n: Note, midi?: number) => {
    if (midi !== undefined) {
      n.midi = midi;
      n.freq = hz(midi + shift);
    }
    steps[s].push(n);
  };
  const light = act === 0;
  for (let bar = 0; bar < BARS; bar++) {
    const base = bar * 16;
    const B = bar >= 8;
    const [h1, h2] = HARMONY[bar];
    const chordAt = (s: number) => (s < 8 ? h1 : h2);
    // lead
    for (const [m, s, l] of MELODY[bar]) {
      put(base + s, { inst: 'whistle', freq: 0, len: l, vel: light ? 1.4 : 1.6, lead: true }, m);
      if (act === 3) put(base + s, { inst: 'marimba', freq: 0, len: Math.min(l, 2), vel: 0.55 }, m + 12);
    }
    // marimba: up-and-over arpeggio in 8ths (A); broken chords in quarters (B)
    if (!B) {
      for (let i = 0; i < 8; i++) {
        const ch = chordAt(i * 2), t = ch.tones;
        const seq = [t[0], t[1], t[2], t[0] + 12, t[2], t[1], t[2], t[0] + 12];
        put(base + i * 2, { inst: 'marimba', freq: 0, len: 2, vel: (i % 4 === 0 ? 0.55 : 0.35) * (light ? 0.8 : 1) }, seq[i] - 12);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const t = chordAt(i * 4).tones;
        put(base + i * 4, { inst: 'marimba', freq: 0, len: 3, vel: 0.5 }, t[i % t.length] - 12);
        put(base + i * 4 + 2, { inst: 'marimba', freq: 0, len: 2, vel: 0.3 }, t[(i + 2) % t.length] - 12);
      }
    }
    // ukulele: off-beat chucks (A); strum on 1, the "and" of 2, and 3 (B)
    const chucks = B ? [0, 6, 8, 14] : [2, 6, 10, 14];
    for (const s of chucks) for (const m of chordAt(s).tones.slice(0, 3)) put(base + s, { inst: 'uke', freq: 0, len: 1, vel: B && s % 8 === 0 ? 0.5 : 0.4 }, m - 12);
    // bass: root on 1, fifth on 3, octave pop and a walking approach into the next bar
    const next = HARMONY[(bar + 1) % BARS][0];
    const r1 = h1.root, r2 = h2.root;
    put(base, { inst: 'bass', freq: 0, len: 3, vel: 1 }, r1);
    put(base + 6, { inst: 'bass', freq: 0, len: 1, vel: 0.55 }, r1 + 12);
    put(base + 8, { inst: 'bass', freq: 0, len: 3, vel: 0.85 }, r2 === r1 ? r1 + 7 : r2);
    const approach = next.root > r2 ? next.root - 1 : next.root + 2;
    put(base + 14, { inst: 'bass', freq: 0, len: 2, vel: 0.7 }, approach);
    // drums
    if (!light) {
      put(base, { inst: 'kick', freq: 0, len: 1, vel: 0.85 });
      put(base + 8, { inst: 'kick', freq: 0, len: 1, vel: 0.65 });
      if (B) put(base + 10, { inst: 'kick', freq: 0, len: 1, vel: 0.45 });
    }
    for (let s = 0; s < 16; s += 2) put(base + s, { inst: 'shaker', freq: 0, len: 1, vel: (s % 4 === 2 ? 1 : 0.5) * (light ? 0.6 : 1) });
    put(base + 4, { inst: 'block', freq: 1100, len: 1, vel: light ? 0.45 : 0.7 });
    put(base + 12, { inst: 'block', freq: 900, len: 1, vel: light ? 0.45 : 0.7 });
    if (act >= 2) {
      put(base + 4, { inst: 'clap', freq: 0, len: 1, vel: 0.7 });
      put(base + 12, { inst: 'clap', freq: 0, len: 1, vel: 0.8 });
      put(base, { inst: 'glock', freq: 0, len: 8, vel: 0.5 }, counter(h1, 0));
      put(base + 8, { inst: 'glock', freq: 0, len: 8, vel: 0.45 }, counter(h2, 1));
    }
    if (act === 3) for (let s = 1; s < 16; s += 2) put(base + s, { inst: 'hat', freq: 0, len: 1, vel: s % 4 === 3 ? 0.7 : 0.4 });
    // the last bar of B lifts into the hook with a little fill
    if (bar === BARS - 1 && !light) {
      put(base + 12, { inst: 'block', freq: 1300, len: 1, vel: 0.6 });
      put(base + 14, { inst: 'block', freq: 1500, len: 1, vel: 0.7 });
      put(base + 15, { inst: 'block', freq: 1700, len: 1, vel: 0.8 });
    }
  }
  return steps;
}

/** Default arrangement (Act 1), kept for older imports. */
export const JINGLE: Note[][] = buildJingle({ act: 1 });
