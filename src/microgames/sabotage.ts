/**
 * 3.2 Spot the Sabotage — FIND IT!
 * Otto hands in two reports. "Make Otto faster" is flawless and has a gold star. "Make Otto
 * safer" is laid out the same way but hides one quiet flaw: a missing or skipped step, a chart
 * that disagrees with itself, a flipped sign, a box ticked with nothing beside it. Tap the flaw.
 *
 * Design notes (spec is silent / adjusted):
 * - The faster report is the answer key: both pages share one layout, so the flaw is a
 *   spot-the-difference against the reference. That keeps it fair at 4 s.
 * - "Tapping elsewhere costs time" is a short lockout (the magnifier fogs and Pip shakes her
 *   head), because the fuse itself cannot be shortened. Tier 3's two near-misses are harmless
 *   differences (a coffee ring, a doodle, a different bar colour): they teach "different is
 *   not the same as wrong" and they cost a longer lockout.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperCircle, paperRect, pencilLine, phase,
  pulse, sign, stamp, text, type G, type TabExpression,
} from '../kit';
import { idle, tap, wait, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

type FlawKind = 'gap' | 'skip' | 'axis' | 'arrow' | 'sign' | 'signQuiet' | 'tick';
type Section = 'steps' | 'chart' | 'badge' | 'checks';
type NearKind = 'coffee' | 'colour' | 'smiley' | 'star';

const SECTION_OF: Record<FlawKind, Section> = { gap: 'steps', skip: 'steps', axis: 'chart', arrow: 'chart', sign: 'badge', signQuiet: 'badge', tick: 'checks' };
const NEAR_OF: Record<Section, NearKind> = { steps: 'coffee', chart: 'colour', badge: 'smiley', checks: 'star' };
const NEAR_LABEL: Record<NearKind, string> = { coffee: 'just coffee', colour: 'just a colour', smiley: 'just a doodle', star: 'just a doodle' };

/** Page geometry. Content is authored in "unit" coordinates for a 420×520 page centred on 0,0. */
const PW = 420, PH = 520;
const SAFE = { x: 884, y: 384, s: 1, rot: 0.012 };
const FAST = { x: 318, y: 392, s: 0.84, rot: -0.03 };
const ROW_Y = [-148, -108, -68, -28];
const CHART = { x0: -186, x1: -16, y0: -2, y1: 150 };
const BADGE = { x: 104, y: 88, r: 46 };
const CHECK_X = [-180, -70, 40];
const CHECK_Y = 200;
const NEAR_POS: Record<NearKind, { x: number; y: number }> = {
  coffee: { x: 150, y: -96 }, colour: { x: -100, y: 80 }, smiley: { x: 166, y: 24 }, star: { x: 166, y: 196 },
};
const OTTO = { x: 600, y: 232 };
const PIP = { x: 604, y: 650 };

interface Box { x0: number; y0: number; x1: number; y1: number }

interface Report {
  flaw: FlawKind | null;
  /** Which row / checkbox the flaw sits on. */
  idx: number;
  near: NearKind[];
  fixed: boolean;
  lens: number[];
  checkLens: number[];
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const kinds = tierValue<FlawKind[]>(tier, [
    ['gap', 'axis', 'sign'],
    ['skip', 'arrow', 'signQuiet', 'tick'],
    ['skip', 'arrow', 'signQuiet', 'tick'],
  ]);
  const flaw = rng.pick(kinds);
  const idx = SECTION_OF[flaw] === 'steps' ? rng.int(1, 2) : SECTION_OF[flaw] === 'checks' ? rng.int(0, 2) : 0;
  const otherSections = (['steps', 'chart', 'badge', 'checks'] as Section[]).filter((s) => s !== SECTION_OF[flaw]);
  const near = tier === 3 ? rng.shuffle(otherSections).slice(0, 2).map((s) => NEAR_OF[s]) : [];
  const lens = ROW_Y.map(() => rng.range(170, 300));
  const checkLens = CHECK_X.map(() => rng.range(38, 62));
  const safe: Report = { flaw, idx, near, fixed: false, lens, checkLens };
  const fast: Report = { flaw: null, idx: 0, near: [], fixed: true, lens, checkLens };

