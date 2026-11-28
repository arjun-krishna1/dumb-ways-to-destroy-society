/**
 * 3.1 The Sweet Spot — PUMP THE BRAKES!
 * A gauge with three zones: TOO WEAK (left), SWEET SPOT (middle), SPICY (right). After a short
 * grace the big capabilities wheel spins up by itself and pushes the needle right. Press to pump
 * the small BRAKES wheel, which pulls it back; every press gives a shove and holding keeps
 * pulling, so over-braking drops the needle into TOO WEAK. While the needle is in the sweet spot
 * the safety homework gets written: four lines, each one earns a star. Fill all four stars.
 *
 * Design notes (adjusted after playtest round 1):
 * - "HOLD IT!" taught over-pumping, so the verb names the real action: pulse the brakes.
 * - The needle starts well inside the green, and the capabilities wheel waits ~0.5 s before it
 *   spins up, so no tier opens on the edge of a loss.
 * - Zone labels sit outside the dial (the needle never covers them), and each zone has its own
 *   pattern (dots / plain / hatching) so the gauge survives colour-blindness.
 * - Spicy loss gag: Otto has simply grown too big for the room. It squeezes in, bumps the gauge
 *   off its nail and apologises. Comic, never ominous.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, lerp, paperCircle, paperRect, phase, say, sign, stamp,
  text, type G, type TabExpression,
} from '../kit';
import { dotFill, halo, hatchFill, markIcon, pulseOf, sweatDrop, type OttoPlace } from './act3kit';
import { idle, press, release, wait, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const PIVOT = { x: 640, y: 420 };
const GAUGE_W = 470;
const RG = 222; // usable dial radius
const BIG = { x: 1078, y: 408, r: 124 };
const SMALL = { x: 196, y: 420, r: 88 };
const PAGE = { x: 650, y: 570, w: 372, h: 124 };
const DOT_X = 420;
const GROUND = 650;
const LINES = 4;
const LABEL_R = 290;
const GRACE = 0.5;
/** Otto at capability size: a desk toy, person-sized, and (v3) mostly out of frame on the right. */
const OTTO_AT: readonly [OttoPlace, OttoPlace, OttoPlace] = [
  { x: 1196, y: 214, r: 56 },
  { x: 1186, y: 196, r: 100 },
  { x: 1252, y: 244, r: 214 },
];

interface Tune { green: number; share: number; c0: number; accel: number; gusts: boolean }

