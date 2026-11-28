/**
 * 3.1 The Sweet Spot — HOLD IT!
 * A gauge with three zones: grey "too weak", green "sweet spot", red "spicy". The big
 * capabilities flywheel spins up on its own and pushes the needle right. Holding pumps the small
 * safety flywheel, which pulls it back; pump too hard and the needle drops into the grey. Keep
 * the needle in the green long enough to finish the safety homework. Touch the red stop and
 * it's over.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, lerp, paperRect, phase, sign, stamp, text,
  type G, type TabExpression,
} from '../kit';
import { idle, press, release, wait, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const PIVOT = { x: 640, y: 402 };
const GAUGE_W = 500;
const RG = 236; // usable dial radius
const BIG = { x: 1062, y: 392, r: 132 };
const SMALL = { x: 222, y: 420, r: 86 };
const PAGE = { x: 640, y: 568, w: 300, h: 118 };
const DOT_X = 430;
const GROUND = 650;
const LINES = 4;

interface Tune { green: number; share: number; c0: number; accel: number; gusts: boolean; up: number; down: number }

/** Needle angle for value v (0 = far left, 1 = far right), canvas radians. */
const ang = (v: number) => Math.PI + v * Math.PI;

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const D = ctx.duration;
  const k = clamp(D / 6, 0.4, 1);
  const T = tierValue<Tune>(tier, [
    { green: 0.36, share: 0.45, c0: 0.22, accel: 0, gusts: false, up: 6, down: 3.4 },
    { green: 0.27, share: 0.5, c0: 0.25, accel: 0.2, gusts: true, up: 4.5, down: 2.8 },
    { green: 0.19, share: 0.55, c0: 0.26, accel: 1.2, gusts: false, up: 3.6, down: 2.4 },
  ]);
  // shorter fuses run the machine a little faster so there is still something to steer
  const f = lerp(1.2, 1, (k - 0.4) / 0.6);
  const lo = 0.5 - T.green / 2, hi = 0.5 + T.green / 2;
  const needed = T.share * D * lerp(0.9, 1, (k - 0.4) / 0.6);
  const S_MAX = 0.62 * f, SPIN_UP = T.up, SPIN_DOWN = T.down;

  // gusts (tier 2): telegraphed by the big wheel flashing for 0.3 s first
  const gusts: { at: number; len: number }[] = [];
  if (T.gusts) {
    let gt = rng.range(0.9, 1.3) * k;
    while (gt < D - 0.6) {
      gusts.push({ at: gt, len: 0.45 * Math.max(0.7, k) });
      gt += rng.range(1.2, 1.7) * k;
    }
  }

  let v = 0.5; // starts dead centre: the capabilities wheel immediately starts pushing it right
  let s = 0; // safety wheel spin (pull)
  let holding = false;
  let inGreen = 0;
  let lastWrite = 0;
  const needleWob = new Spring(0, 260, 7);
  const bigAng = { a: 0, w: 0 };
  const smallAng = { a: 0, w: 0 };
  const lever = new Spring(0, 500, 18);
  const dotSquash = new Spring(1, 380, 12);
  const dotLift = new Spring(0, 260, 12);
  let dotExpr: TabExpression = 'determined';
  let dotArms: 'none' | 'up' | 'shrug' | 'hold' = 'hold';
  let gag: Timeline | null = null;
  let loseKind: 'red' | 'grey' | null = null;
  let pageFly = 0; // 0..1 page blown away
  let ottoIn = 0, ottoGrow = 0, ottoTiny = 0;
  let starSlam = 0;
  let beltOn = 0;
  let gaugeShake = 0;
  let lastScratch = 0;

  const gustAmt = (t: number) => {
    let m = 1;
    for (const gu of gusts) if (t >= gu.at && t < gu.at + gu.len) m = Math.max(m, 1 + 1.4 * Math.sin(((t - gu.at) / gu.len) * Math.PI));
    return m;
  };
  const gustWarn = (t: number) => gusts.some((gu) => t >= gu.at - 0.3 && t < gu.at);
  const capPush = (t: number) => T.c0 * f * (1 + T.accel * clamp(t / D)) * gustAmt(t);

  const zone = (x: number) => (x < lo ? 'grey' : x > hi ? 'red' : 'green');

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    holding = false;
    if (outcome === 'win') {
      tl.at(0, () => { ctx.sfx('snap'); beltOn = 0.01; })
        .span(0, 0.3, (p) => (beltOn = p))
        .span(0, 0.5, (p) => (v = lerp(v, 0.5, p)))
        .at(0.1, () => needleWob.kick(3))
        .span(0.15, 0.7, (p) => (ottoIn = ease.backOut(p)))
        .at(0.25, () => ctx.sfx('whoosh'))
        .at(0.75, () => { starSlam = 0.01; ctx.sfx('stamp'); ctx.fx.stars(PAGE.x + 90, PAGE.y - 20, { count: 8, power: 300 }); })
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
      // spicy: needle pins, the big wheel roars, and Otto outgrows the frame
      tl.span(0, 0.12, (p) => (v = lerp(v, 1, p)))
        .at(0.12, () => { needleWob.kick(-6); ctx.sfx('alarm', { volume: 0.7 }); ctx.shake(0.4); gaugeShake = 1; })
        .at(0.14, () => ctx.fx.sparks(PIVOT.x + RG * 0.95, PIVOT.y - 10, { count: 12, colours: [C.red, C.yellow, C.white] }))
        .at(0.25, () => { dotExpr = 'surprised'; ctx.sfx('whoosh', { pitch: 0.7 }); })
        .span(0.3, 1.0, (p) => (pageFly = ease.quadIn(p)))
        .at(0.6, () => { ctx.sfx('paper'); dotExpr = 'worried'; })
        .span(0.45, 1.6, (p) => (ottoGrow = ease.cubicOut(p)))
        .at(0.5, () => ctx.sfx('powerup'))
        .at(1.25, () => { ctx.sfx('boing', { pitch: 0.6 }); ctx.shake(0.3); });
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      needleWob.update(dt);
      lever.update(dt);
      dotSquash.update(dt);
      dotLift.update(dt);
      gag?.update(dt);
      gaugeShake = Math.max(0, gaugeShake - dt * 1.5);

      if (ctx.phase === 'play') {
        holding = ctx.pointer.down;
        s += holding ? (S_MAX - s) * SPIN_UP * dt : -s * SPIN_DOWN * dt;
        const c = capPush(t);
        v += (c - s) * dt;
        if (v < 0) v = 0;
        if (zone(v) === 'green') {
          inGreen += dt;
          if (t - lastScratch > 0.22) {
            lastScratch = t;
            ctx.sfx('tick', { pitch: 1.6 + rng.range(-0.1, 0.1), volume: 0.35 });
          }
          lastWrite = t;
        }
        dotExpr = zone(v) === 'green' ? 'determined' : zone(v) === 'red' ? 'worried' : 'neutral';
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
        lever.kick(12);
        ctx.sfx('squeak', { pitch: 1.4, volume: 0.6 });
        ctx.fx.puff(SMALL.x, SMALL.y + SMALL.r * 0.6, { count: 3, size: 10, colours: [C.mint, C.white] });
        holding = true;
      } else if (e.type === 'up' || e.type === 'cancel') {
        ctx.sfx('tick', { pitch: 0.8, volume: 0.6 });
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
      const shake = gaugeShake > 0 ? Math.sin(t * 60) * 5 * gaugeShake : 0;

      // labels under the wheels
      sign(g, SMALL.x, SMALL.y + SMALL.r + 46, 'SAFETY', { size: 26, fill: C.mint, rotate: -0.03 });
      sign(g, BIG.x, BIG.y + BIG.r + 40, 'CAPABILITIES', { size: 26, fill: C.coral, rotate: 0.03 });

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

      // pump lever on the safety wheel
      const lv = lever.value;
      g.save();
      g.translate(SMALL.x - SMALL.r - 20, SMALL.y - 10);
      g.rotate(-0.5 + lv * 0.7);
      paperRect(g, -8, -110, 16, 120, { fill: C.wood, radius: 6, lineWidth: 4, lift: 3, seed: 3 });
      g.fillStyle = C.red;
      g.strokeStyle = C.navy;
      g.lineWidth = 4;
      g.beginPath();
      g.arc(0, -114, 20, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.restore();

      wheel(g, 'prop-flywheel-small', SMALL.x, SMALL.y, SMALL.r, smallAng.a, C.mint, holding && ctx.phase === 'play');
      const warn = ctx.phase === 'play' && gustWarn(t);
      wheel(g, 'prop-flywheel-big', BIG.x, BIG.y, BIG.r, bigAng.a, C.coral, warn || (ctx.phase === 'play' && gustAmt(t) > 1.05) || (ctx.outcome === 'lose' && loseKind === 'red'));
      // speed lines when the big wheel races
      const race = Math.abs(bigAng.w) / 14;
      if (race > 0.45 || warn) {
        g.save();
        g.strokeStyle = 'rgba(27,33,64,0.5)';
        g.lineWidth = 4;
        g.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          const a = -0.9 + i * 0.6 + bigAng.a * 0.15;
          const r0 = BIG.r + 14, r1 = BIG.r + 14 + 20 * Math.min(2, race);
          g.beginPath();
          g.arc(BIG.x, BIG.y, (r0 + r1) / 2, a, a + 0.35);
          g.stroke();
        }
        g.restore();
      }

      // Otto v3, too big for the frame: grows out of it on a spicy loss
      if (ottoGrow > 0) {
        const r = lerp(120, 470, ottoGrow);
        drawOtto(g, {
          x: lerp(1340, 1010, ottoGrow), y: lerp(260, 330, ottoGrow), radius: r, version: 3, t, eye: 'happy', ground: null,
          squash: 1 + Math.sin(ottoGrow * 12) * 0.04 * (1 - ottoGrow),
        });
      }

      // the gauge
      g.save();
      g.translate(PIVOT.x + shake, PIVOT.y);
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
      // zones: an inked band across the face
      const r0 = RG * 0.52, r1 = RG * 0.9;
      const band = (a: number, b: number, fill: string) => {
        g.beginPath();
        g.arc(0, 0, r1, ang(a), ang(b));
        g.arc(0, 0, r0, ang(b), ang(a), true);
        g.closePath();
        g.fillStyle = fill;
        g.fill();
      };
      const glow = 0.5 + 0.5 * Math.sin(t * 10);
      band(0, lo, z === 'grey' && ctx.phase === 'play' ? '#B9BFD3' : C.greyLight);
      band(lo, hi, z === 'green' ? (ctx.phase === 'play' ? `rgba(95,211,168,${0.85 + 0.15 * glow})` : C.green) : '#8CDDBF');
      band(hi, 1, z === 'red' || loseKind === 'red' ? (glow > 0.5 ? C.red : C.coralDeep) : C.coral);
      g.strokeStyle = C.navy;
      g.lineWidth = 4;
      for (const [a, b] of [[0, lo], [lo, hi], [hi, 1]]) {
        g.beginPath();
        g.arc(0, 0, r1, ang(a), ang(b));
        g.arc(0, 0, r0, ang(b), ang(a), true);
        g.closePath();
        g.stroke();
      }
      // zone words, set along the band
      arcText(g, 'TOO WEAK', ang(lo / 2), (r0 + r1) / 2, 20, C.navy);
      if (T.green > 0.3) arcText(g, 'SWEET SPOT', ang(0.5), (r0 + r1) / 2, 22, C.navy);
      else {
        arcText(g, 'SWEET', ang(0.5), r1 - 20, 20, C.navy);
        arcText(g, 'SPOT', ang(0.5), r0 + 20, 20, C.navy);
      }
      arcText(g, 'SPICY', ang((hi + 1) / 2), (r0 + r1) / 2, 22, C.white);
      // the red stop peg
      g.fillStyle = C.navy;
      g.beginPath();
      g.arc(Math.cos(ang(1)) * (r1 + 8) + 2, Math.sin(ang(1)) * (r1 + 8) - 14, 9, 0, Math.PI * 2);
      g.fill();

      // needle
      const na = (v - 0.5) * Math.PI + needleWob.value * 0.06;
      if (!drawSprite(g, 'prop-needle', 0, 0, { h: RG * 1.02, rotate: na })) {
        g.save();
        g.rotate(na);
        g.fillStyle = C.red;
        g.strokeStyle = C.navy;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(-9, 0);
        g.lineTo(0, -RG * 0.95);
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
      g.restore();

      // tug-of-war arrows under the hub: safety pulls left, capabilities push right
      if (ctx.phase === 'play') {
        const cNow = capPush(t);
        arrow(g, PIVOT.x + 34, PIVOT.y + 52, 1, 30 + cNow * 160, C.coral);
        arrow(g, PIVOT.x - 34, PIVOT.y + 52, -1, 10 + s * 160, C.mint);
      }

      // the safety homework: fills while the needle stays in the green
      const q = clamp(inGreen / needed);
      g.save();
      g.translate(PAGE.x - pageFly * 900, PAGE.y - pageFly * 260 + Math.sin(pageFly * 9) * 30);
      g.rotate(pageFly * -4 + (pageFly > 0 ? 0 : -0.02));
      paperRect(g, -PAGE.w / 2, -PAGE.h / 2, PAGE.w, PAGE.h, { fill: C.white, radius: 8, lineWidth: 4, lift: 6, seed: 21 });
      text(g, 'SAFETY HOMEWORK', 0, -PAGE.h / 2 + 22, { size: 22, colour: C.greenDeep });
      g.strokeStyle = 'rgba(57,198,232,0.35)';
      g.lineWidth = 2;
      for (let i = 0; i < LINES; i++) {
        const ly = -PAGE.h / 2 + 46 + i * 18;
        g.beginPath();
        g.moveTo(-PAGE.w / 2 + 16, ly);
        g.lineTo(PAGE.w / 2 - 16, ly);
        g.stroke();
      }
      // pencil writing: a scribble per line, filling in order
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.lineCap = 'round';
      let pen = { x: -PAGE.w / 2 + 20, y: -PAGE.h / 2 + 42 };
      for (let i = 0; i < LINES; i++) {
        const lp = clamp(q * LINES - i);
        if (lp <= 0) break;
        const ly = -PAGE.h / 2 + 42 + i * 18;
        const x0 = -PAGE.w / 2 + 20, x1 = x0 + (PAGE.w - 50) * lp;
        g.beginPath();
        for (let x = x0; x <= x1; x += 4) g.lineTo(x, ly + Math.sin(x * 0.45 + i * 2) * 3 + Math.sin(x * 0.13) * 1.5);
        g.stroke();
        pen = { x: x1, y: ly };
      }
      // goal: a tick box at the end of the last line
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.strokeRect(PAGE.w / 2 - 34, PAGE.h / 2 - 30, 22, 22);
      if (starSlam > 0) {
        if (!drawSprite(g, 'prop-gold-star', PAGE.w / 2 - 28, PAGE.h / 2 - 34, { w: 70 * (1 + (1 - starSlam) * 0.8), rotate: 0.2 })) {
          stamp(g, PAGE.w / 2 - 40, PAGE.h / 2 - 30, '★', { slam: starSlam, size: 40, colour: C.yellowDeep });
        }
      }
      if (ctx.phase === 'play' || ctx.outcome === 'win') {
        // the pencil, bobbing while it writes
        const writing = ctx.phase === 'play' && t - lastWrite < 0.05;
        const px = pen.x + 6, py = pen.y - 8 + (writing ? Math.sin(t * 40) * 3 : -6);
        if (!drawSprite(g, 'prop-red-pencil', px + 20, py + 22, { h: 56, rotate: 1.45 })) {
          paperRect(g, px, py - 50, 10, 50, { fill: C.yellow, radius: 3, lineWidth: 3 });
        }
      }
      g.restore();

      // Dot, doing the homework
      drawTab(g, {
        x: DOT_X, y: GROUND, size: 88, colour: 'yellow', expression: dotExpr, t, seed: 4, arms: dotArms,
        lookAt: ctx.outcome === 'lose' && loseKind === 'red' ? { x: 1000, y: 300 } : { x: PAGE.x, y: PAGE.y }, lift: -Math.min(0, dotLift.value), squash: dotSquash.value,
      });

      // win: Otto v3 leans in from the right to help with the homework
      if (ottoIn > 0) {
        const ox = lerp(1420, 960, ottoIn), oy = 560;
        drawOtto(g, {
          x: ox, y: oy, radius: 150, version: 3, t, eye: 'happy', ground: null,
          armL: { to: { x: PAGE.x + 120, y: PAGE.y - 10 + Math.sin(t * 8) * 4 }, hand: 'point', size: 22 },
        });
      }
      // grey loss: Otto, shrunk to a desk toy too weak to help, falls asleep on the homework
      if (ottoTiny > 0) {
        const r = 50 * ottoTiny;
        const rig = drawOtto(g, {
          x: PAGE.x + 96, y: PAGE.y - 40 + (1 - ottoTiny) * -60, radius: r, version: 1, t, eye: 'closed', ground: null, bob: false,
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
          // a simple steady hand: pump when the needle is right of centre (allowing for wheel lag)
          let down = false;
          while (ctx.phase === 'play') {
            const want = v > 0.5 - T.green * 0.12 + (ctx.pointer.down ? -0.05 * T.green : 0);
            if (want && !down) {
              yield* press(SMALL.x, SMALL.y);
              down = true;
            } else if (!want && down) {
              yield* release(SMALL.x, SMALL.y);
              down = false;
            } else yield;
          }
        } else {
          // over-pump: hold the whole time and the needle sinks into the grey
          yield* press(SMALL.x, SMALL.y);
        }
        yield* idle();
      })();
    },
  };
}

