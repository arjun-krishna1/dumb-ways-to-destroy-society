import type { InstrumentName } from './instruments';

/** The original "Tabletop" jingle: 8 bars of 16th-note steps, I–vi–IV–V in F, looping. */
export interface Note { inst: InstrumentName; freq: number; len: number; vel?: number }

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// [midi, startStep, lengthInSteps] per bar
const MELODY: [number, number, number][][] = [
  [[69, 0, 2], [72, 2, 2], [77, 4, 3], [76, 7, 1], [74, 8, 2], [72, 10, 2], [69, 12, 4]],
  [[74, 0, 2], [72, 2, 1], [69, 3, 1], [65, 4, 2], [69, 6, 2], [74, 8, 6]],
  [[70, 0, 2], [74, 2, 2], [77, 4, 2], [74, 6, 2], [72, 8, 2], [70, 10, 2], [69, 12, 2], [67, 14, 2]],
  [[67, 0, 2], [69, 2, 2], [72, 4, 2], [76, 6, 2], [79, 8, 6]],
  [[81, 0, 3], [79, 3, 1], [77, 4, 2], [72, 6, 2], [69, 8, 2], [72, 10, 2], [77, 12, 4]],
  [[76, 0, 2], [74, 2, 2], [69, 4, 4], [65, 8, 2], [67, 10, 2], [69, 12, 4]],
  [[70, 0, 3], [69, 3, 1], [67, 4, 2], [70, 6, 2], [74, 8, 2], [77, 10, 2], [76, 12, 2], [74, 14, 2]],
  [[72, 0, 2], [76, 2, 2], [79, 4, 2], [76, 6, 2], [77, 8, 6]],
];

const CHORDS: { root: number; tones: number[] }[] = [
  { root: 41, tones: [65, 69, 72] }, // F
  { root: 38, tones: [62, 65, 69] }, // Dm
  { root: 34, tones: [62, 65, 70] }, // Bb
  { root: 36, tones: [64, 67, 72] }, // C
];

function build(): Note[][] {
  const steps: Note[][] = Array.from({ length: 128 }, () => []);
  for (let bar = 0; bar < 8; bar++) {
    const base = bar * 16;
    const ch = CHORDS[bar % 4];
    for (const [m, s, l] of MELODY[bar]) steps[base + s].push({ inst: 'whistle', freq: hz(m), len: l, vel: 1 });
    // marimba arpeggio in 8ths, up-and-over pattern
    const arp = [ch.tones[0], ch.tones[1], ch.tones[2], ch.tones[0] + 12, ch.tones[2], ch.tones[1], ch.tones[2], ch.tones[0] + 12];
    arp.forEach((m, i) => steps[base + i * 2].push({ inst: 'marimba', freq: hz(m - 12), len: 2, vel: i % 4 === 0 ? 0.9 : 0.6 }));
    // ukulele chucks on the off-beats
    for (const s of [2, 6, 10, 14]) for (const m of ch.tones) steps[base + s].push({ inst: 'uke', freq: hz(m - 12), len: 1, vel: 0.7 });
    steps[base].push({ inst: 'bass', freq: hz(ch.root), len: 4 });
    steps[base + 8].push({ inst: 'bass', freq: hz(ch.root + 7), len: 3, vel: 0.8 });
    steps[base + 14].push({ inst: 'bass', freq: hz(ch.root + 12), len: 1, vel: 0.6 });
    steps[base].push({ inst: 'kick', freq: 0, len: 1, vel: 0.8 });
    steps[base + 8].push({ inst: 'kick', freq: 0, len: 1, vel: 0.6 });
    for (let s = 0; s < 16; s += 2) steps[base + s].push({ inst: 'shaker', freq: 0, len: 1, vel: s % 4 === 2 ? 1 : 0.5 });
    steps[base + 4].push({ inst: 'block', freq: 1100, len: 1, vel: 0.7 });
    steps[base + 12].push({ inst: 'block', freq: 900, len: 1, vel: 0.7 });
  }
  return steps;
}

export const JINGLE: Note[][] = build();