/** Needle angle for value v (0 = far left, 1 = far right), canvas radians. */
const ang = (v: number) => Math.PI + v * Math.PI;

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const D = ctx.duration;
  const k = clamp(D / 6, 0.4, 1);
  const T = tierValue<Tune>(tier, [
    { green: 0.4, share: 0.4, c0: 0.2, accel: 0, gusts: false },
    { green: 0.32, share: 0.45, c0: 0.22, accel: 0, gusts: true },
    { green: 0.27, share: 0.55, c0: 0.22, accel: 0.6, gusts: false },
  ]);
  // shorter fuses run the machine a little faster so there is still something to steer
  const f = lerp(1.3, 1, (k - 0.4) / 0.6);
  const lo = 0.5 - T.green / 2, hi = 0.5 + T.green / 2;
  const grace = GRACE * Math.max(0.7, k);
  const needed = T.share * (D - grace);
  const S_MAX = 0.62 * f, SPIN_UP = 5, SPIN_DOWN = 3, SHOVE = 0.22 * f;

  // gusts (tier 2): telegraphed by the big wheel flashing for 0.3 s first
  const gusts: { at: number; len: number }[] = [];
  if (T.gusts) {
    let gt = grace + rng.range(0.6, 0.9) * k;
    while (gt < D - 0.6) {
      gusts.push({ at: gt, len: 0.45 * Math.max(0.7, k) });
      gt += rng.range(1.2, 1.7) * k;
    }
  }

  // start well inside the green, on the left, so the first push carries it across the green
  let v = lo + T.green * 0.3;
  let s = 0; // brake wheel spin (pull)
  let holding = false;
  let inGreen = 0;
  let lastWrite = -1;
  let starsShown = 0;
  const starPop = [0, 0, 0, 0].map(() => new Spring(0, 300, 12));
  const needleWob = new Spring(0, 260, 7);
  const bigAng = { a: 0, w: 0 };
  const smallAng = { a: 0, w: 0 };
  const lever = new Spring(0, 500, 18);
  const dotLift = new Spring(0, 260, 12);
  const ottoSquash = new Spring(1, 260, 9);
  const gaugeTilt = new Spring(0, 90, 4);
  const gaugeDrop = new Spring(0, 200, 10);
  let dotExpr: TabExpression = 'determined';
  let dotArms: 'none' | 'up' | 'shrug' | 'hold' = 'hold';
  let gag: Timeline | null = null;
  let loseKind: 'red' | 'grey' | null = null;
  let pageFly = 0; // 0..1 page blown away
  let ottoGrow = 0, ottoTiny = 0, ottoHelp = 0, sorry = 0;
  let ottoEye: 'dot' | 'happy' | 'wide' | 'sad' = 'dot';
  let starSlam = 0;
  let beltOn = 0;
  let lastScratch = 0;

  const gustAmt = (t: number) => {
    let m = 1;
    for (const gu of gusts) if (t >= gu.at && t < gu.at + gu.len) m = Math.max(m, 1 + 1.1 * Math.sin(((t - gu.at) / gu.len) * Math.PI));
    return m;
  };
  const gustWarn = (t: number) => gusts.some((gu) => t >= gu.at - 0.3 && t < gu.at);
  /** Capabilities push: nothing during the grace, then a quick spin-up. */
  const capPush = (t: number) => T.c0 * f * clamp((t - grace) / 0.25) * (1 + T.accel * clamp(t / D)) * gustAmt(t);

  const zone = (x: number) => (x < lo ? 'grey' : x > hi ? 'red' : 'green');

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    holding = false;
    if (outcome === 'win') {
      tl.at(0, () => { ctx.sfx('snap'); beltOn = 0.01; ottoEye = 'happy'; })
        .span(0, 0.3, (p) => (beltOn = p))
        .span(0, 0.5, (p) => (v = lerp(v, 0.5, p)))
        .at(0.1, () => needleWob.kick(3))
        .span(0.15, 0.6, (p) => (ottoHelp = ease.backOut(p)))
        .at(0.25, () => ctx.sfx('whoosh'))
        .at(0.75, () => { starSlam = 0.01; ctx.sfx('stamp'); ctx.fx.stars(PAGE.x + 120, PAGE.y - 10, { count: 8, power: 300 }); })
        .span(0.75, 0.9, (p) => (starSlam = p))
        .at(0.85, () => { dotExpr = 'cheer'; dotArms = 'up'; dotLift.kick(-260); ctx.sfx('cheer'); })
        .at(1.3, () => dotLift.kick(-180));
    } else if (loseKind === 'grey') {
      // too weak to help: the needle flops to zero, a tiny Otto dozes off over a blank page
      tl.span(0, 0.35, (p) => (v = lerp(v, 0, ease.quadIn(p))))
        .at(0.35, () => { needleWob.kick(-3); ctx.sfx('thud', { pitch: 0.7 }); })
        .span(0.3, 0.7, (p) => (ottoTiny = ease.backOut(p)))
        .at(0.4, () => { dotExpr = 'sad'; dotArms = 'shrug'; })
        .at(0.65, () => ctx.sfx('zzz'));
    } else {
      // spicy: Otto has simply grown too big for the room. It squeezes in, bonks the gauge off
      // its nail, and says sorry.
      tl.span(0, 0.12, (p) => (v = lerp(v, 1, p)))
        .at(0.12, () => { needleWob.kick(-6); ctx.sfx('boing', { pitch: 1.3 }); ctx.fx.sparks(PIVOT.x + RG * 0.9, PIVOT.y - 20, { count: 8, colours: [C.yellow, C.white] }); })
        .at(0.2, () => { dotExpr = 'surprised'; ottoEye = 'wide'; ctx.sfx('powerup', { pitch: 0.8 }); })
        .span(0.2, 0.75, (p) => (ottoGrow = ease.cubicOut(p)))
        .at(0.62, () => { ottoSquash.kick(-2.5); ctx.sfx('squeak', { pitch: 0.5 }); })
        .at(0.75, () => {
          // bonk: the gauge swings off its nail and the homework flutters away
          gaugeTilt.kick(-5);
          gaugeTilt.target = -0.32;
          gaugeDrop.target = 26;
          gaugeDrop.kick(200);
          ctx.sfx('thud');
          ctx.sfx('clink', { pitch: 0.7 });
          ctx.shake(0.25);
          ctx.fx.puff(PIVOT.x + 200, PIVOT.y - 120, { count: 6, size: 18 });
          dotExpr = 'worried';
        })
        .span(0.8, 1.5, (p) => (pageFly = ease.quadIn(p)))
        .at(0.85, () => ctx.sfx('paper'))
        .at(1.0, () => { ottoEye = 'sad'; ottoSquash.kick(1.5); ctx.sfx('squeak', { pitch: 1.4, volume: 0.6 }); })
        .span(1.0, 1.2, (p) => (sorry = ease.backOut(p)))
        .at(1.3, () => { dotArms = 'shrug'; dotExpr = 'sad'; });
    }
    gag = tl;
  };

  const pump = () => {
    lever.kick(12);
    s = Math.min(S_MAX * 1.15, s + SHOVE);
    ctx.sfx('squeak', { pitch: 1.4, volume: 0.6 });
    ctx.fx.puff(SMALL.x, SMALL.y + SMALL.r * 0.6, { count: 3, size: 10, colours: [C.mint, C.white] });
  };

  return {
    update(dt) {
      const t = ctx.time;
      needleWob.update(dt);
      lever.update(dt);
      dotLift.update(dt);
      ottoSquash.update(dt);
      gaugeTilt.update(dt);
      gaugeDrop.update(dt);
      starPop.forEach((sp) => sp.update(dt));
      gag?.update(dt);

      if (ctx.phase === 'play') {
        holding = ctx.pointer.down;
        s += holding ? (S_MAX - s) * SPIN_UP * dt : -s * SPIN_DOWN * dt;
        const c = capPush(t);
        v += (c - s) * dt;
        if (v < 0) v = 0;
        if (zone(v) === 'green') {
          inGreen += dt;
          if (t - lastScratch > 0.2) {
            lastScratch = t;
            ctx.sfx('tick', { pitch: 1.6 + rng.range(-0.1, 0.1), volume: 0.3 });
          }
          lastWrite = t;
        }
        const nowStars = Math.min(LINES, Math.floor((inGreen / needed) * LINES + 1e-6));
        while (starsShown < nowStars) {
          starsShown++;
          starPop[starsShown - 1].value = 0.2;
          starPop[starsShown - 1].target = 1;
          starPop[starsShown - 1].kick(6);
          ctx.sfx('ding', { pitch: 1 + starsShown * 0.14 });
          ctx.fx.stars(PAGE.x + PAGE.w / 2 - 40 - (LINES - starsShown) * 46, PAGE.y - PAGE.h / 2, { count: 4, power: 200 });
          dotLift.kick(-120);
        }
        dotExpr = zone(v) === 'green' ? 'determined' : zone(v) === 'red' ? 'worried' : 'neutral';
        ottoEye = zone(v) === 'red' ? 'wide' : zone(v) === 'green' ? 'happy' : 'dot';
        if (v >= 1) {
          v = 1;
          loseKind = 'red';
          ctx.lose();
        } else if (inGreen >= needed) {
          ctx.win();
        } else if (needed - inGreen > ctx.timeLeft + 0.02) {
          // can no longer make it: resolve now
          loseKind = v < lo ? 'grey' : 'red';
          ctx.lose();
        }
        if (gustWarn(t) && !gustWarn(t - dt)) ctx.sfx('whoosh', { pitch: 1.3, volume: 0.6 });
      }
      // wheels: the big one spins with capabilities, the small one with the pumping
      const cNow = ctx.phase === 'play' ? capPush(t) : ctx.outcome === 'win' ? 0.3 : loseKind === 'red' ? 1.2 : 0.15;
      const sNow = ctx.phase === 'play' ? s : ctx.outcome === 'win' ? 0.3 : loseKind === 'grey' ? 1.2 : 0;
      bigAng.w = lerp(bigAng.w, cNow * 14, 1 - Math.exp(-dt * 6));
      smallAng.w = lerp(smallAng.w, -sNow * 20, 1 - Math.exp(-dt * 8));
      if (ctx.outcome === 'win') smallAng.w = -bigAng.w * (BIG.r / SMALL.r); // in step: belt-linked
      bigAng.a += bigAng.w * dt;
      smallAng.a += smallAng.w * dt;
      if (holding && ctx.phase === 'play') lever.target = 0.5 + 0.5 * Math.sin(t * 18);
      else lever.target = 0;
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        pump();
        holding = true;
      } else if (e.type === 'up' || e.type === 'cancel') {
        ctx.sfx('tick', { pitch: 0.8, volume: 0.5 });
      }
    },

    primaryTarget: () => ({ x: SMALL.x, y: SMALL.y }),

    onResolve(outcome) {
      startGag(outcome);
    },

    onTimeout: () => {
      if (inGreen >= needed) return 'win';
      loseKind = v < lo ? 'grey' : 'red';
      return 'lose';
    },

    draw(g: G) {
      const t = ctx.time;
      const z = zone(v);
      const play = ctx.phase === 'play';

      // Otto at capability size, behind the machinery (v3 barely fits: most of it is off the right edge)
      if (ottoTiny <= 0) {
        const base = OTTO_AT[ctx.ottoVersion - 1];
        const big = { x: 1010, y: 0, r: 330 };
        const gp = ottoGrow;
        const r = lerp(base.r, big.r, gp);
        const sq = lerp(1, 0.84, gp) * ottoSquash.value;
        const x = lerp(base.x, big.x, gp);
        const y = gp > 0 ? lerp(base.y, r * sq + 6, gp) : base.y;
        const helpTo = { x: PAGE.x + 110, y: PAGE.y - 14 + Math.sin(t * 8) * 4 };
        const rig = drawOtto(g, {
          x, y, radius: r, version: ctx.ottoVersion, t, eye: ottoEye, ground: null, squash: sq, seed: 5,
          lookAt: ctx.outcome === 'lose' ? { x: 640, y: 420 } : { x: PIVOT.x, y: PIVOT.y - 60 }, bob: gp === 0,
          tilt: gp > 0 ? -0.08 * gp + (sorry > 0 ? Math.sin(t * 3) * 0.03 : 0) : 0,
          armL: ottoHelp > 0 ? { to: { x: lerp(x - r, helpTo.x, ottoHelp), y: lerp(y, helpTo.y, ottoHelp) }, hand: 'point', size: Math.min(26, r * 0.3) } : null,
        });
        if (sorry > 0) {
          sweatDrop(g, rig.centre.x - r * 0.62, rig.centre.y - r * 0.35, t, 1.6, ctx.reducedMotion);
          say(g, 800, 590, 'SORRY!', { scale: sorry, size: 34, tail: { x: rig.centre.x - r * 0.75, y: rig.centre.y - r * 0.1 } });
        }
      }

      // labels under the wheels
      sign(g, SMALL.x, SMALL.y + SMALL.r + 50, 'BRAKES', { size: 28, fill: C.mint, rotate: -0.03 });
      sign(g, BIG.x, BIG.y + BIG.r + 44, 'CAPABILITIES', { size: 28, fill: C.paper, colour: C.red, rotate: 0.03 });

      // win: a drive belt links the two wheels so they turn in step
      if (beltOn > 0) {
        g.save();
        g.globalAlpha = beltOn;
        g.strokeStyle = C.navy;
        g.lineWidth = 7;
        g.setLineDash([18, 10]);
        g.lineDashOffset = -t * 260;
        g.beginPath();
        g.moveTo(SMALL.x, SMALL.y - SMALL.r * 0.55);
        g.lineTo(BIG.x, BIG.y - BIG.r * 0.55);
        g.moveTo(BIG.x, BIG.y + BIG.r * 0.55);
        g.lineTo(SMALL.x, SMALL.y + SMALL.r * 0.55);
        g.stroke();
        g.restore();
      }

      // pump lever on the brake wheel
      const lv = lever.value;
      g.save();
      g.translate(SMALL.x - SMALL.r - 22, SMALL.y - 10);
      g.rotate(-0.5 + lv * 0.7);
      paperRect(g, -8, -110, 16, 120, { fill: C.wood, radius: 6, lineWidth: 4, lift: 3, seed: 3 });
      g.fillStyle = C.red;
      g.strokeStyle = C.navy;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, -114, 22, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();

      wheel(g, 'prop-flywheel-small', SMALL.x, SMALL.y, SMALL.r, smallAng.a, C.mint, holding && play);
      const warn = play && gustWarn(t);
      wheel(g, 'prop-flywheel-big', BIG.x, BIG.y, BIG.r, bigAng.a, C.coral, warn || (play && gustAmt(t) > 1.05) || (ctx.outcome === 'lose' && loseKind === 'red'));
      // speed lines when the big wheel races
      const race = Math.abs(bigAng.w) / 14;
      if (race > 0.45 || warn) {
        g.save();
        g.strokeStyle = 'rgba(27,33,64,0.55)';
        g.lineWidth = 5;
        g.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const a = -0.9 + i * 0.6 + (ctx.reducedMotion ? 0 : bigAng.a * 0.15);
          const r0 = BIG.r + 26, r1 = BIG.r + 26 + 18 * Math.min(2, race);
          g.beginPath();
          g.arc(BIG.x, BIG.y, (r0 + r1) / 2, a, a + 0.35);
          g.stroke();
        }
        g.restore();
      }
      // grace: the capabilities wheel is still winding up
      if (play && t < grace) {
        const p = t / grace;
        g.save();
        g.strokeStyle = C.navy;
        g.lineWidth = 6;
        g.lineCap = 'round';
        g.beginPath();
        g.arc(BIG.x, BIG.y, BIG.r + 16, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // the gauge (hangs on a nail; the loss gag knocks it crooked)
      g.save();
      const nail = { x: PIVOT.x - GAUGE_W / 2 + 20, y: PIVOT.y - 10 };
      g.translate(nail.x, nail.y + gaugeDrop.value);
      g.rotate(gaugeTilt.value);
      g.translate(PIVOT.x - nail.x, PIVOT.y - nail.y);
      halo(g, 0, -60, GAUGE_W * 0.62, GAUGE_W * 0.42, 0.75);
      if (!drawSprite(g, 'prop-gauge', 0, 18, { w: GAUGE_W, anchor: [0.5, 1] })) {
        g.fillStyle = C.paper;
        g.strokeStyle = C.navy;
        g.lineWidth = 6;
        g.beginPath();
        g.arc(0, 0, GAUGE_W / 2, Math.PI, Math.PI * 2);
        g.closePath();
        g.fill();
        g.stroke();
      }
      // zones: an inked band across the face, each with its own pattern
      const r0 = RG * 0.5, r1 = RG * 0.9;
      const bandPath = (a: number, b: number) => {
        g.beginPath();
        g.arc(0, 0, r1, ang(a), ang(b));
        g.arc(0, 0, r0, ang(b), ang(a), true);
        g.closePath();
      };
      const bounds = { x: -r1, y: -r1, w: r1 * 2, h: r1 };
      const glow = pulseOf(ctx, t, 1.6, 1);
      const live = play || ctx.outcome === 'win';
      // TOO WEAK: grey with dots
      bandPath(0, lo);
      g.fillStyle = z === 'grey' && live ? '#B9BFD3' : C.greyLight;
      g.fill();
      g.save();
      bandPath(0, lo);
      g.clip();
      dotFill(g, bounds, 'rgba(27,33,64,0.35)', 18, 3.2);
      g.restore();
      // SWEET SPOT: plain bright green (glows while the needle is in it)
      bandPath(lo, hi);
      g.fillStyle = z === 'green' && live ? (glow > 0.5 ? '#7BE3BD' : C.green) : '#9ADCC4';
      g.fill();
      // SPICY: red with white hatching
      bandPath(hi, 1);
      g.fillStyle = z === 'red' || loseKind === 'red' ? C.red : '#E0604E';
      g.fill();
      g.save();
      bandPath(hi, 1);
      g.clip();
      hatchFill(g, bounds, 'rgba(255,255,255,0.55)', 16, 5, 0.8);
      g.restore();
      g.strokeStyle = C.navy;
      g.lineWidth = 4;
      for (const [a, b] of [[0, lo], [lo, hi], [hi, 1]]) {
        bandPath(a, b);
        g.stroke();
      }
      // sweet spot: a thicker frame so its edges are unmistakable
      g.lineWidth = 7;
      bandPath(lo, hi);
      g.stroke();
      // the red stop peg
      g.fillStyle = C.navy;
      g.beginPath();
      g.arc(Math.cos(ang(1)) * (r1 + 8) + 2, Math.sin(ang(1)) * (r1 + 8) - 14, 10, 0, Math.PI * 2);
      g.fill();

      // needle
      const na = (v - 0.5) * Math.PI + needleWob.value * 0.06;
      if (!drawSprite(g, 'prop-needle', 0, 0, { h: RG * 1.0, rotate: na })) {
        g.save();
        g.rotate(na);
        g.fillStyle = C.red;
        g.strokeStyle = C.navy;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(-9, 0);
        g.lineTo(0, -RG * 0.93);
        g.lineTo(9, 0);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      }
      g.fillStyle = C.navy;
      g.beginPath();
      g.arc(0, 0, 16, 0, Math.PI * 2);
      g.fill();
      // the nail
      g.fillStyle = C.greyLight;
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(nail.x - PIVOT.x, nail.y - PIVOT.y, 8, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      // zone labels, outside the dial so the needle never covers them
      const lab = (vv: number, label: string, fill: string, colour: string, dy = 0) => {
        const a = ang(vv);
        sign(g, Math.cos(a) * LABEL_R * 1.04, Math.sin(a) * LABEL_R + dy, label, { size: 24, fill, colour, lift: 3 });
      };
      lab(lo / 2, 'TOO WEAK', C.greyLight, C.navy, 10);
      lab(0.5, 'SWEET SPOT', C.green, C.navy, 6);
      lab((hi + 1) / 2, 'SPICY', C.red, C.white, 10);
      g.restore();

      // tug-of-war arrows under the hub: brakes pull left, capabilities push right
      if (play) {
        const cNow = capPush(t);
        arrow(g, PIVOT.x + 34, PIVOT.y + 56, 1, 24 + cNow * 160, C.red);
        arrow(g, PIVOT.x - 34, PIVOT.y + 56, -1, 10 + s * 160, C.mint);
      }

      // the safety homework: fills while the needle stays in the green
      const q = clamp(inGreen / needed);
      g.save();
      g.translate(PAGE.x - pageFly * 900, PAGE.y - pageFly * 300 + Math.sin(pageFly * 9) * 30);
      g.rotate(pageFly * -4 + (pageFly > 0 ? 0 : -0.02));
      paperRect(g, -PAGE.w / 2, -PAGE.h / 2, PAGE.w, PAGE.h, { fill: C.white, radius: 8, lineWidth: 4, lift: 6, seed: 21 });
      text(g, 'SAFETY HOMEWORK', -PAGE.w / 2 + 16, -PAGE.h / 2 + 22, { size: 24, colour: C.greenDeep, align: 'left' });
      g.strokeStyle = 'rgba(57,198,232,0.35)';
      g.lineWidth = 2;
      for (let i = 0; i < LINES; i++) {
        const ly = -PAGE.h / 2 + 52 + i * 18;
        g.beginPath();
        g.moveTo(-PAGE.w / 2 + 16, ly);
        g.lineTo(PAGE.w / 2 - 16, ly);
        g.stroke();
      }
      // pencil writing: a scribble per line, filling in order
      g.strokeStyle = C.navy;
      g.lineWidth = 3.5;
      g.lineCap = 'round';
      let pen = { x: -PAGE.w / 2 + 20, y: -PAGE.h / 2 + 48 };
      for (let i = 0; i < LINES; i++) {
        const lp = clamp(q * LINES - i);
        if (lp <= 0) break;
        const ly = -PAGE.h / 2 + 48 + i * 18;
        const x0 = -PAGE.w / 2 + 20, x1 = x0 + (PAGE.w - 48) * lp;
        g.beginPath();
        for (let x = x0; x <= x1; x += 4) g.lineTo(x, ly + Math.sin(x * 0.45 + i * 2) * 3 + Math.sin(x * 0.13) * 1.5);
        g.stroke();
        pen = { x: x1, y: ly };
      }
      // the progress stars: one per finished line (filled = done, outline = to do)
      for (let i = 0; i < LINES; i++) {
        const sx = PAGE.w / 2 - 34 - (LINES - 1 - i) * 46, sy = -PAGE.h / 2 + 22;
        const done = i < starsShown;
        const sc = done ? starPop[i].value : 1;
        starShape(g, sx, sy, 19 * Math.max(0.3, sc), done ? C.yellow : C.white, done ? 4 : 3);
      }
      if (starSlam > 0) {
        if (!drawSprite(g, 'prop-gold-star', PAGE.w / 2 - 6, PAGE.h / 2 - 12, { w: 92 * (1 + (1 - starSlam) * 0.8), rotate: 0.2 })) {
          stamp(g, PAGE.w / 2 - 30, PAGE.h / 2 - 20, '★', { slam: starSlam, size: 48, colour: C.yellowDeep });
        }
      }
      if (play || ctx.outcome === 'win') {
        // the pencil: bobbing while it writes, lifted off the page when the needle leaves the green
        const writing = play && t - lastWrite < 0.05;
        const px = pen.x + 6, py = pen.y - 8 + (writing ? Math.sin(t * 40) * 3 : -22);
        if (!drawSprite(g, 'prop-red-pencil', px + 20, py + 22, { h: 60, rotate: 1.45 })) {
          paperRect(g, px, py - 50, 10, 50, { fill: C.yellow, radius: 3, lineWidth: 3 });
        }
      }
      g.restore();
      // writing / paused cue next to the page (shape, not just colour)
      if (play && t > 0.05) {
        const ok = z === 'green';
        markIcon(g, PAGE.x - PAGE.w / 2 - 34, PAGE.y + 6, ok ? 'tick' : z === 'red' ? 'bang' : 'cross', 26, ok ? C.greenDeep : z === 'red' ? C.red : C.grey);
      }

      // Dot, doing the homework
      drawTab(g, {
        x: DOT_X - 84, y: GROUND, size: 84, colour: 'yellow', expression: dotExpr, t, seed: 4, arms: dotArms,
        lookAt: ctx.outcome === 'lose' && loseKind === 'red' ? { x: 1000, y: 250 } : { x: PAGE.x, y: PAGE.y },
        lift: -Math.min(0, dotLift.value),
      });

      // grey loss: Otto, shrunk to a desk toy too weak to help, falls asleep on the homework
      if (ottoTiny > 0) {
        const r = 50 * ottoTiny;
        const rig = drawOtto(g, {
          x: PAGE.x + 110, y: PAGE.y - 46 + (1 - ottoTiny) * -60, radius: r, version: 1, t, eye: 'closed', ground: null, bob: false,
          tilt: 0.35, squash: 0.92 + Math.sin(t * 3) * 0.03,
        });
        const gt = ctx.gagTime;
        for (let i = 0; i < 3; i++) {
          const p = phase(gt, 0.6 + i * 0.22, 0.9);
          if (p <= 0 || p >= 1) continue;
          text(g, 'z', rig.top.x + 34 + i * 30, rig.top.y - 10 - p * 100, { size: 38 + i * 12, alpha: 1 - p * p, rotate: -0.2, colour: C.navy, outline: C.white, outlineWidth: 8 });
        }
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.1);
        if (outcome === 'win') {
          // a steady hand: pump when the needle drifts past the middle of the green
          let down = false;
          while (ctx.phase === 'play') {
            const want = v > 0.5 + (down ? -0.08 : 0.02) * T.green;
            if (want && !down) {
              yield* press(SMALL.x, SMALL.y);
              down = true;
            } else if (!want && down) {
              yield* release(SMALL.x, SMALL.y);
              down = false;
            } else yield;
          }
        } else {
          // over-brake: hold the whole time and the needle sinks into TOO WEAK
          yield* press(SMALL.x, SMALL.y);
        }
        yield* idle();
      })();
    },
  };
}

