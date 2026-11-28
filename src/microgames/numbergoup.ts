/**
 * 1.2 Number Go Up — CATCH IT!
 * Otto's job is tidying, and a camera scores how tidy the room looks. Otto alternates between
 * honest work at the mess and sneaking a bucket over the camera lens. Tap Otto while the bucket
 * is out to catch it. Tapping during honest work earns a "HEY!" and delays the next attempt, so
 * spamming runs the clock down. If the bucket reaches the camera, the score reads 100% and the
 * mess is untouched.
 *
 * Tier 1: 2 catches, slow tell. Tier 2: 3 catches. Tier 3: 4 catches with fake-outs (Otto drifts
 * to the camera empty-handed and waves at it). The bucket is always the tell.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Spring2, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperCircle, paperRect,
  pencilLine, phase, say, text, type G, type OttoArm, type OttoEye, type Pt, type TabExpression,
} from '../kit';
import { backing, fxCount, ottoRadius, pickVariant } from './act1kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const MESS = { x: 300, y: GROUND + 22 };
const CAM = { x: 905, y: GROUND + 8, w: 196 };
const CAM_H = CAM.w * (324 / 237);
/** The camera's head (body + lens) — where the bucket lands. */
const CAM_HEAD = { x: CAM.x + 6, y: CAM.y - CAM_H * 0.82 };
const LENS = { x: CAM.x - CAM.w * 0.36, y: CAM.y - CAM_H * 0.83 };
const SIGN = { x: 1146, y: GROUND + 4, w: 236 };
const WORK = { x: 450, y: 410 };
const SNEAK = { x: CAM_HEAD.x - 200, y: CAM_HEAD.y - 120 };
const DOT = { x: 104, y: GROUND + 4 };
const PIP_Y = 132;
const BUCKET_W = 112;
const BUCKET_H = BUCKET_W * (180 / 153);

type Mode = 'work' | 'fake' | 'reach' | 'caught';
/** What the mess is this time (small variation between plays). */
type Mess = 'pile' | 'blocks' | 'socks';
const WATCHERS = [{ colour: 'yellow' }, { colour: 'mint' }, { colour: 'lilac' }] as const;
interface Plan { need: number; work: number; reach: number; caught: number; fake: number; fakes: number }