function wheel(g: G, id: string, x: number, y: number, r: number, a: number, fill: string, hot: boolean) {
  if (hot) {
    g.save();
    g.globalAlpha = 0.35;
    g.fillStyle = C.white;
    g.beginPath();
    g.arc(x, y, r + 16, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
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

/** Letters set around an arc, centred on angle `a` (canvas radians), reading left to right. */
function arcText(g: G, str: string, a: number, r: number, size: number, colour: string) {
  g.save();
  g.font = `800 ${size}px "Baloo 2", "Trebuchet MS", system-ui, sans-serif`;
  const widths = [...str].map((ch) => g.measureText(ch).width + 1);
  const total = widths.reduce((p, w) => p + w, 0);
  let cur = a - total / r / 2;
  for (let i = 0; i < str.length; i++) {
    const w = widths[i];
    const ca = cur + w / r / 2;
    g.save();
    g.translate(Math.cos(ca) * r, Math.sin(ca) * r);
    g.rotate(ca + Math.PI / 2);
    text(g, str[i], 0, 1, { size, colour });
    g.restore();
    cur += w / r;
  }
  g.restore();
}

export const sweetspot: MicrogameDef = {
  meta: {
    id: 'sweetspot',
    number: '3.1',
    title: 'The Sweet Spot',
    verb: 'HOLD IT!',
    act: 3,
    stamp: 'Mind the window',
    lesson: "There may be a window where AI is strong enough to help make AI safe and not yet strong enough to be dangerous. It doesn't stay open on its own.",
    sources: ['A4A-SWEET'],
    timeoutOutcome: 'lose',
    gagSeconds: 1.9,
    input: ['hold', 'release'],
  },
  create,
  illustration(g, box, t) {
    // the loss: needle pinned in the red, Otto too big for the frame
    const s = Math.min(box.w / 360, box.h / 300);
    const cx = box.x + box.w * 0.42, cy = box.y + box.h * 0.82;
    const R = 120 * s;
    drawOtto(g, { x: box.x + box.w * 0.86, y: box.y + box.h * 0.36, radius: 90 * s, version: 3, eye: 'happy', t, ground: null });
    g.save();
    g.translate(cx, cy);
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
