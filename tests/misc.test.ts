import { describe, expect, it } from 'vitest';
import { parseHash } from '../src/dev/hash';
import { Timeline } from '../src/engine/timeline';
import { Spring, ease } from '../src/engine/tween';
import { Gestures, type InputEvent } from '../src/engine/input';
import { Store } from '../src/engine/storage';
import { readManifest, spriteUrl } from '../src/engine/assets';
import { LOG } from '../src/content/log';
import { SOURCES } from '../src/content/sources';
import { RESIDENTS } from '../src/content/residents';
import { Progress } from '../src/flow/save';

describe('hash routes', () => {
  it('parses dev hashes', () => {
    expect(parseHash('#g-literal')).toEqual({ kind: 'single', id: 'literal', tier: 1 });
    expect(parseHash('#g-offswitch-t3')).toEqual({ kind: 'single', id: 'offswitch', tier: 3 });
    expect(parseHash('#act3')).toEqual({ kind: 'story', act: 3 });
    expect(parseHash('#ending-good')).toEqual({ kind: 'ending', which: 'good' });
    expect(parseHash('#ending-bad')).toEqual({ kind: 'ending', which: 'bad' });
    expect(parseHash('#log')).toEqual({ kind: 'log' });
    expect(parseHash('')).toEqual({ kind: 'title' });
    expect(parseHash('#nonsense')).toEqual({ kind: 'title' });
  });
});

describe('timeline / tween', () => {
  it('fires cues once and finishes spans at p=1', () => {
    const hits: string[] = [];
    let last = -1;
    const tl = new Timeline().at(0.1, () => hits.push('a')).span(0, 0.5, (p) => (last = p)).wait(0.2).then(() => hits.push('b'));
    for (let i = 0; i < 60; i++) tl.update(1 / 60);
    expect(hits).toEqual(['a', 'b']);
    expect(last).toBe(1);
    expect(tl.done).toBe(true);
  });
  it('springs settle and easings hit their ends', () => {
    const s = new Spring(0);
    s.target = 1;
    for (let i = 0; i < 600; i++) s.update(1 / 60);
    expect(s.value).toBeCloseTo(1, 3);
    for (const e of Object.values(ease)) {
      expect(e(0)).toBeCloseTo(0, 5);
      expect(e(1)).toBeCloseTo(1, 5);
    }
  });
});

describe('gestures', () => {
  const run = (fn: (g: Gestures) => void) => {
    const evs: InputEvent['type'][] = [];
    const g = new Gestures((e) => evs.push(e.type));
    fn(g);
    return evs;
  };
  it('recognises tap, hold and drag', () => {
    expect(run((g) => { g.feed('down', 10, 10); g.update(0.05); g.feed('up', 12, 10); })).toEqual(['down', 'up', 'tap']);
    expect(run((g) => { g.feed('down', 10, 10); g.update(0.5); g.feed('up', 10, 10); })).toEqual(['down', 'hold', 'up']);
    expect(run((g) => { g.feed('down', 10, 10); g.feed('move', 60, 10); g.feed('up', 60, 10); })).toEqual(['down', 'move', 'dragstart', 'drag', 'up', 'dragend']);
  });
});

describe('storage', () => {
  it('falls back to memory without localStorage', () => {
    const s = new Store();
    expect(s.available).toBe(false);
    s.set('x', { a: 1 });
    expect(s.get('x', null)).toEqual({ a: 1 });
    const p = new Progress(s);
    expect(p.unlockLog('literal')).toBe(true);
    expect(p.unlockLog('literal')).toBe(false);
    expect(p.unlockLog('not-a-real-entry')).toBe(false);
    expect(p.recordOvertime(7)).toBe(true);
    expect(p.residents().filter((r) => r.unlocked).map((r) => r.r.id)).toContain('fizz');
  });
});

describe('content', () => {
  it('log entries cite real sources and have the right shape', () => {
    for (const e of LOG) {
      expect(e.sources.length).toBeGreaterThan(0);
      for (const k of e.sources) expect(SOURCES).toHaveProperty(k);
      const words = e.realIdea.split(/\s+/).length;
      expect(words, e.id).toBeGreaterThan(30);
      expect(words, e.id).toBeLessThan(75);
    }
    expect(new Set(LOG.map((e) => e.id)).size).toBe(LOG.length);
  });
  it('has the five starting residents and the §3 unlock ladder', () => {
    expect(RESIDENTS.filter((r) => r.unlock.kind === 'start').map((r) => r.name)).toEqual(['Dot', 'Margo', 'Pip', 'Sage', 'Blank']);
    expect(RESIDENTS.flatMap((r) => (r.unlock.kind === 'overtime' ? [r.unlock.score] : []))).toEqual([5, 10, 15, 20, 30, 40, 50]);
  });
});

describe('sprite manifest', () => {
  it('reads the art pipeline format and resolves relative paths', () => {
    const m = readManifest({ version: 1, note: 'x', assets: [{ id: 'otto-body', file: 'sprites/otto-body.png', anchor: { x: 0.5, y: 0.5 } }, { id: 'bg-act1', file: 'backdrops/bg-act1.jpg' }] });
    expect(m.map((e) => e.id)).toEqual(['otto-body', 'bg-act1']);
    expect(m[0].anchor).toEqual([0.5, 0.5]);
    expect(spriteUrl('sprites/otto-body.png')).toBe('assets/sprites/otto-body.png');
    expect(spriteUrl('otto-body.png')).toBe('assets/sprites/otto-body.png');
    expect(readManifest({ sprites: { a: 'a.png' } })).toEqual([{ id: 'a', file: 'a.png' }]);
    expect(readManifest(null)).toEqual([]);
  });
});