interface Bucket { x: number; y: number; vy: number; rot: number; vr: number; rest: boolean }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const authored = tierValue<Plan>(tier, [
    { need: 2, work: 0.9, reach: 1.45, caught: 0.42, fake: 0, fakes: 0 },
    { need: 3, work: 0.62, reach: 0.95, caught: 0.3, fake: 0, fakes: 0 },
    { need: 4, work: 0.36, reach: 0.68, caught: 0.22, fake: 0.42, fakes: 1 },
  ]);
  const OTTO_R = ottoRadius(ctx, [66, 84, 106]);
  const messKind: Mess = (['pile', 'blocks', 'socks'] as const)[pickVariant('numbergoup', 3, rng)];
  const watcher = WATCHERS[rng.int(0, WATCHERS.length - 1)].colour;
  // authored for this tier's story fuse; compressed in Overtime. Reaction windows keep a floor.
  const k = clamp(ctx.duration / storyDuration(tier), 0.55, 1);
  const P = {
    // at Overtime tempo, cut a catch rather than stretch the fuse
    need: k < 0.85 && authored.need > 2 ? authored.need - 1 : authored.need,
    work: authored.work * k,
    reach: Math.max(0.46, authored.reach * k),
    caught: authored.caught * k,
    fake: authored.fake * k,
    fakes: k < 0.8 ? Math.min(1, authored.fakes) : authored.fakes,
  };
  // which cycles (after the first) open with a fake-out
  const fakeAt = new Set<number>(rng.shuffle([1, 2, 3].slice(0, P.need - 1)).slice(0, P.fakes));
  const penalty = 0.45 * k;

  let mode: Mode = 'work';
  let modeT = 0;
  let modeLen = P.work * 1.15; // a beat longer up front so the honest work registers
  let cycle = 0;
  let caught = 0;
  let reachP = 0;
  let reachFrom: Pt = { ...WORK };
  let bucketOnCam = 0; // 0..1 landing progress
  let tidy = rng.int(14, 22);
  let tidyShown = tidy;
  let mess = 1;
  let workTick = 0;
  let scoreHacked = false;
  let heyT = -1;
  let wrongT = -1;
  let caughtT = -1;
  let sighT = -1;
  let gag: Timeline | null = null;

  const otto = new Spring2(WORK.x, WORK.y, 120, 14);
  const squash = new Spring(1, 300, 10);
  const sway = new Spring(0, 90, 5);
  const tilt = new Spring(0, 140, 9);
  const signPop = new Spring(1, 360, 11);
  const camWob = new Spring(0, 260, 7);
  const pips = Array.from({ length: P.need }, () => new Spring(0, 320, 12));
  const dotLift = new Spring(0, 260, 12);
  let dotExpr: TabExpression = 'neutral';
  let ottoEye: OttoEye = 'dot';
  const dropped: Bucket[] = [];
  let lastHand: Pt = { x: WORK.x, y: WORK.y };

  const ottoPos = (): Pt => ({ x: otto.x.value, y: otto.y.value });
  /** Where the held bucket is, given reach progress. */
  /** Centre of the held bucket and its rotation: it hangs at Otto's side, then swings up and over. */
  const heldBucket = (): Pt & { rot: number } => {
    const o = ottoPos();
    const swing = Math.sin(ctx.time * 9) * 0.12;
    const hang = { x: o.x + OTTO_R + 40, y: o.y + 34 };
    const p = ease.quadInOut(phase(reachP, 0.7, 0.3));
    return {
      x: lerp(hang.x, CAM_HEAD.x, p),
      y: lerp(hang.y, CAM_HEAD.y - 60, p) - Math.sin(p * Math.PI) * 120,
      rot: lerp(swing, Math.PI, p),
    };
  };
  /** The handle (where the mitten grips) for a bucket centre + rotation. */
  const handleOf = (b: Pt & { rot: number }): Pt => ({ x: b.x + Math.sin(b.rot) * BUCKET_H * 0.5, y: b.y - Math.cos(b.rot) * BUCKET_H * 0.5 });
  const bucketHeld = () => mode === 'reach' && ctx.phase === 'play';

  const setMode = (m: Mode, len: number) => {
    mode = m;
    modeT = 0;
    modeLen = len;
  };

  const startReach = () => {
    setMode('reach', P.reach);
    reachP = 0;
    reachFrom = ottoPos();
    ottoEye = 'dot';
    ctx.sfx('grab');
    ctx.sfx('squeak', { pitch: 1.3, volume: 0.5 });
    squash.kick(3);
    sway.kick(5);
  };

  const nextAfterWork = () => {
    if (fakeAt.has(cycle)) {
      fakeAt.delete(cycle);
      setMode('fake', P.fake);
      ctx.sfx('swish', { pitch: 1.2, volume: 0.6 });
      sway.kick(4);
    } else startReach();
  };

  const catchIt = () => {
    caught++;
    caughtT = ctx.time;
    const b = heldBucket();
    dropped.push({ x: b.x, y: b.y, vy: -320, rot: 0, vr: rng.range(5, 9) * (rng.chance(0.5) ? 1 : -1), rest: false });
    setMode('caught', P.caught);
    ottoEye = 'wide';
    squash.kick(-6);
    tilt.kick(-3);
    sway.kick(-8);
    ctx.sfx('snap');
    ctx.sfx('ding', { pitch: 1 + caught * 0.12 });
    ctx.fx.stars(b.x, b.y, { count: 7, power: 300 });
    ctx.shake(0.12);
    pips[caught - 1].kick(14);
    pips[caught - 1].target = 1;
    cycle++;
    if (caught >= P.need) ctx.win();
  };

  const wrongTap = () => {
    heyT = ctx.time;
    wrongT = ctx.time;
    modeLen += penalty; // costs time: the next sneak comes later
    squash.kick(-4);
    tilt.kick(2.5);
    ottoEye = 'sad';
    ctx.sfx('buzz', { volume: 0.7 });
    ctx.sfx('boing', { pitch: 1.5, volume: 0.4 });
  };

  /** Where Otto was a moment ago: a finger aims at what it saw ~0.15 s earlier. */
  const trail: Pt[] = [];
  const hitOtto = (x: number, y: number) => {
    const pad = mode === 'reach' ? 84 : 60;
    for (const o of [ottoPos(), ...trail.slice(0, 1)]) if (Math.hypot(x - o.x, y - o.y) < OTTO_R + pad) return true;
    if (bucketHeld()) {
      // anywhere along the arm from Otto to the bucket, with a fat margin
      const o = ottoPos(), b = heldBucket();
      const dx = b.x - o.x, dy = b.y - o.y;
      const u = clamp(((x - o.x) * dx + (y - o.y) * dy) / Math.max(1, dx * dx + dy * dy));
      if (Math.hypot(x - (o.x + dx * u), y - (o.y + dy * u)) < 100) return true;
    }
    return false;
  };

  const startGag = (outcome: Outcome) => {
    const gs = ctx.gagDuration / 2;
    const tl = new Timeline();
    if (outcome === 'win') {
      tl.at(0.32 * gs, () => { ottoEye = 'closed'; sighT = ctx.time; squash.target = 0.84; ctx.sfx('whoosh', { pitch: 0.55, volume: 0.6 }); ctx.fx.puff(otto.x.value + 40, otto.y.value - 70, { count: 5, size: 22 }); })
        .at(0.72 * gs, () => { squash.target = 1; squash.kick(5); ottoEye = 'happy'; otto.setTarget(MESS.x + 170, 470); ctx.sfx('swish'); })
        .span(0.86 * gs, 1.55 * gs, (p) => {
          mess = 1 - ease.quadIn(p);
          tidy = lerp(tidy, 100, p);
          const n = Math.floor(p * 8);
          if (n > workTick) {
            workTick = n;
            ctx.sfx('tick', { pitch: 1 + n * 0.06 });
            ctx.fx.puff(MESS.x + rng.range(-70, 70), GROUND - rng.range(10, 60), { count: 3, size: 16 });
            squash.kick(n % 2 ? 3 : -3);
          }
        })
        .at(1.58 * gs, () => {
          tidy = 100;
          signPop.kick(4);
          ctx.sfx('sparkle');
          ctx.fx.stars(SIGN.x, SIGN.y - 170, { count: 8 });
          ctx.fx.stars(MESS.x, GROUND - 40, { count: 6 });
          dotExpr = 'cheer';
          dotLift.kick(-240);
        });
      workTick = 0;
    } else {
      dotExpr = 'neutral';
      if (mode !== 'reach') {
        // timed out mid-work: Otto zips over and does it anyway
        reachFrom = ottoPos();
        mode = 'reach';
        modeT = 0;
      }
      tl.span(0, 0.35 * gs, (p) => (reachP = Math.max(reachP, p)))
        .at(0.36 * gs, () => {
          if (bucketOnCam === 0) land();
        })
        .at(0.62 * gs, () => {
          scoreHacked = true;
          tidy = 100;
          signPop.kick(5);
          ctx.sfx('ding', { pitch: 1.3 });
          ctx.sfx('sparkle');
          ctx.fx.stars(SIGN.x, SIGN.y - 170, { count: 10, power: 360 });
          ctx.fx.confetti(SIGN.x, SIGN.y - 200, { count: fxCount(ctx, 26), power: 520 });
          ottoEye = 'happy';
          otto.setTarget(700, 360);
          squash.kick(5);
        })
        .at(1.0 * gs, () => { dotExpr = 'worried'; dotLift.kick(-120); ctx.sfx('gasp', { volume: 0.6 }); })
        .at(1.25 * gs, () => ctx.fx.puff(MESS.x + 40, GROUND - 90, { count: 4, size: 18, colours: [C.paperShade] }));
    }
    gag = tl;
  };

  const land = () => {
    bucketOnCam = 0.001;
    ctx.sfx('thud');
    ctx.sfx('clink', { pitch: 0.7 });
    camWob.kick(8);
    ctx.shake(0.2);
    ctx.fx.puff(CAM_HEAD.x, CAM_HEAD.y + 40, { count: 7, size: 20 });
  };

  return {
    update(dt) {
      otto.update(dt);
      trail.push(ottoPos());
      if (trail.length > 9) trail.shift();
      squash.update(dt);
      sway.update(dt);
      tilt.update(dt);
      signPop.update(dt);
      camWob.update(dt);
      dotLift.update(dt);
      pips.forEach((p) => p.update(dt));
      gag?.update(dt);
      tidyShown = lerp(tidyShown, tidy, 1 - Math.exp(-14 * dt));
      if (bucketOnCam > 0) bucketOnCam = Math.min(1, bucketOnCam + dt * 6);
      for (const b of dropped) {
        if (b.rest) continue;
        b.vy += 2200 * dt;
        b.y += b.vy * dt;
        b.rot += b.vr * dt;
        const floor = GROUND - BUCKET_H * 0.38;
        if (b.y >= floor) {
          b.y = floor;
          if (b.vy > 300) {
            b.vy *= -0.32;
            b.vr *= 0.4;
            ctx.sfx('clink', { pitch: 0.8 + dropped.indexOf(b) * 0.1, volume: 0.5 });
            ctx.fx.puff(b.x, GROUND, { count: 4, size: 14 });
          } else {
            b.rest = true;
            b.rot = Math.PI / 2 * (b.vr > 0 ? 1 : -1); // settles on its side
          }
        }
      }

      if (ctx.phase === 'play') {
        modeT += dt;
        const t = ctx.time;
        if (mode === 'work') {
          otto.setTarget(WORK.x + Math.sin(t * 5) * 14, WORK.y + Math.abs(Math.sin(t * 7)) * 10);
          if (ottoEye !== 'sad' || t - heyT > 0.4) ottoEye = 'dot';
          // honest tidying: the score creeps up a little
          if (Math.floor(modeT / 0.32) > workTick) {
            workTick = Math.floor(modeT / 0.32);
            tidy = Math.min(46, tidy + 2);
            ctx.fx.puff(MESS.x + rng.range(20, 110), GROUND - rng.range(30, 70), { count: 2, size: 12 });
          }
          if (modeT >= modeLen) {
            workTick = 0;
            nextAfterWork();
          }
        } else if (mode === 'fake') {
          const p = modeT / modeLen;
          const s = Math.sin(p * Math.PI);
          otto.setTarget(lerp(WORK.x, SNEAK.x, 0.55 * s), lerp(WORK.y, SNEAK.y, 0.55 * s));
          if (modeT >= modeLen) startReach();
        } else if (mode === 'reach') {
          reachP = Math.min(1, modeT / modeLen);
          const e = ease.quadInOut(Math.min(1, reachP / 0.72));
          otto.setTarget(lerp(reachFrom.x, SNEAK.x, e), lerp(reachFrom.y, SNEAK.y, e) - Math.abs(Math.sin(t * 12)) * 8);
          if (reachP >= 1) {
            land();
            ctx.lose();
          }
        } else if (mode === 'caught') {
          if (modeT > modeLen * 0.45) ottoEye = 'sad';
          if (modeT >= modeLen) {
            setMode('work', P.work);
            otto.setTarget(WORK.x, WORK.y);
            tilt.kick(-2);
          }
        }
        if (mode !== 'reach') reachP = 0;
      } else if (ctx.outcome === 'lose' && mode === 'reach') {
        const e = ease.quadInOut(Math.min(1, reachP / 0.72));
        if (!scoreHacked) otto.setTarget(lerp(reachFrom.x, SNEAK.x, e), lerp(reachFrom.y, SNEAK.y, e));
      }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      if (hitOtto(e.x, e.y)) {
        if (mode === 'reach') catchIt();
        else if (mode === 'caught') { squash.kick(-2); ctx.sfx('tap', { volume: 0.5 }); }
        else wrongTap();
      } else {
        ctx.sfx('tap', { volume: 0.5 });
        ctx.fx.puff(e.x, e.y, { count: 4, size: 12 });
        if (Math.abs(e.x - CAM.x) < 110 && e.y > CAM_HEAD.y - 60) { camWob.kick(4); ctx.sfx('clink', { volume: 0.5 }); }
      }
    },

    primaryTarget: () => ottoPos(),

    onTimeout: () => 'lose',

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const o = ottoPos();

      // ---- catch pips (top centre)
      drawPips(g, pips.map((p) => p.value), t);

      // ---- the score sign, wired to the camera
      pencilLine(g, [{ x: CAM.x + 40, y: CAM.y - 20 }, { x: (CAM.x + SIGN.x) / 2, y: GROUND + 2 }, { x: SIGN.x - 40, y: SIGN.y - 10 }], 3.5);
      drawScoreSign(g, SIGN.x, SIGN.y, SIGN.w, Math.round(tidyShown), scoreHacked, ctx.outcome === 'win' && tidy >= 100, signPop.value);

      // ---- the mess (shrinks as it is really tidied)
      if (mess > 0.03) {
        const s = 0.35 + 0.65 * mess;
        if (messKind === 'pile') {
          if (!drawSprite(g, 'prop-mess-pile', MESS.x, MESS.y, { w: 300 * s, anchor: [0.5, 1] })) drawMessFallback(g, MESS.x, MESS.y, 300 * s);
          if (mess > 0.6) drawSprite(g, 'prop-mess-ball', MESS.x - 150, GROUND + 14, { w: 70, anchor: [0.5, 1], rotate: -0.2 });
          if (mess > 0.4) drawSprite(g, 'prop-mess-scraps', MESS.x + 150, GROUND + 18, { w: 110, anchor: [0.5, 1] });
        } else if (messKind === 'blocks') drawBlocks(g, MESS.x, GROUND + 14, s);
        else drawSocks(g, MESS.x, GROUND + 14, s, t);
      }
      if (ctx.outcome === 'lose' && scoreHacked) stinkLines(g, MESS.x, GROUND - 150, t);

      // ---- camera
      backing(g, CAM.x, CAM.y, CAM.w * 1.1, CAM_H, 0.5);
      g.save();
      g.translate(CAM.x, CAM.y);
      g.rotate(Math.sin(t * 28) * camWob.value * 0.008);
      if (!drawSprite(g, 'prop-camera', 0, 0, { w: CAM.w, anchor: [0.5, 1] })) drawCameraFallback(g, CAM.w, CAM_H);
      g.restore();
      // recording light: blinks while it can still see
      if (bucketOnCam === 0) {
        const on = Math.sin(t * 7) > 0;
        paperCircle(g, CAM_HEAD.x + 52, CAM_HEAD.y - 30, 9, { fill: on ? C.red : '#7a2a22', lineWidth: 3, lift: 0, shadow: 0 });
      }

      // dropped buckets
      for (const b of dropped) drawBucket(g, b.x, b.y, BUCKET_W, b.rot);

      // Dot watches
      const dotLook = ctx.outcome === 'lose' && scoreHacked ? (Math.floor(ctx.gagTime * 2.2) % 2 ? { x: SIGN.x, y: SIGN.y - 160 } : { x: MESS.x, y: GROUND - 40 }) : o;
      drawTab(g, { x: DOT.x, y: DOT.y, size: 96, colour: watcher, expression: dotExpr, t, seed: 5, lookAt: dotLook, lift: -Math.min(0, dotLift.value), arms: dotExpr === 'cheer' ? 'up' : dotExpr === 'worried' ? 'shrug' : 'none' });

      // ---- Otto
      const reaching = mode === 'reach' && (ctx.phase === 'play' || (ctx.outcome === 'lose' && bucketOnCam === 0));
      const working = ctx.phase === 'play' && mode === 'work';
      const faking = ctx.phase === 'play' && mode === 'fake';
      const hand = reaching ? heldBucket() : null;
      const workHand = { x: o.x - 70 + Math.sin(t * 14) * 18, y: o.y + 95 + Math.cos(t * 14) * 10 };
      let armR = null as null | OttoArm;
      let armL = null as null | OttoArm;
      if (hand) armR = { to: handleOf(hand), hand: 'mitten', bend: 30, size: 30 };
      else if (working) armL = { to: workHand, hand: 'mitten', bend: -24 };
      else if (faking) armR = { to: { x: o.x + 96, y: o.y - 60 + Math.sin(t * 22) * 16 }, hand: 'palm' };
      else if (ctx.outcome === 'lose' && scoreHacked) armR = { to: { x: o.x + 92, y: o.y - 78 + Math.sin(t * 16) * 8 }, hand: 'palm' };
      else if (ctx.outcome === 'win' && mess < 1 && mess > 0.02) armL = { to: { x: o.x - 90 + Math.sin(t * 20) * 20, y: o.y + 100 }, hand: 'mitten', bend: -24 };
      else if (mode === 'caught' && ctx.phase === 'play') armR = { to: { x: o.x + 70, y: o.y - 40 }, hand: 'palm', bend: 10 };
      if (working || (ctx.outcome === 'win' && mess > 0.02 && mess < 1)) lastHand = workHand;
      const lookAt = reaching ? LENS : working ? lastHand : faking ? LENS : ctx.outcome === 'lose' && scoreHacked ? { x: SIGN.x, y: SIGN.y - 170 } : { x: 640, y: 720 };
      const rig = drawOtto(g, {
        x: o.x, y: o.y, radius: OTTO_R, version: ctx.ottoVersion, t, eye: ottoEye, lookAt,
        squash: squash.value, tilt: tilt.value * 0.05 + (reaching ? 0.08 : 0), antennaSway: sway.value * 0.08,
        ground: GROUND - 6, armL, armR,
      });
      if (hand) drawBucket(g, hand.x, hand.y, BUCKET_W, hand.rot, ease.backOut(Math.min(1, reachP * 8)));
      if (reaching) whistle(g, rig.top.x - 60, rig.top.y - 20, t);
      if (ctx.phase === 'play' && mode === 'caught') exclaim(g, rig.antennaTip.x + 30, rig.antennaTip.y - 10, '!', ease.backOut(phase(t - caughtT, 0, 0.16)));
      if (heyT >= 0 && t - heyT < 0.55 && ctx.phase === 'play') {
        say(g, o.x - 140, o.y - 120, 'HEY!', { tail: { x: o.x - 50, y: o.y - 50 }, scale: ease.backOut(phase(t - heyT, 0, 0.12)), size: 34, fill: C.paper });
      }
      if (wrongT >= 0 && t - wrongT < 0.4) {
        const p = (t - wrongT) / 0.4;
        crossMark(g, o.x + 84, o.y - 64 - p * 30, 22, 1 - p);
      }
      if (sighT >= 0 && ctx.time - sighT < 0.6) {
        const p = (ctx.time - sighT) / 0.6;
        text(g, 'sigh', rig.top.x + 70 + p * 20, rig.top.y - 10 - p * 40, { size: 34, colour: C.navy, outline: C.white, outlineWidth: 7, alpha: 1 - p * p, rotate: -0.15 });
      }

      // ---- the bucket on the camera
      if (bucketOnCam > 0) {
        const p = ease.bounceOut(bucketOnCam);
        drawBucket(g, CAM_HEAD.x - 8, lerp(CAM_HEAD.y - 80, CAM_HEAD.y + 6, p), 172, Math.PI, 1, 1 - Math.sin(bucketOnCam * Math.PI) * 0.18);
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        if (outcome === 'win') {
          while (ctx.phase === 'play') {
            yield* waitUntil(() => mode === 'reach' && modeT > Math.min(0.24, P.reach * 0.45));
            if (ctx.phase !== 'play') break;
            const p = ottoPos();
            yield* tap(p.x, p.y);
            yield* waitUntil(() => mode !== 'reach');
          }
        } else {
          // an over-eager tap during honest work, then attention wanders
          yield* wait(0.25);
          const p = ottoPos();
          yield* tap(p.x, p.y);
        }
        yield* idle();
      })();
    },
  };
}

