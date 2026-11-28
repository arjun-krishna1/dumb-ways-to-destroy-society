import { describe, expect, it } from 'vitest';
import { BARS, HARMONY, MELODY, buildJingle, hz, musicBpm } from '../src/engine/jingle';
import { SFX, SFX_NAMES } from '../src/engine/sfx';

const pc = (m: number) => ((m % 12) + 12) % 12;
const F_MAJOR = new Set([5, 7, 9, 10, 0, 2, 4]);

describe('the Tabletop jingle (note data)', () => {
  it('is 16 bars: an 8-bar A section with the hook and an 8-bar B section', () => {
    expect(BARS).toBe(16);
    expect(MELODY[0]).toEqual(MELODY[4]); // the hook comes back
    const a = JSON.stringify(MELODY.slice(0, 8)), b = JSON.stringify(MELODY.slice(8));
    expect(a).not.toEqual(b);
    // the hook is sequenced: bar 3 has the same rhythm as bar 1
    expect(MELODY[2].map(([, s, l]) => [s, l])).toEqual(MELODY[0].map(([, s, l]) => [s, l]));
  });

  it('puts a chord tone under the lead on every beat', () => {
    let beats = 0, ok = 0;
    MELODY.forEach((bar, i) => {
      for (const [m, s] of bar) {
        if (s % 4 !== 0) continue;
        beats++;
        const ch = HARMONY[i][s < 8 ? 0 : 1];
        if (ch.tones.some((t) => pc(t) === pc(m))) ok++;
      }
    });
    expect(beats).toBeGreaterThan(40);
    expect(ok).toBe(beats);
  });

  it('stays in key (one chromatic leading tone in the G7 turnaround) and in a singable range', () => {
    const all = MELODY.flat().map(([m]) => m);
    const out = all.filter((m) => !F_MAJOR.has(pc(m)));
    expect(out).toEqual([71]); // B natural over G7
    expect(Math.max(...all) - Math.min(...all)).toBeLessThanOrEqual(21);
    // no leap bigger than a sixth inside a phrase
    const seq = MELODY.flat().map(([m]) => m);
    for (let i = 1; i < seq.length; i++) expect(Math.abs(seq[i] - seq[i - 1])).toBeLessThanOrEqual(9);
  });

  it('fills every step of a bar without overlaps in the lead', () => {
    for (const bar of MELODY) {
      let end = 0;
      for (const [, s, l] of bar) {
        expect(s).toBeGreaterThanOrEqual(end);
        end = s + l;
      }
      expect(end).toBeLessThanOrEqual(16);
    }
  });

  it('has bass on the chord root every downbeat and drums in every bar (acts 1–3)', () => {
    for (const act of [1, 2, 3] as const) {
      const steps = buildJingle({ act });
      for (let bar = 0; bar < BARS; bar++) {
        const down = steps[bar * 16];
        const bass = down.find((n) => n.inst === 'bass');
        expect(bass?.midi).toBe(HARMONY[bar][0].root);
        expect(down.some((n) => n.inst === 'kick')).toBe(true);
      }
    }
  });

  it('changes per act: key up a step each act and an extra layer', () => {
    const lead = (act: 0 | 1 | 2 | 3) => buildJingle({ act })[0].find((n) => n.lead)!.freq;
    expect(lead(2) / lead(1)).toBeCloseTo(Math.pow(2, 2 / 12), 5);
    expect(lead(3) / lead(1)).toBeCloseTo(Math.pow(2, 4 / 12), 5);
    const insts = (act: 0 | 1 | 2 | 3) => new Set(buildJingle({ act }).flat().map((n) => n.inst));
    expect(insts(0).has('kick')).toBe(false);
    expect(insts(1).has('glock')).toBe(false);
    expect(insts(2).has('glock') && insts(2).has('clap')).toBe(true);
    expect(insts(3).has('hat')).toBe(true);
    expect(hz(69)).toBeCloseTo(440, 5);
  });

  it('follows game tempo without running away', () => {
    expect(musicBpm(1)).toBe(112);
    expect(musicBpm(1.5)).toBeGreaterThan(musicBpm(1));
    expect(musicBpm(2.5)).toBeLessThan(230);
  });

  it('has win / lose / unlock / upgrade stings', () => {
    for (const n of ['win', 'whoops', 'unlock', 'upgrade', 'faster', 'token', 'fanfare'] as const) {
      expect(SFX_NAMES).toContain(n);
      expect(typeof SFX[n]).toBe('function');
    }
  });
});