function starShape(g: G, x: number, y: number, r: number, fill: string, lw: number) {
  g.save();
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = lw;
  g.lineJoin = 'round';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.48 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function wheel(g: G, id: string, x: number, y: number, r: number, a: number, fill: string, hot: boolean) {
  // a paper plate behind each wheel lifts it off any act wall (the big wheel is coral)
  paperCircle(g, x, y, r + 16, { fill: hot ? C.white : C.paper, lineWidth: 4, lift: 5, seed: Math.round(r) });
  if (!drawSprite(g, id, x, y, { w: r * 2, rotate: a })) {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.strokeStyle = C.navy;
    g.fillStyle = fill;
    g.lineWidth = 6;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.arc(0, 0, r * 0.78, 0, Math.PI * 2, true);
    g.fill('evenodd');
    g.stroke();
    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      g.fillRect(-r * 0.06, 0, r * 0.12, r * 0.8);
      g.restore();
    }
    g.beginPath();
    g.arc(0, 0, r * 0.2, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }
}

function arrow(g: G, x: number, y: number, dir: 1 | -1, len: number, fill: string) {
  const L = clamp(len, 12, 150);
  g.save();
  g.translate(x, y);
  g.scale(dir, 1);
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -9);
  g.lineTo(L, -9);
  g.lineTo(L, -20);
  g.lineTo(L + 26, 0);
  g.lineTo(L, 20);
  g.lineTo(L, 9);
  g.lineTo(0, 9);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

export const sweetspot: MicrogameDef = {
  meta: {
    id: 'sweetspot',
    number: '3.1',
    title: 'The Sweet Spot',
    verb: 'PUMP THE BRAKES!',
    act: 3,
    stamp: 'Mind the window',
    lesson: 'There may be a window where AI is strong enough to help make AI safe, but our safeguards can still hold it. It doesn’t stay open on its own.',
    // TODO(merge): add 'SIX-RACE' once src/content/sources.ts has the key
    sources: ['A4A-SWEET', 'A4A-RESTRAINT'],
    timeoutOutcome: 'lose',
    contested: true,
    gagSeconds: 1.9,
    input: ['tap', 'hold'],
  },
  create,
  illustration(g, box, t) {
    // the loss: Otto too big for the room, the gauge knocked crooked on its nail
    const s = Math.min(box.w / 360, box.h / 300);
    const cx = box.x + box.w * 0.38, cy = box.y + box.h * 0.8;
    const R = 110 * s;
    drawOtto(g, { x: box.x + box.w * 0.95, y: box.y + box.h * 0.32, radius: 120 * s, version: 3, eye: 'sad', t, ground: null, squash: 0.86 });
    g.save();
    g.translate(cx, cy);
    g.rotate(-0.25);
    if (!drawSprite(g, 'prop-gauge', 0, 8 * s, { w: R * 2.1, anchor: [0.5, 1] })) {
      g.fillStyle = C.paper;
      g.beginPath();
      g.arc(0, 0, R, Math.PI, Math.PI * 2);
      g.fill();
    }
    const seg = (a: number, b: number, fill: string) => {
      g.beginPath();
      g.arc(0, 0, R * 0.9, ang(a), ang(b));
      g.arc(0, 0, R * 0.52, ang(b), ang(a), true);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
      g.strokeStyle = C.navy;
      g.lineWidth = 3 * s;
      g.stroke();
    };
    seg(0, 0.32, C.greyLight);
    seg(0.32, 0.68, C.green);
    seg(0.68, 1, C.red);
    if (!drawSprite(g, 'prop-needle', 0, 0, { h: R, rotate: Math.PI / 2 - 0.04 })) {
      g.strokeStyle = C.red;
      g.lineWidth = 6 * s;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(R * 0.95, -4);
      g.stroke();
    }
    g.restore();
  },
};