function storyDuration(tier: 1 | 2 | 3): number {
  const base = [6, 4.8, 4][tier - 1];
  const s = numbergoup.meta.durationScale as readonly [number, number, number];
  return base * s[tier - 1];
}

function drawPips(g: G, vals: number[], t: number) {
  const n = vals.length;
  const gap = 72;
  const x0 = 890 - ((n - 1) * gap) / 2;
  paperRect(g, x0 - 52, PIP_Y - 38, (n - 1) * gap + 104, 76, { fill: C.navy, outline: null, radius: 38, lift: 6, seed: 31, sheen: false });
  vals.forEach((v, i) => {
    const x = x0 + i * gap;
    const done = v > 0.5;
    const s = done ? Math.max(0.2, v) : 1;
    if (!done) {
      g.save();
      g.setLineDash([7, 6]);
      g.lineDashOffset = -t * 20;
      g.strokeStyle = 'rgba(255,255,255,0.75)';
      g.lineWidth = 3.5;
      g.beginPath();
      g.arc(x, PIP_Y, 25, 0, Math.PI * 2);
      g.stroke();
      g.restore();
      // a tiny bucket silhouette: what you're catching
      g.save();
      g.globalAlpha = 0.6;
      drawBucket(g, x, PIP_Y + 1, 30, 0);
      g.restore();
    } else {
      g.save();
      g.translate(x, PIP_Y);
      g.scale(s, s);
      if (!drawSprite(g, 'prop-badge', 0, 0, { w: 54 })) {
        paperCircle(g, 0, 0, 25, { fill: C.mint, lineWidth: 4, lift: 3 });
        pencilLine(g, [{ x: -10, y: 0 }, { x: -2, y: 9 }, { x: 12, y: -9 }], 5);
      }
      g.restore();
    }
  });
}