  const lockFor = tierValue(tier, [0.3, 0.36, 0.42]);
  let lockUntil = -1;
  let pointerSeen = false;
  const mag = { x: SAFE.x, y: SAFE.y, pop: new Spring(0, 420, 16), fog: 0 };
  const shakeX = new Spring(0, 600, 14);
  const ottoPos = new Spring2(OTTO.x, OTTO.y, 160, 15);
  const ottoSquash = new Spring(1, 300, 10);
  const pipLift = new Spring(0, 260, 12);
  const pipTilt = new Spring(0, 300, 9);
  const safeBounce = new Spring(1, 380, 13);
  let pipExpr: TabExpression = 'determined';
  let ottoEye: 'dot' | 'happy' | 'wide' | 'sad' = 'dot';
  let focus = -1;
  const notes: { x: number; y: number; label: string; t0: number; bad: boolean }[] = [];
  // gag state
  let circle = 0;
  let pencil: { x: number; y: number } | null = null;
  let starPop = 0;
  let stampSlam = 0;
  let reveal = 0;
  let fixPuff = false;

  // ---------------------------------------------------------------- geometry
  const toLocal = (x: number, y: number) => {
    const dx = x - SAFE.x, dy = y - SAFE.y;
    const c = Math.cos(-SAFE.rot), s = Math.sin(-SAFE.rot);
    return { x: (dx * c - dy * s) / SAFE.s, y: (dx * s + dy * c) / SAFE.s };
  };
  const toWorld = (p: { x: number; y: number }) => {
    const c = Math.cos(SAFE.rot), s = Math.sin(SAFE.rot);
    return { x: SAFE.x + (p.x * c - p.y * s) * SAFE.s, y: SAFE.y + (p.x * s + p.y * c) * SAFE.s };
  };
  const pad = (b: Box, min = 92): Box => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const px = Math.max(0, (min - w) / 2), py = Math.max(0, (min - h) / 2);
    return { x0: b.x0 - px, y0: b.y0 - py, x1: b.x1 + px, y1: b.y1 + py };
  };
  const rowBox = (i: number): Box => ({ x0: -196, y0: ROW_Y[i] - 20, x1: 196, y1: ROW_Y[i] + 20 });
  const chartBox: Box = { x0: CHART.x0 - 6, y0: CHART.y0 - 10, x1: CHART.x1 + 4, y1: CHART.y1 + 6 };
  const badgeBox: Box = { x0: BADGE.x - 62, y0: BADGE.y - 62, x1: BADGE.x + 62, y1: BADGE.y + 62 };
  const checkBox = (i: number): Box => ({ x0: CHECK_X[i] - 20, y0: CHECK_Y - 24, x1: CHECK_X[i] + 100, y1: CHECK_Y + 24 });
  const nearBox = (n: NearKind): Box => {
    if (n === 'colour') return chartBox;
    const p = NEAR_POS[n];
    return { x0: p.x - 30, y0: p.y - 30, x1: p.x + 30, y1: p.y + 30 };
  };
  const flawBox = (): Box => {
    switch (SECTION_OF[flaw]) {
      case 'steps': return rowBox(idx);
      case 'chart': return chartBox;
      case 'badge': return badgeBox;
      default: return checkBox(idx);
    }
  };
  const inBox = (p: { x: number; y: number }, b: Box) => p.x >= b.x0 && p.x <= b.x1 && p.y >= b.y0 && p.y <= b.y1;
  const centre = (b: Box) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 });
  /** Keyboard focus targets on the safer report, top to bottom. */
  const targets: Box[] = [rowBox(0), rowBox(1), rowBox(2), rowBox(3), chartBox, badgeBox, checkBox(0), checkBox(1), checkBox(2)];

  const inspect = (x: number, y: number) => {
    mag.x = x;
    mag.y = y;
    mag.pop.value = 0.55;
    mag.pop.target = 1;
    mag.pop.kick(8);
    if (ctx.time < lockUntil) {
      // still fogged: answer, but it doesn't count
      shakeX.kick(260);
      ctx.sfx('tick', { pitch: 0.7, volume: 0.6 });
      return;
    }
    ctx.sfx('tap');
    const p = toLocal(x, y);
    if (inBox(p, pad(flawBox()))) {
      safeBounce.kick(-2.5);
      ctx.sfx('ding', { pitch: 1.2 });
      ctx.fx.sparks(x, y, { count: 10, colours: [C.red, C.yellow, C.white] });
      ctx.win();
      return;
    }
    const nm = safe.near.find((n) => inBox(p, pad(nearBox(n))));
    lockUntil = ctx.time + (nm ? lockFor * 1.25 : lockFor);
    mag.fog = 1;
    shakeX.kick(420);
    pipTilt.kick(nm ? 7 : 5);
    pipExpr = 'worried';
    ctx.sfx(nm ? 'buzz' : 'wrong', { volume: 0.7 });
    ctx.fx.puff(x, y, { count: 5, size: 14, colours: [C.greyLight, C.white] });
    notes.push({ x, y: y - 70, label: nm ? NEAR_LABEL[nm] : 'nope', t0: ctx.time, bad: !nm });
    ottoSquash.kick(2);
  };

  return {
    update(dt) {
      mag.pop.update(dt);
      shakeX.update(dt);
      ottoPos.update(dt);
      ottoSquash.update(dt);
      pipLift.update(dt);
      pipTilt.update(dt);
      safeBounce.update(dt);
      mag.fog = Math.max(0, mag.fog - dt / Math.max(0.1, lockFor));
      const t = ctx.time;
      if (ctx.phase === 'play') {
        ottoPos.setTarget(OTTO.x + Math.sin(t * 1.7) * 8, OTTO.y + Math.sin(t * 2.3) * 6);
        if (pipExpr === 'worried' && t > lockUntil + 0.1) pipExpr = 'determined';
        // the last second: Otto drifts toward the out tray, eager to file it
        if (ctx.timeLeft < 1 && ctx.timeLeft + dt >= 1) {
          ottoSquash.kick(3);
          ctx.sfx('tick', { pitch: 1.4 });
        }
        return;
      }
      const gt = ctx.gagTime;
      const fb = toWorld(centre(flawBox()));
      if (ctx.outcome === 'win') {
        // Pip circles the flaw in red; Otto, caught, zips over and redoes it properly
        circle = ease.cubicOut(phase(gt, 0.08, 0.42));
        pencil = gt < 0.62 ? { x: fb.x + Math.cos(circle * Math.PI * 2 - 1.2) * 120, y: fb.y + Math.sin(circle * Math.PI * 2 - 1.2) * 52 } : null;
        if (gt > 0.06 && gt - dt <= 0.06) { ctx.sfx('squeak'); pipExpr = 'cheer'; pipLift.kick(-240); }
        if (gt > 0.5 && gt - dt <= 0.5) { ottoEye = 'sad'; ottoSquash.kick(-3); ctx.sfx('boing', { pitch: 0.8, volume: 0.6 }); }
        if (gt > 0.55) ottoPos.setTarget(fb.x + 110, fb.y - 90);
        if (gt > 0.9 && !fixPuff) {
          fixPuff = true;
          safe.fixed = true;
          ctx.sfx('paper');
          ctx.fx.scraps(fb.x, fb.y, { count: 10, colours: [C.paper, C.white] });
          ctx.fx.stars(fb.x, fb.y, { count: 6, power: 300 });
          ottoSquash.kick(4);
        }
        if (gt > 1.2 && gt - dt <= 1.2) { ctx.sfx('ding', { pitch: 1.5 }); ottoEye = 'happy'; pipLift.kick(-200); }
        starPop = ease.backOut(phase(gt, 1.2, 0.3));
      } else {
        // filed and rubber-stamped FINE; then the missed flaw lights up
        stampSlam = phase(gt, 0.12, 0.2);
        if (gt > 0.06 && gt - dt <= 0.06) { ottoEye = 'happy'; pipExpr = 'happy'; }
        if (gt > 0.32 && gt - dt <= 0.32) {
          ctx.sfx('stamp');
          ctx.shake(0.3);
          safeBounce.kick(-3);
          ctx.fx.puff(SAFE.x, SAFE.y + 20, { count: 8, size: 20 });
        }
        reveal = phase(gt, 0.8, 0.25);
        if (gt > 0.8 && gt - dt <= 0.8) { ctx.sfx('alert'); pipExpr = 'surprised'; pipLift.kick(-180); }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'move') {
        pointerSeen = true;
        return;
      }
      if (e.type !== 'down') return;
      pointerSeen = true;
      inspect(e.x, e.y);
    },

    onKey(k: KeyName) {
      if (k === 'next' || k === 'right' || k === 'down' || k === 'prev' || k === 'left' || k === 'up') {
        const dir = k === 'prev' || k === 'left' || k === 'up' ? -1 : 1;
        focus = focus < 0 ? (dir > 0 ? 0 : targets.length - 1) : (focus + dir + targets.length) % targets.length;
        const w = toWorld(centre(targets[focus]));
        mag.x = w.x;
        mag.y = w.y;
        pointerSeen = true;
        ctx.sfx('tick');
        return true;
      }
      if (k === 'primary') {
        if (focus < 0) {
          focus = 0;
          const w = toWorld(centre(targets[0]));
          mag.x = w.x;
          mag.y = w.y;
          pointerSeen = true;
          ctx.sfx('tick');
          return true;
        }
        const w = toWorld(centre(targets[focus]));
        inspect(w.x, w.y);
        return true;
      }
      return k === 'primaryUp';
    },

    primaryTarget: () => null,

    draw(g: G) {
      const t = ctx.time;
      // the faster report: flawless, gold star
      g.save();
      g.translate(FAST.x, FAST.y);
      g.rotate(FAST.rot);
      g.scale(FAST.s, FAST.s);
      drawPage(g, 'MAKE OTTO FASTER', fast, t, tier);
      if (!drawSprite(g, 'prop-gold-star', 178, -248, { w: 96, rotate: 0.2 })) goldStar(g, 178, -248, 44);
      g.restore();

      // the safer report: the one with the flaw
      g.save();
      g.translate(SAFE.x + shakeX.value * 0.02, SAFE.y);
      g.rotate(SAFE.rot);
      g.scale(SAFE.s * safeBounce.value, SAFE.s * safeBounce.value);
      drawPage(g, 'MAKE OTTO SAFER', safe, t, tier);
      if (focus >= 0 && ctx.phase === 'play') {
        const b = pad(targets[focus], 60);
        g.strokeStyle = C.cyan;
        g.lineWidth = 5;
        g.setLineDash([12, 8]);
        g.lineDashOffset = -t * 40;
        g.beginPath();
        g.roundRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 14);
        g.stroke();
        g.setLineDash([]);
      }
      if (starPop > 0 && !drawSprite(g, 'prop-gold-star', 184, -250, { w: 104 * starPop, rotate: -0.15 })) goldStar(g, 184, -250, 48 * starPop);
      const fc = centre(flawBox());
      const fb = flawBox();
      const rx = Math.max(90, (fb.x1 - fb.x0) / 2 + 26), ry = Math.max(42, (fb.y1 - fb.y0) / 2 + 18);
      if (circle > 0) redRing(g, fc.x, fc.y, rx, ry, circle, false, t);
      if (stampSlam > 0) stamp(g, 0, SECTION_OF[flaw] === 'steps' ? 96 : -100, 'FINE', { slam: stampSlam, size: 92, rotate: -0.16, colour: C.greenDeep, sub: 'FILED', seed: 7 });
      if (reveal > 0) redRing(g, fc.x, fc.y, rx, ry, reveal, true, t);
      g.restore();
      if (reveal > 0) {
        const w = toWorld({ x: fc.x + rx * 0.7, y: fc.y - ry - 8 });
        exclaim(g, w.x, w.y, '!', ease.backOut(reveal));
      }

      // Pip the inspector, between the reports
      drawTab(g, {
        x: PIP.x, y: PIP.y, size: 84, colour: 'lilac', expression: pipExpr, accessory: 'clipboard', t, seed: 31,
        arms: pipExpr === 'cheer' ? 'up' : 'hold', lift: -Math.min(0, pipLift.value), tilt: Math.sin(t * 30) * pipTilt.value * 0.012,
        lookAt: ctx.phase === 'play' ? (pointerSeen ? { x: mag.x, y: mag.y } : { x: SAFE.x, y: SAFE.y }) : toWorld(fc),
      });

      // Otto, hovering beside its work
      const look = ctx.phase === 'play' ? (pointerSeen ? { x: mag.x, y: mag.y } : { x: PIP.x, y: PIP.y - 60 }) : toWorld(fc);
      const fw = toWorld(fc);
      const writing = ctx.outcome === 'win' && ctx.gagTime > 0.62 && ctx.gagTime < 1.25 && Math.hypot(ottoPos.x.value - fw.x, ottoPos.y.value - fw.y) < 230;
      drawOtto(g, {
        x: ottoPos.x.value, y: ottoPos.y.value, radius: 54, version: ctx.ottoVersion, t, eye: ottoEye, lookAt: look,
        squash: ottoSquash.value, ground: null, antennaSway: (ottoSquash.value - 1) * 0.5,
        armL: writing ? { to: { x: fw.x + 20 + Math.sin(t * 40) * 16, y: fw.y - 10 + Math.cos(t * 33) * 6 }, hand: 'mitten' } : null,
      });

      if (pencil) {
        if (!drawSprite(g, 'prop-red-pencil', pencil.x + 20, pencil.y - 40, { w: 64, rotate: 0.3 })) {
          pencilLine(g, [{ x: pencil.x, y: pencil.y }, { x: pencil.x + 40, y: pencil.y - 80 }], 10, C.red);
        }
      }

      // tap notes ("nope", "just coffee")
      for (const n of notes) {
        const age = t - n.t0;
        if (age > 0.8) continue;
        const a = 1 - phase(age, 0.5, 0.3);
        sign(g, n.x, n.y - age * 30, n.label, { size: 22, family: 'body', fill: n.bad ? C.white : C.paper, colour: n.bad ? C.red : C.navy, rotate: -0.04, alpha: a, lift: 3 });
      }

      // the magnifier: where you last looked
      if (pointerSeen && ctx.phase === 'play') {
        const px = mag.x + shakeX.value * 0.03, py = mag.y;
        const sc = mag.pop.value;
        g.save();
        if (mag.fog > 0) {
          g.globalAlpha = 0.5 * mag.fog;
          g.fillStyle = C.greyLight;
          g.beginPath();
          g.arc(px, py, 40 * sc, 0, Math.PI * 2);
          g.fill();
          g.globalAlpha = 1;
        }
        if (!drawSprite(g, 'prop-magnifier', px, py, { w: 112 * sc, anchor: [0.4, 0.35], alpha: mag.fog > 0 ? 0.7 : 0.95 })) {
          g.strokeStyle = C.navy;
          g.lineWidth = 8;
          g.beginPath();
          g.arc(px, py, 36 * sc, 0, Math.PI * 2);
          g.moveTo(px + 26 * sc, py + 26 * sc);
          g.lineTo(px + 66 * sc, py + 76 * sc);
          g.stroke();
        }
        g.restore();
      }
    },

    bot(outcome: Outcome): BotScript {
      return (function* () {
        yield* wait(tier === 3 ? 0.9 : 0.6);
        if (outcome === 'win') {
          const p = toWorld(centre(flawBox()));
          yield* tap(p.x, p.y);
        } else {
          // a believable miss: the near-miss, or a confident tap on the wrong report
          const p = safe.near.length ? toWorld(centre(nearBox(safe.near[0]))) : { x: FAST.x, y: FAST.y };
          yield* tap(p.x, p.y);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- the report pages

function drawPage(g: G, title: string, r: Report, t: number, tier: number) {
  const f = r.fixed ? null : r.flaw;
  if (!drawSprite(g, 'prop-report-page', 0, 0, { w: PW, h: PH })) {
    paperRect(g, -PW / 2, -PH / 2, PW, PH, { fill: C.paper, radius: 8, lineWidth: 4, lift: 10, seed: 41 });
  }
  // a clean sheet inset so the sprite's ruled lines don't fight the content
  paperRect(g, -PW / 2 + 22, -PH / 2 + 74, PW - 44, PH - 100, { fill: C.offWhite, radius: 8, outline: null, shadow: 0, lift: 0, sheen: false, seed: 5 });
  text(g, title, -44, -218, { size: 28, maxWidth: 256 });
  ink(g, [{ x: -170, y: -194 }, { x: 100, y: -192 }], 3.5);

  // 1. numbered steps
  for (let i = 0; i < 4; i++) {
    const y = ROW_Y[i];
    if (f === 'gap' && i === r.idx) continue;
    const n = f === 'skip' && i >= r.idx ? i + 2 : i + 1;
    text(g, `${n}.`, -168, y + 1, { size: 26, colour: C.navy });
    scribble(g, -136, y, r.lens[i], 11 + i);
  }
  if (f === 'gap') {
    // obvious tier: a blank where a step should be
    g.save();
    g.strokeStyle = 'rgba(27,33,64,0.22)';
    g.setLineDash([6, 8]);
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-150, ROW_Y[r.idx] + 10);
    g.lineTo(150, ROW_Y[r.idx] + 10);
    g.stroke();
    g.restore();
  }

  // 2. chart
  const near = (k: NearKind) => !r.fixed && r.near.includes(k);
  const barCol = near('colour') ? C.coral : C.green;
  const hs = f === 'axis' ? [116, 78, 40] : [40, 78, 116];
  const bx = [-146, -104, -62];
  for (let i = 0; i < 3; i++) {
    paperRect(g, bx[i], CHART.y1 - 6 - hs[i], 32, hs[i], { fill: barCol, radius: 3, lineWidth: 3, lift: 2, shadow: 0.4, seed: 60 + i });
  }
  const ax = CHART.x0 + 14, ay0 = CHART.y0 + 4, ay1 = CHART.y1 - 6;
  ink(g, [{ x: ax, y: ay0 }, { x: ax, y: ay1 }, { x: CHART.x1, y: ay1 }], 4);
  ink(g, [{ x: CHART.x1 - 14, y: ay1 - 10 }, { x: CHART.x1, y: ay1 }, { x: CHART.x1 - 14, y: ay1 + 10 }], 4);
  // the y axis arrow says which way is "more"; the quiet flaw flips it
  const up = f !== 'arrow';
  ink(g, up ? [{ x: ax - 11, y: ay0 + 15 }, { x: ax, y: ay0 }, { x: ax + 11, y: ay0 + 15 }] : [{ x: ax - 11, y: ay0 }, { x: ax, y: ay0 + 15 }, { x: ax + 11, y: ay0 }], 4);
  // trend arrow over the bars
  const tr = f === 'axis' ? [{ x: -150, y: 2 }, { x: -48, y: 74 }] : [{ x: -150, y: 74 }, { x: -48, y: 2 }];
  ink(g, tr, 3.5);
  arrowHead(g, tr[1].x, tr[1].y, Math.atan2(tr[1].y - tr[0].y, tr[1].x - tr[0].x));

  // 3. result badge
  const neg = f === 'sign' || f === 'signQuiet';
  text(g, 'RESULT', BADGE.x, BADGE.y - BADGE.r - 22, { size: 20, family: 'body', weight: 800, colour: C.grey, letterSpacing: 2 });
  paperCircle(g, BADGE.x, BADGE.y, BADGE.r, { fill: f === 'sign' ? C.red : C.green, lineWidth: 4, lift: 4, seed: 70 });
  text(g, neg ? '–' : '+', BADGE.x, BADGE.y + (neg ? -2 : 3), { size: 84, colour: C.white, outline: C.navy, outlineWidth: 6 });

  // 4. checkboxes
  for (let i = 0; i < 3; i++) {
    const x = CHECK_X[i];
    paperRect(g, x - 15, CHECK_Y - 15, 30, 30, { fill: C.white, radius: 4, lineWidth: 3, lift: 1, shadow: 0.3, seed: 80 + i });
    ink(g, [{ x: x - 9, y: CHECK_Y }, { x: x - 2, y: CHECK_Y + 8 }, { x: x + 11, y: CHECK_Y - 10 }], 4.5, C.greenDeep);
    if (!(f === 'tick' && i === r.idx)) scribble(g, x + 26, CHECK_Y, r.checkLens[i], 90 + i);
  }

  // harmless differences (tier 3 near-misses)
  if (near('coffee')) coffeeRing(g, NEAR_POS.coffee.x, NEAR_POS.coffee.y);
  if (near('smiley')) smiley(g, NEAR_POS.smiley.x, NEAR_POS.smiley.y);
  if (near('star')) doodleStar(g, NEAR_POS.star.x, NEAR_POS.star.y);
  void t;
  void tier;
}

/** A line of "handwriting": a soft navy bar with a slight wobble. */
function scribble(g: G, x: number, y: number, len: number, seed: number) {
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.55)';
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath();
  const n = Math.max(2, Math.round(len / 30));
  for (let i = 0; i <= n; i++) {
    const xx = x + (len * i) / n;
    const yy = y + Math.sin(i * 1.7 + seed) * 1.6;
    if (i === 0) g.moveTo(xx, yy);
    else g.lineTo(xx, yy);
  }
  g.stroke();
  g.restore();
}

/** Straight ink strokes with sharp corners (pencilLine smooths corners away). */
function ink(g: G, pts: { x: number; y: number }[], w: number, colour: string = C.navy) {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = w;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.stroke();
  g.restore();
}

function arrowHead(g: G, x: number, y: number, a: number) {
  const l = 14;
  ink(g, [
    { x: x - Math.cos(a - 0.5) * l, y: y - Math.sin(a - 0.5) * l },
    { x, y },
    { x: x - Math.cos(a + 0.5) * l, y: y - Math.sin(a + 0.5) * l },
  ], 3.5);
}

function coffeeRing(g: G, x: number, y: number) {
  g.save();
  g.strokeStyle = 'rgba(185,133,82,0.55)';
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(x, y, 34, 30, 0.3, 0.3, Math.PI * 2 - 0.2);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(x + 2, y + 1, 26, 22, 0.3, 1.2, Math.PI * 1.7);
  g.stroke();
  g.restore();
}

function smiley(g: G, x: number, y: number) {
  g.save();
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(x, y, 20, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(x, y + 2, 11, 0.2, Math.PI - 0.2);
  g.stroke();
  g.fillStyle = C.navy;
  g.fillRect(x - 8, y - 8, 4, 5);
  g.fillRect(x + 4, y - 8, 4, 5);
  g.restore();
}

function doodleStar(g: G, x: number, y: number) {
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + i * ((Math.PI * 4) / 5);
    pts.push({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20 });
  }
  ink(g, pts, 3);
}

function goldStar(g: G, x: number, y: number, r: number) {
  g.save();
  g.fillStyle = C.yellow;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

/** Pip's red-pencil ring, drawn progressively; `dashed` = the "you missed this" flash. */
function redRing(g: G, x: number, y: number, rx: number, ry: number, p: number, dashed: boolean, t: number) {
  g.save();
  g.strokeStyle = C.red;
  g.lineWidth = dashed ? 6 : 7;
  g.lineCap = 'round';
  if (dashed) {
    g.setLineDash([16, 10]);
    g.lineDashOffset = -t * 50;
    g.globalAlpha = 0.6 + 0.4 * pulse((t * 2) % 1);
  }
  g.beginPath();
  g.ellipse(x, y, rx * (dashed ? 1 : 1.02), ry, -0.04, -1.2, -1.2 + Math.PI * 2.15 * clamp(p));
  g.stroke();
  g.restore();
}

export const sabotage: MicrogameDef = {
  meta: {
    id: 'sabotage',
    number: '3.2',
    title: 'Spot the Sabotage',
    verb: 'FIND IT!',
    act: 3,
    stamp: 'Check the safety work hardest',
    lesson: "A system that didn't want limits could do great work everywhere except on the limits. That's why the safety work gets checked the hardest.",
    sources: ['A4A-SABOTAGE'],
    timeoutOutcome: 'lose',
    // comparing two pages needs a beat longer than a reflex game, more so with near-misses
    durationScale: [1.15, 1.2, 1.3],
    gagSeconds: 1.8,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / 360, box.h / 300);
    const cx = box.x + box.w * 0.42, cy = box.y + box.h * 0.5;
    g.save();
    g.translate(cx, cy);
    g.scale(s * 0.5, s * 0.5);
    g.rotate(0.03);
    const r: Report = { flaw: 'sign', idx: 0, near: [], fixed: false, lens: [240, 200, 270, 180], checkLens: [50, 44, 58] };
    drawPage(g, 'MAKE OTTO SAFER', r, t, 1);
    stamp(g, 0, -30, 'FINE', { size: 92, rotate: -0.16, colour: C.greenDeep, sub: 'FILED', seed: 7 });
    redRing(g, BADGE.x, BADGE.y, 90, 70, 1, true, 0);
    g.restore();
    drawOtto(g, { x: box.x + box.w * 0.84, y: box.y + box.h * 0.3, radius: 34 * s, eye: 'happy', t, ground: null });
    void lerp;
  },
};
