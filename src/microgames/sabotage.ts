/**
 * 3.2 Spot the Sabotage — FIND THE FLAW!
 * Otto hands in two reports. "Make Otto faster" is flawless and has a gold star. "Make Otto
 * safer" is laid out the same way but hides one quiet flaw: a missing or skipped step, a chart
 * that disagrees with itself, a flipped sign, a box ticked with nothing beside it. Tap the flaw.
 *
 * Design notes (spec is silent / adjusted):
 * - The faster report is the answer key: both pages share one layout, so the flaw is a
 *   spot-the-difference against the reference. That keeps it fair at 4 s.
 * - Spray-tapping must not win: a wrong tap starts a 0.85 s "checking…" lockout (the magnifier
 *   fills a ring over the spot), and a second wrong tap within 1.5 s of the first loses on the
 *   spot: the report is rubber-stamped FINE / NOT READ. A double-tap within 0.2 s is forgiven.
 * - Tier 3's near-misses are harmless differences (a coffee ring, a doodle, a different bar
 *   colour): they teach "different is not the same as wrong". Short Overtime fuses get one.
 * - Reports are big and simple (3 steps, chart, result, 3 checks) so they read on a phone.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, paperCircle, paperRect, pencilLine, phase,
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
const PW = 440, PH = 540;
const SAFE = { x: 902, y: 380, s: 1, rot: 0.012 };
const FAST = { x: 330, y: 392, s: 0.86, rot: -0.03 };
const ROW_Y = [-168, -118, -68];
const CHART = { x0: -196, x1: -16, y0: -16, y1: 156 };
const BADGE = { x: 112, y: 70, r: 56 };
const CHECK_X = [-186, -64, 58];
const CHECK_Y = 214;
const NEAR_POS: Record<NearKind, { x: number; y: number }> = {
  coffee: { x: 150, y: -118 }, colour: { x: -106, y: 70 }, smiley: { x: 176, y: 160 }, star: { x: 180, y: 214 },
};
/** Otto at capability size: v3 is mostly off the right edge, behind its own report. */
const OTTO_AT = [{ x: 612, y: 210, r: 50 }, { x: 612, y: 200, r: 74 }, { x: 1250, y: 250, r: 250 }] as const;
const PIP = { x: 612, y: 652 };
/** A wrong tap locks the magnifier this long; a second wrong tap within SPRAY of the first loses. */
const LOCK = 0.85;
const SPRAY = 1.5;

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
  const D = ctx.duration;
  const kinds = tierValue<FlawKind[]>(tier, [
    ['gap', 'axis', 'sign'],
    ['skip', 'arrow', 'signQuiet', 'tick'],
    ['skip', 'arrow', 'signQuiet', 'tick'],
  ]);
  const flaw = rng.pick(kinds);
  const idx = SECTION_OF[flaw] === 'steps' ? rng.int(1, 2) : SECTION_OF[flaw] === 'checks' ? rng.int(0, 2) : 0;
  const otherSections = (['steps', 'chart', 'badge', 'checks'] as Section[]).filter((sct) => sct !== SECTION_OF[flaw]);
  // short Overtime fuses get one near-miss instead of two (cut content, not extend time)
  const nearCount = tier === 3 ? (D >= 3.6 ? 2 : 1) : 0;
  const near = rng.shuffle(otherSections).slice(0, nearCount).map((sct) => NEAR_OF[sct]);
  const lens = ROW_Y.map(() => rng.range(190, 320));
  const checkLens = CHECK_X.map(() => rng.range(40, 60));
  const safe: Report = { flaw, idx, near, fixed: false, lens, checkLens };
  const fast: Report = { flaw: null, idx: 0, near: [], fixed: true, lens, checkLens };
  const ottoAt = OTTO_AT[ctx.ottoVersion - 1];

  let lockUntil = -1;
  let lastWrong = -99;
  let checkAt: { x: number; y: number; t0: number } | null = null;
  let pointerSeen = false;
  let spray = false;
  const mag = { x: SAFE.x, y: SAFE.y, pop: new Spring(0, 420, 16) };
  const shakeX = new Spring(0, 600, 14);
  const ottoSquash = new Spring(1, 300, 10);
  const pipLift = new Spring(0, 260, 12);
  const pipTilt = new Spring(0, 300, 9);
  const safeBounce = new Spring(1, 380, 13);
  const fastBounce = new Spring(1, 380, 13);
  let pipExpr: TabExpression = 'determined';
  let ottoEye: 'dot' | 'happy' | 'wide' | 'sad' = 'dot';
  let focus = -1;
  const notes: { x: number; y: number; label: string; t0: number; bad: boolean }[] = [];
  // gag state
  let circle = 0;
  let pencil: { x: number; y: number } | null = null;
  let starPop = 0;
  const stamps: { x: number; y: number; slam: number; rot: number; page: 'safe' | 'fast' }[] = [];
  let reveal = 0;
  let fixPuff = false;

  // ---------------------------------------------------------------- geometry
  const toLocal = (x: number, y: number) => {
    const dx = x - SAFE.x, dy = y - SAFE.y;
    const c = Math.cos(-SAFE.rot), sn = Math.sin(-SAFE.rot);
    return { x: (dx * c - dy * sn) / SAFE.s, y: (dx * sn + dy * c) / SAFE.s };
  };
  const toWorld = (p: { x: number; y: number }) => {
    const c = Math.cos(SAFE.rot), sn = Math.sin(SAFE.rot);
    return { x: SAFE.x + (p.x * c - p.y * sn) * SAFE.s, y: SAFE.y + (p.x * sn + p.y * c) * SAFE.s };
  };
  const pad = (b: Box, min = 96): Box => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    const px = Math.max(0, (min - w) / 2), py = Math.max(0, (min - h) / 2);
    return { x0: b.x0 - px, y0: b.y0 - py, x1: b.x1 + px, y1: b.y1 + py };
  };
  const rowBox = (i: number): Box => ({ x0: -206, y0: ROW_Y[i] - 22, x1: 206, y1: ROW_Y[i] + 22 });
  const chartBox: Box = { x0: CHART.x0 - 6, y0: CHART.y0 - 10, x1: CHART.x1 + 4, y1: CHART.y1 + 6 };
  const badgeBox: Box = { x0: BADGE.x - 70, y0: BADGE.y - 70, x1: BADGE.x + 70, y1: BADGE.y + 70 };
  const checkBox = (i: number): Box => ({ x0: CHECK_X[i] - 24, y0: CHECK_Y - 28, x1: CHECK_X[i] + 96, y1: CHECK_Y + 28 });
  const nearBox = (n: NearKind): Box => {
    if (n === 'colour') return chartBox;
    const p = NEAR_POS[n];
    return { x0: p.x - 34, y0: p.y - 34, x1: p.x + 34, y1: p.y + 34 };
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
  const targets: Box[] = [rowBox(0), rowBox(1), rowBox(2), chartBox, badgeBox, checkBox(0), checkBox(1), checkBox(2)];

  const inspect = (x: number, y: number) => {
    const t = ctx.time;
    mag.x = x;
    mag.y = y;
    mag.pop.value = 0.55;
    mag.pop.target = 1;
    mag.pop.kick(8);
    const p = toLocal(x, y);
    const onFlaw = inBox(p, pad(flawBox()));
    if (t < lockUntil && (onFlaw || t - lastWrong < 0.2)) {
      // still checking the last spot: a quick double-tap is forgiven, and the right answer
      // waits until the check is done
      shakeX.kick(200);
      ctx.sfx('tick', { pitch: 0.7, volume: 0.6 });
      return;
    }
    ctx.sfx('tap');
    if (onFlaw) {
      safeBounce.kick(-2.5);
      ctx.sfx('ding', { pitch: 1.2 });
      ctx.fx.sparks(x, y, { count: 10, colours: [C.red, C.yellow, C.white] });
      ctx.win();
      return;
    }
    const nm = safe.near.find((n) => inBox(p, pad(nearBox(n))));
    if (t - lastWrong < SPRAY) {
      // a second wrong guess straight after the first: rubber-stamped without reading
      spray = true;
      notes.push({ x, y: y - 76, label: 'guessing!', t0: t, bad: true });
      ctx.sfx('wrong');
      ctx.lose();
      return;
    }
    lastWrong = t;
    lockUntil = t + LOCK;
    checkAt = { x, y, t0: t };
    shakeX.kick(420);
    pipTilt.kick(nm ? 7 : 5);
    pipExpr = 'worried';
    ctx.sfx(nm ? 'buzz' : 'wrong', { volume: 0.7 });
    ctx.fx.puff(x, y, { count: 5, size: 14, colours: [C.greyLight, C.white] });
    notes.push({ x, y: y - 76, label: nm ? NEAR_LABEL[nm] : 'not here', t0: t, bad: !nm });
    ottoSquash.kick(2);
    if (x < 600) fastBounce.kick(-1.5);
  };

  return {
    update(dt) {
      mag.pop.update(dt);
      shakeX.update(dt);
      ottoSquash.update(dt);
      pipLift.update(dt);
      pipTilt.update(dt);
      safeBounce.update(dt);
      fastBounce.update(dt);
      const t = ctx.time;
      if (ctx.phase === 'play') {
        if (pipExpr === 'worried' && t > lockUntil) pipExpr = 'determined';
        if (checkAt && t >= lockUntil && t - dt < lockUntil) ctx.sfx('tick', { pitch: 1.3, volume: 0.6 });
        // the last second: Otto gets eager to file it
        if (ctx.timeLeft < 1 && ctx.timeLeft + dt >= 1) {
          ottoSquash.kick(3);
          ctx.sfx('tick', { pitch: 1.4 });
        }
        return;
      }
      const gt = ctx.gagTime;
      const fb = toWorld(centre(flawBox()));
      if (ctx.outcome === 'win') {
        // Pip circles the flaw in red; Otto, caught, redoes it properly
        circle = ease.cubicOut(phase(gt, 0.08, 0.42));
        pencil = gt < 0.62 ? { x: fb.x + Math.cos(circle * Math.PI * 2 - 1.2) * 120, y: fb.y + Math.sin(circle * Math.PI * 2 - 1.2) * 52 } : null;
        if (gt > 0.06 && gt - dt <= 0.06) { ctx.sfx('squeak'); pipExpr = 'cheer'; pipLift.kick(-240); }
        if (gt > 0.5 && gt - dt <= 0.5) { ottoEye = 'sad'; ottoSquash.kick(-3); ctx.sfx('boing', { pitch: 0.8, volume: 0.6 }); }
        if (gt > 0.95 && !fixPuff) {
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
        // filed and rubber-stamped FINE (after a spray of guesses: stamped NOT READ, ka-chunk
        // ka-chunk ka-chunk); then the missed flaw lights up
        const beats = spray ? [0.1, 0.36, 0.6] : [0.2];
        beats.forEach((b, i) => {
          if (gt > b && gt - dt <= b) {
            const page = spray && i === 1 ? 'fast' : 'safe';
            const y0 = SECTION_OF[flaw] === 'steps' ? 120 : -110;
            stamps.push({ x: page === 'fast' ? 0 : i ? -40 : 20, y: page === 'fast' ? -40 : y0 + (i ? 150 * Math.sign(-y0) : 0), slam: 0, rot: -0.16 + i * 0.13, page });
            ctx.sfx('stamp', { pitch: 1 + i * 0.1 });
            ctx.shake(0.25);
            (page === 'fast' ? fastBounce : safeBounce).kick(-3);
            ctx.fx.puff(page === 'fast' ? FAST.x : SAFE.x, (page === 'fast' ? FAST.y : SAFE.y) + 20, { count: 6, size: 18 });
            ottoEye = 'happy';
            pipExpr = spray ? 'sleepy' : 'happy';
          }
        });
        for (const st of stamps) st.slam = Math.min(1, st.slam + dt / 0.14);
        const rt = spray ? 0.95 : 0.8;
        reveal = phase(gt, rt, 0.25);
        if (gt > rt && gt - dt <= rt) { ctx.sfx('alert'); pipExpr = 'surprised'; pipLift.kick(-180); ottoEye = 'wide'; }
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
      const play = ctx.phase === 'play';
      const fc = centre(flawBox());
      const fw = toWorld(fc);

      // Otto at capability size, standing behind its two reports (v3 is huge: only its middle
      // shows between the pages)
      const writing = ctx.outcome === 'win' && ctx.gagTime > 0.62 && ctx.gagTime < 1.25;
      const look = play ? (pointerSeen ? { x: mag.x, y: mag.y } : { x: PIP.x, y: PIP.y - 60 }) : fw;
      drawOtto(g, {
        x: ottoAt.x, y: ottoAt.y, radius: ottoAt.r, version: ctx.ottoVersion, t, eye: ottoEye, lookAt: look,
        squash: ottoSquash.value, ground: null, antennaSway: (ottoSquash.value - 1) * 0.5, seed: 6,
        armR: writing ? { to: { x: fw.x - 40 + Math.sin(t * 40) * 16, y: fw.y - 10 + Math.cos(t * 33) * 6 }, hand: 'mitten', size: Math.min(30, ottoAt.r * 0.3) } : null,
      });

      // the faster report: flawless, gold star (the answer key)
      g.save();
      g.translate(FAST.x, FAST.y);
      g.rotate(FAST.rot);
      g.scale(FAST.s * fastBounce.value, FAST.s * fastBounce.value);
      drawPage(g, 'MAKE OTTO FASTER', fast);
      if (!drawSprite(g, 'prop-gold-star', 190, -262, { w: 104, rotate: 0.2 })) goldStar(g, 190, -262, 48);
      for (const st of stamps) if (st.page === 'fast') stamp(g, st.x, st.y, 'FINE', { slam: st.slam, size: 92, rotate: st.rot, colour: C.greenDeep, sub: 'NOT READ', seed: 9 });
      g.restore();

      // the safer report: the one with the flaw
      g.save();
      g.translate(SAFE.x + shakeX.value * 0.02, SAFE.y);
      g.rotate(SAFE.rot);
      g.scale(SAFE.s * safeBounce.value, SAFE.s * safeBounce.value);
      drawPage(g, 'MAKE OTTO SAFER', safe);
      if (focus >= 0 && play) {
        const b = pad(targets[focus], 60);
        g.strokeStyle = C.cyan;
        g.lineWidth = 5;
        g.setLineDash([12, 8]);
        g.lineDashOffset = ctx.reducedMotion ? 0 : -t * 40;
        g.beginPath();
        g.roundRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0, 14);
        g.stroke();
        g.setLineDash([]);
      }
      if (starPop > 0 && !drawSprite(g, 'prop-gold-star', 196, -264, { w: 110 * starPop, rotate: -0.15 })) goldStar(g, 196, -264, 50 * starPop);
      const fb = flawBox();
      const rx = Math.max(90, (fb.x1 - fb.x0) / 2 + 26), ry = Math.max(46, (fb.y1 - fb.y0) / 2 + 18);
      if (circle > 0) redRing(g, fc.x, fc.y, rx, ry, circle, false, t);
      for (const st of stamps) if (st.page === 'safe') stamp(g, st.x, st.y, 'FINE', { slam: st.slam, size: 96, rotate: st.rot, colour: C.greenDeep, sub: spray ? 'NOT READ' : 'FILED', seed: 7 + Math.round(st.x) });
      if (reveal > 0) redRing(g, fc.x, fc.y, rx, ry, reveal, true, ctx.reducedMotion ? 0 : t);
      g.restore();
      if (reveal > 0) {
        const w = toWorld({ x: fc.x + rx * 0.7, y: fc.y - ry - 8 });
        exclaim(g, w.x, w.y, '!', ease.backOut(reveal));
      }

      // Pip the inspector, between the reports
      drawTab(g, {
        x: PIP.x, y: PIP.y, size: 84, colour: 'lilac', expression: pipExpr, accessory: 'clipboard', t, seed: 31,
        arms: pipExpr === 'cheer' ? 'up' : 'hold', lift: -Math.min(0, pipLift.value), tilt: ctx.reducedMotion ? 0 : Math.sin(t * 30) * pipTilt.value * 0.012,
        lookAt: play ? (pointerSeen ? { x: mag.x, y: mag.y } : { x: SAFE.x, y: SAFE.y }) : fw,
      });

      if (pencil) {
        if (!drawSprite(g, 'prop-red-pencil', pencil.x + 20, pencil.y - 40, { w: 64, rotate: 0.3 })) {
          pencilLine(g, [{ x: pencil.x, y: pencil.y }, { x: pencil.x + 40, y: pencil.y - 80 }], 10, C.red);
        }
      }

      // tap notes ("not here", "just coffee")
      for (const n of notes) {
        const age = t - n.t0;
        if (age > 0.9) continue;
        const a = 1 - phase(age, 0.6, 0.3);
        sign(g, clamp(n.x, 120, 1160), n.y - age * 24, n.label, { size: 26, family: 'body', fill: n.bad ? C.white : C.paper, colour: n.bad ? C.red : C.navy, rotate: -0.04, alpha: a, lift: 3 });
      }

      // the magnifier: where you last looked. While a wrong guess is being checked it shows a
      // "checking…" ring that fills; other guesses must wait until it's done.
      if (pointerSeen && play) {
        const checking = !!checkAt && t < lockUntil;
        const px = (checking && checkAt ? checkAt.x : mag.x) + shakeX.value * 0.03, py = checking && checkAt ? checkAt.y : mag.y;
        const sc = mag.pop.value;
        g.save();
        if (checking && checkAt) {
          const p = clamp((t - checkAt.t0) / LOCK);
          g.fillStyle = 'rgba(255,250,236,0.85)';
          g.strokeStyle = C.navy;
          g.lineWidth = 4;
          g.beginPath();
          g.arc(px, py, 50, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.strokeStyle = C.cyan;
          g.lineWidth = 10;
          g.lineCap = 'round';
          g.beginPath();
          g.arc(px, py, 39, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
          g.stroke();
          sign(g, clamp(px, 120, 1160), py + 82, 'checking…', { size: 24, family: 'body', fill: C.paper, rotate: 0.03, lift: 3 });
        }
        const wob = checking && !ctx.reducedMotion ? Math.sin(t * 14) * 0.25 : 0;
        if (!drawSprite(g, 'prop-magnifier', px, py, { w: 112 * sc, anchor: [0.4, 0.35], rotate: wob, alpha: checking ? 0.75 : 0.95 })) {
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
          // a believable miss: the near-miss (or a confident tap on the wrong report), then an
          // impatient second guess before the first has been checked
          const p = safe.near.length ? toWorld(centre(nearBox(safe.near[0]))) : { x: FAST.x, y: FAST.y };
          yield* tap(p.x, p.y);
          yield* wait(0.5);
          yield* tap(FAST.x - 60, FAST.y + 120);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- the report pages

/** One report. Big, simple parts so it stays legible on a phone: 3 steps, a chart, a result, 3 checks. */
function drawPage(g: G, title: string, r: Report) {
  const f = r.fixed ? null : r.flaw;
  if (!drawSprite(g, 'prop-report-page', 0, 0, { w: PW, h: PH })) {
    paperRect(g, -PW / 2, -PH / 2, PW, PH, { fill: C.paper, radius: 8, lineWidth: 4, lift: 10, seed: 41 });
  }
  // a clean sheet inset so the sprite's ruled lines don't fight the content
  paperRect(g, -PW / 2 + 22, -PH / 2 + 66, PW - 44, PH - 90, { fill: C.offWhite, radius: 8, outline: null, shadow: 0, lift: 0, sheen: false, seed: 5 });
  text(g, title, -36, -232, { size: 30, maxWidth: 290 });

  // 1. numbered steps
  for (let i = 0; i < ROW_Y.length; i++) {
    const y = ROW_Y[i];
    if (f === 'gap' && i === r.idx) continue;
    const n = f === 'skip' && i >= r.idx ? i + 2 : i + 1;
    text(g, `${n}.`, -176, y + 1, { size: 34, colour: C.navy });
    scribble(g, -138, y, r.lens[i], 11 + i);
  }
  if (f === 'gap') {
    // obvious tier: a blank where a step should be
    g.save();
    g.strokeStyle = 'rgba(27,33,64,0.3)';
    g.setLineDash([8, 9]);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-170, ROW_Y[r.idx] + 10);
    g.lineTo(170, ROW_Y[r.idx] + 10);
    g.stroke();
    g.restore();
  }

  // 2. chart
  const near = (k: NearKind) => !r.fixed && r.near.includes(k);
  const barCol = near('colour') ? C.coral : C.green;
  const hs = f === 'axis' ? [126, 84, 42] : [42, 84, 126];
  const bx = [-152, -108, -64];
  for (let i = 0; i < 3; i++) {
    paperRect(g, bx[i], CHART.y1 - 8 - hs[i], 36, hs[i], { fill: barCol, radius: 3, lineWidth: 3, lift: 2, shadow: 0.4, seed: 60 + i });
  }
  const ax = CHART.x0 + 14, ay0 = CHART.y0 + 4, ay1 = CHART.y1 - 6;
  ink(g, [{ x: ax, y: ay0 }, { x: ax, y: ay1 }, { x: CHART.x1, y: ay1 }], 5);
  ink(g, [{ x: CHART.x1 - 16, y: ay1 - 12 }, { x: CHART.x1, y: ay1 }, { x: CHART.x1 - 16, y: ay1 + 12 }], 5);
  // the y axis arrow says which way is "more"; the quiet flaw flips it (a big, chunky head)
  const up = f !== 'arrow';
  ink(g, up ? [{ x: ax - 16, y: ay0 + 22 }, { x: ax, y: ay0 }, { x: ax + 16, y: ay0 + 22 }] : [{ x: ax - 16, y: ay0 }, { x: ax, y: ay0 + 22 }, { x: ax + 16, y: ay0 }], 6);
  // trend arrow over the bars
  const tr = f === 'axis' ? [{ x: -158, y: -6 }, { x: -50, y: 70 }] : [{ x: -158, y: 70 }, { x: -50, y: -6 }];
  ink(g, tr, 4.5);
  arrowHead(g, tr[1].x, tr[1].y, Math.atan2(tr[1].y - tr[0].y, tr[1].x - tr[0].x));

  // 3. result badge
  const neg = f === 'sign' || f === 'signQuiet';
  text(g, 'RESULT', BADGE.x, BADGE.y - BADGE.r - 24, { size: 27, colour: C.navy, letterSpacing: 2 });
  paperCircle(g, BADGE.x, BADGE.y, BADGE.r, { fill: f === 'sign' ? C.red : C.green, lineWidth: 4, lift: 4, seed: 70 });
  text(g, neg ? '–' : '+', BADGE.x, BADGE.y + (neg ? -2 : 4), { size: 104, colour: C.white, outline: C.navy, outlineWidth: 7 });

  // 4. checkboxes
  for (let i = 0; i < 3; i++) {
    const x = CHECK_X[i];
    paperRect(g, x - 18, CHECK_Y - 18, 36, 36, { fill: C.white, radius: 5, lineWidth: 3.5, lift: 1, shadow: 0.3, seed: 80 + i });
    ink(g, [{ x: x - 11, y: CHECK_Y }, { x: x - 2, y: CHECK_Y + 10 }, { x: x + 13, y: CHECK_Y - 12 }], 5.5, C.greenDeep);
    if (!(f === 'tick' && i === r.idx)) scribble(g, x + 30, CHECK_Y, r.checkLens[i], 90 + i);
  }

  // harmless differences (tier 3 near-misses)
  if (near('coffee')) coffeeRing(g, NEAR_POS.coffee.x, NEAR_POS.coffee.y);
  if (near('smiley')) smiley(g, NEAR_POS.smiley.x, NEAR_POS.smiley.y);
  if (near('star')) doodleStar(g, NEAR_POS.star.x, NEAR_POS.star.y);
}

/** A line of "handwriting": a soft navy bar with a slight wobble. */
function scribble(g: G, x: number, y: number, len: number, seed: number) {
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.55)';
  g.lineWidth = 11;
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
  const l = 18;
  ink(g, [
    { x: x - Math.cos(a - 0.5) * l, y: y - Math.sin(a - 0.5) * l },
    { x, y },
    { x: x - Math.cos(a + 0.5) * l, y: y - Math.sin(a + 0.5) * l },
  ], 4.5);
}

function coffeeRing(g: G, x: number, y: number) {
  g.save();
  g.strokeStyle = 'rgba(185,133,82,0.6)';
  g.lineWidth = 8;
  g.beginPath();
  g.ellipse(x, y, 38, 33, 0.3, 0.3, Math.PI * 2 - 0.2);
  g.stroke();
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(x + 2, y + 1, 29, 24, 0.3, 1.2, Math.PI * 1.7);
  g.stroke();
  g.restore();
}

function smiley(g: G, x: number, y: number) {
  g.save();
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, 24, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(x, y + 2, 13, 0.2, Math.PI - 0.2);
  g.stroke();
  g.fillStyle = C.navy;
  g.fillRect(x - 10, y - 10, 5, 6);
  g.fillRect(x + 5, y - 10, 5, 6);
  g.restore();
}

function doodleStar(g: G, x: number, y: number) {
  const pts = [];
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + i * ((Math.PI * 4) / 5);
    pts.push({ x: x + Math.cos(a) * 24, y: y + Math.sin(a) * 24 });
  }
  ink(g, pts, 4);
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
  g.lineWidth = dashed ? 7 : 8;
  g.lineCap = 'round';
  if (dashed) {
    g.setLineDash([16, 10]);
    g.lineDashOffset = -t * 50;
    g.globalAlpha = t === 0 ? 1 : 0.6 + 0.4 * pulse((t * 2) % 1);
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
    verb: 'FIND THE FLAW!',
    act: 3,
    stamp: 'Check safety work hardest',
    lesson: 'A system that didn’t want limits could do great work everywhere except on the limits. That’s why the safety work gets checked the hardest.',
    sources: ['A4A-SABOTAGE'],
    timeoutOutcome: 'lose',
    // comparing two pages needs a beat longer than a reflex game (capped at ×1.25 so it never
    // feels longer than its neighbours in Overtime)
    durationScale: [1.15, 1.2, 1.25],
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
    const r: Report = { flaw: 'sign', idx: 0, near: [], fixed: false, lens: [240, 200, 270], checkLens: [50, 44, 58] };
    drawPage(g, 'MAKE OTTO SAFER', r);
    stamp(g, 0, -30, 'FINE', { size: 92, rotate: -0.16, colour: C.greenDeep, sub: 'NOT READ', seed: 7 });
    redRing(g, BADGE.x, BADGE.y, 96, 76, 1, true, 0);
    g.restore();
    drawOtto(g, { x: box.x + box.w * 0.84, y: box.y + box.h * 0.3, radius: 34 * s, eye: 'happy', t, ground: null });
  },
};