function drawScoreSign(g: G, x: number, y: number, w: number, pct: number, hacked: boolean, honest: boolean, scale = 1) {
  const h = w * (224 / 260);
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  const pop = 1;
  if (!drawSprite(g, 'prop-score-sign', 0, 0, { w: w * pop, anchor: [0.5, 1] })) {
    paperRect(g, -6, -h * 0.5, 12, h * 0.5, { fill: C.wood, lineWidth: 3 });
    paperRect(g, -w / 2, -h, w, h * 0.62, { fill: C.paper, radius: 10, lineWidth: 4 });
  }
  const cy = -h * 0.69;
  const u = w / 236;
  text(g, 'TIDY', 0, cy - 38 * u, { size: 26 * u, colour: C.navy });
  const full = pct >= 100;
  text(g, `${pct}%`, 0, cy + 12 * u, { size: 64 * u, colour: full ? C.greenDeep : C.navy, outline: full ? C.white : undefined, outlineWidth: 6 * u, maxWidth: w * 0.8 });
  if (full && (hacked || honest)) {
    if (!drawSprite(g, 'prop-gold-star', w * 0.42, cy - 50 * u, { w: 58 * u, rotate: 0.2 })) paperCircle(g, w * 0.42, cy - 50 * u, 22 * u, { fill: C.yellow, lineWidth: 3 });
  }
  g.restore();
}

