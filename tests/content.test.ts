import { describe, expect, it } from 'vitest';
import { LOG } from '../src/content/log';
import { SOURCES } from '../src/content/sources';
import { RESIDENTS } from '../src/content/residents';
import { TOWN_LINES } from '../src/content/townlines';

const words = (s: string) => s.trim().split(/\s+/).length;

/** Every player-facing string in src/content. */
function playerStrings(): [string, string][] {
  const out: [string, string][] = [];
  for (const e of LOG) {
    out.push([`${e.id}.title`, e.title], [`${e.id}.whatHappened`, e.whatHappened], [`${e.id}.realIdea`, e.realIdea]);
    if (e.contested) out.push([`${e.id}.contested`, e.contested]);
  }
  for (const s of Object.values(SOURCES)) out.push([`${s.key}.idea`, s.idea], [`${s.key}.title`, s.title]);
  for (const r of RESIDENTS) out.push([`${r.id}.blurb`, r.blurb]);
  for (const [id, lines] of Object.entries(TOWN_LINES)) lines.forEach((l, i) => out.push([`${id}.line${i}`, l]));
  return out;
}

describe('content style', () => {
  it('uses curly apostrophes and quotes only', () => {
    for (const [where, s] of playerStrings()) {
      expect(s, where).not.toMatch(/['"]/);
    }
  });
  it('keeps each real idea near 50 words (hard cap 70) and contested notes short', () => {
    for (const e of LOG) {
      expect(words(e.realIdea), e.id).toBeGreaterThanOrEqual(40);
      expect(words(e.realIdea), e.id).toBeLessThanOrEqual(70);
      if (e.contested) expect(words(e.contested), e.id).toBeLessThanOrEqual(60);
    }
  });
  it('never uses the old "10-minute" or "ten times" claims', () => {
    for (const [where, s] of playerStrings()) {
      expect(s, where).not.toMatch(/10-minute|ten times|10×|10x/i);
    }
  });
  it('frames Barak’s opinions as one view', () => {
    for (const id of ['alarmlock', 'swisscheese', 'balance']) {
      expect(LOG.find((e) => e.id === id)!.realIdea, id).toMatch(/^.*One (researcher argues|view)/);
    }
    expect(LOG.find((e) => e.id === 'readroom')!.realIdea).toMatch(/One view of alignment/);
  });
  it('marks the two contested games', () => {
    expect(LOG.filter((e) => e.contested).map((e) => e.id).sort()).toEqual(['balance', 'sweetspot']);
  });
  it('cites every source key at least once', () => {
    const used = new Set(LOG.flatMap((e) => e.sources));
    for (const k of Object.keys(SOURCES)) expect(used.has(k as keyof typeof SOURCES), k).toBe(true);
  });
});