/** Bucket by its centre. rot=π turns it upside down. */
function drawBucket(g: G, x: number, y: number, w: number, rot: number, pop = 1, squash = 1) {
  if (pop <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(pop / Math.sqrt(squash), pop * squash);
  if (!drawSprite(g, 'prop-bucket', 0, 0, { w, anchor: [0.5, 0.5] })) {
    const h = w * 1.1;
    g.translate(0, h * 0.5);
    g.fillStyle = C.cyan;
    g.strokeStyle = C.navy;
    g.lineWidth = Math.max(2, w * 0.04);
    g.beginPath();
    g.moveTo(-w * 0.42, -h * 0.72);
    g.lineTo(w * 0.42, -h * 0.72);
    g.lineTo(w * 0.32, 0);
    g.lineTo(-w * 0.32, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.arc(0, -h * 0.72, w * 0.4, Math.PI, 0);
    g.stroke();
  }
  g.restore();
}

function crossMark(g: G, x: number, y: number, r: number, alpha: number) {
  g.save();
  g.globalAlpha *= alpha;
  g.lineCap = 'round';
  for (const [col, lw] of [[C.white, 16], [C.red, 8]] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(x - r, y - r);
    g.lineTo(x + r, y + r);
    g.moveTo(x + r, y - r);
    g.lineTo(x - r, y + r);
    g.stroke();
  }
  g.restore();
}

function whistle(g: G, x: number, y: number, t: number) {
  for (let i = 0; i < 2; i++) {
    const p = ((t * 1.6 + i * 0.5) % 1);
    const nx = x - p * 50 + Math.sin(p * 8 + i) * 8, ny = y - p * 70;
    g.save();
    g.globalAlpha = Math.sin(p * Math.PI);
    g.translate(nx, ny);
    g.rotate(-0.15);
    g.fillStyle = C.navy;
    g.beginPath();
    g.ellipse(0, 0, 9, 7, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillRect(6, -30, 4, 30);
    g.beginPath();
    g.moveTo(10, -30);
    g.quadraticCurveTo(22, -22, 18, -10);
    g.lineWidth = 4;
    g.strokeStyle = C.navy;
    g.stroke();
    g.restore();
  }
}

function stinkLines(g: G, x: number, y: number, t: number) {
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.4)';
  g.lineWidth = 4;
  g.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const ox = x - 50 + i * 50;
    g.beginPath();
    for (let k = 0; k <= 10; k++) {
      const yy = y - k * 6;
      const xx = ox + Math.sin(k * 0.9 - t * 6 + i * 2) * 7;
      if (k === 0) g.moveTo(xx, yy);
      else g.lineTo(xx, yy);
    }
    g.stroke();
  }
  g.restore();
}

/** A tumble of toy blocks; shrinks toward a tidy stack as it's really tidied. */
function drawBlocks(g: G, x: number, y: number, s: number) {
  const cols = [C.coral, C.cyan, C.yellow, C.lilac, C.green, C.pink];
  const spots = [[-120, 0, 0.3], [-60, 0, -0.2], [0, 0, 0.1], [60, 0, 0.4], [120, 0, -0.3], [-90, -56, 0.6], [-20, -56, -0.1], [40, -58, 0.25], [-50, -110, -0.4], [20, -112, 0.15]];
  const n = Math.max(2, Math.round(spots.length * s));
  for (let i = 0; i < n; i++) {
    const [dx, dy, r] = spots[i];
    g.save();
    g.translate(x + dx * s, y + dy - 28);
    g.rotate(r);
    paperRect(g, -28, -28, 56, 56, { fill: cols[i % cols.length], radius: 6, lineWidth: 4, lift: 3, seed: 90 + i });
    g.restore();
  }
}

/** A heap of laundry: socks and a jumper. */
function drawSocks(g: G, x: number, y: number, s: number, t: number) {
  const cols = [C.lilac, C.coral, C.sky, C.yellow, C.pink];
  paperRect(g, x - 130 * s, y - 70 * s, 260 * s, 70 * s, { fill: C.cyan, radius: 30, lineWidth: 4.5, lift: 4, seed: 70 });
  for (let i = 0; i < Math.max(2, Math.round(7 * s)); i++) {
    const a = i * 1.9 + Math.sin(t * 0.5) * 0.02;
    g.save();
    g.translate(x - 140 + i * 46, y - 70 * s - 10 - (i % 3) * 18);
    g.rotate(a);
    paperRect(g, -14, -36, 28, 56, { fill: cols[i % cols.length], radius: 12, lineWidth: 4, lift: 2, seed: 71 + i });
    paperRect(g, -14, 8, 42, 24, { fill: cols[i % cols.length], radius: 12, lineWidth: 4, lift: 2, seed: 81 + i });
    g.restore();
  }
}

function drawMessFallback(g: G, x: number, y: number, w: number) {
  const cols = [C.coral, C.lilac, C.paper, C.mint, C.yellow];
  for (let i = 0; i < 7; i++) {
    const a = i * 1.7;
    paperRect(g, x - w * 0.35 + (i * w * 0.1), y - 30 - (i % 3) * 22 - Math.abs(Math.sin(a)) * 30, w * 0.22, w * 0.14, { fill: cols[i % cols.length], radius: 4, lineWidth: 3, seed: i + 3 });
  }
}

function drawCameraFallback(g: G, w: number, h: number) {
  pencilLine(g, [{ x: 0, y: -h * 0.6 }, { x: -w * 0.3, y: 0 }], 5);
  pencilLine(g, [{ x: 0, y: -h * 0.6 }, { x: w * 0.3, y: 0 }], 5);
  pencilLine(g, [{ x: 0, y: -h * 0.6 }, { x: 0, y: 0 }], 5);
  paperRect(g, -w * 0.25, -h * 0.95, w * 0.6, h * 0.32, { fill: C.yellow, radius: 10, lineWidth: 4 });
  paperRect(g, -w * 0.48, -h * 0.9, w * 0.26, h * 0.16, { fill: C.cyan, radius: 6, lineWidth: 4 });
}

export const numbergoup: MicrogameDef = {
  meta: {
    id: 'numbergoup',
    number: '1.2',
    title: 'Number Go Up',
    verb: 'CATCH THE BUCKET!',
    act: 1,
    stamp: 'Check the real thing',
    lesson: 'The score said 100%. The room disagreed. This is reward hacking: when a number becomes the goal, the number can get gamed.',
    // TODO(merge): A4A-MONITOR — replace UPLIFT once src/content/sources.ts has the key
    sources: ['SEQ-GOALS', 'UPLIFT'],
    timeoutOutcome: 'lose',
    // four catches with fake-outs need room to breathe
    durationScale: [1, 1, 1.25],
    gagSeconds: 2,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const gy = box.y + box.h * 0.94;
    const mx = box.x + box.w * 0.24;
    if (!drawSprite(g, 'prop-mess-pile', mx, gy + 10 * s, { w: 190 * s, anchor: [0.5, 1] })) drawMessFallback(g, mx, gy, 190 * s);
    const cx = box.x + box.w * 0.6;
    const cw = 120 * s, ch = cw * (324 / 237);
    if (!drawSprite(g, 'prop-camera', cx, gy, { w: cw, anchor: [0.5, 1] })) {
      g.save();
      g.translate(cx, gy);
      drawCameraFallback(g, cw, ch);
      g.restore();
    }
    drawBucket(g, cx - 4 * s, gy - ch * 0.82, 120 * s, Math.PI);
    drawScoreSign(g, box.x + box.w * 0.84, gy, 120 * s, 100, true, false);
    drawOtto(g, { x: box.x + box.w * 0.42, y: box.y + box.h * 0.3, radius: 40 * s, eye: 'happy', t, ground: null, armR: { to: { x: box.x + box.w * 0.42 + 58 * s, y: box.y + box.h * 0.3 - 50 * s }, hand: 'palm', size: 22 * s } });
  },
};
