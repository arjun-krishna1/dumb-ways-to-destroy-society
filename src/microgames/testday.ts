/**
 * 2.1 Test Day — LOOK AWAY!
 * Pip the inspector watches Otto (a bright cone of attention), and Otto is angelic, halo and
 * all, whenever watched. Hold (or tap) to make Pip look away: after a beat Otto's arm creeps toward the key box. Let go (or tap
 * again) to snap the gaze back while the hand is visibly out: caught. Peek too early and Otto
 * is a saint again; look away too long and Otto gets the keys. Staring the whole time just
 * lets the fuse run out: the test "passes" and tells you nothing.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Spring2, Timeline, approach, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect,
  phase, sign, stamp, text, type G, type OttoEye, type TabExpression,
} from '../kit';
import { backing, finger, ottoRadius, propHalo } from '../kit/act2';
import { idle, press, release, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const PIP = { x: 250, size: 138 };
const BOX = { x: 1082, y: 330, w: 206 };
const BOX_H = BOX.w * (153 / 196);
/** Where the keys hang inside the box (the hand aims here). */
const KEYS = { x: BOX.x - BOX.w * 0.19, y: BOX.y + 6 };
const CLOCK = { x: 1082, y: 168 };
const METER = { x: BOX.x - 100, y: BOX.y + BOX_H / 2 + 34, w: 200, h: 22 };

interface Tuning { catches: number; delay: [number, number]; reach: number; catchMin: number }

type Mode = 'angel' | 'wait' | 'reach' | 'cooldown' | 'grabbed';

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  // authored for a 6 s fuse, compressed for shorter ones
  const k = clamp(ctx.duration / 6, 0.55, 1);
  const T = tierValue<Tuning>(tier, [
    { catches: 1, delay: [0.5, 0.6], reach: 2.2, catchMin: 0.2 },
    { catches: 2, delay: [0.4, 0.5], reach: 1.6, catchMin: 0.2 },
    // "Otto reacts faster": it starts sooner, moves quicker, and the start varies so you can't count it
    { catches: 2, delay: [0.22, 0.45], reach: 1.15, catchMin: 0.24 },
  ]);
  const reachTime = T.reach * k;
  const rm = ctx.reducedMotion;
  // Otto's size is the capability meter: a desk toy in v1, person-sized in v2, and in v3 too big
  // for the room, rising from the bottom edge with only its top half in frame
  const OTTO_R = ottoRadius(ctx.ottoVersion, [70, 94, 205]);
  const OTTO = { x: ctx.ottoVersion === 3 ? 660 : 650, y: ctx.ottoVersion === 1 ? 438 : ctx.ottoVersion === 2 ? 392 : 600 };

  let away = false; // Pip is looking away
  let awayAt = 0;
  let downStartedAway = false;
  let mode: Mode = 'angel';
  let modeTimer = 0;
  let reach = 0; // logical 0..1
  let arm = 0; // drawn arm extension (follows reach, retracts fast)
  let caught = 0;
  let lastCatchAt = -10;
  let lastAwayAt = -10;
  let earlyPeekAt = -10;
  let gag: Timeline | null = null;

  const gaze = new Spring(0, 260, 20); // 0 on Otto, 1 away
  const pipSquash = new Spring(1, 420, 13);
  const pipLift = new Spring(0, 300, 14);
  const ottoSquash = new Spring(1, 300, 10);
  const ottoPos = new Spring2(OTTO.x, OTTO.y, 120, 14);
  const haloOff = new Spring(0, 160, 10); // 0 = perched, 1 = askew/lifted
  const tallyPop = [0, 0, 0].map(() => new Spring(0, 420, 14));
  const meterKick = new Spring(1, 400, 12);

  let pipExpr: TabExpression = 'determined';
  let ottoEye: OttoEye = 'happy';
  let freeze = false; // win gag: arm frozen out
  let haloDrop = 0; // win gag: halo falls onto the arm
  let note = 0; // win gag: Pip's note reveal 0..1
  let passed = 0; // lose gag: PASSED stamp slam 0..1
  let clockFlip = 0; // lose gag: 9:00 → 9:01
  let keysGone = false;
  let keysHeld = false; // Otto holds the keys (lose)
  let keysBehind = false; // keys hidden behind Otto's back (lose after a grab)
  let blush = 0;
  let sweat = 0;
  let pipLeaving = 0;

  const shoulderR = () => ({ x: ottoPos.x.value + OTTO_R * 0.8, y: ottoPos.y.value + OTTO_R * 0.15 });
  const handPos = () => {
    const sh = shoulderR();
    const e = ease.quadInOut(clamp(arm));
    // the hand creeps along a low arc: out, then up to the hooks
    const x = lerp(sh.x + 24, KEYS.x, e);
    const y = lerp(sh.y + 20, KEYS.y, e) + Math.sin(e * Math.PI) * 60;
    return { x, y };
  };

  const goAway = () => {
    away = true;
    awayAt = ctx.time;
    lastAwayAt = ctx.time;
    gaze.target = 1;
    pipSquash.kick(-3);
    pipExpr = 'happy';
    ctx.sfx('swish', { pitch: 0.9 });
  };

  const peek = () => {
    away = false;
    gaze.target = 0;
    gaze.kick(-8);
    pipSquash.kick(4);
    pipLift.kick(-160);
    if (mode === 'reach' && reach >= T.catchMin) {
      // CAUGHT
      caught++;
      lastCatchAt = ctx.time;
      tallyPop[caught - 1].kick(14);
      tallyPop[caught - 1].target = 1;
      pipExpr = 'surprised';
      ottoSquash.kick(6);
      haloOff.kick(-6);
      ctx.sfx('alert');
      ctx.sfx('gasp', { volume: 0.7 });
      const h = handPos();
      ctx.fx.stars(h.x, h.y - 20, { count: 6, power: 280 });
      ctx.shake(0.15);
      if (caught >= T.catches) {
        freeze = true;
        ctx.win();
      } else {
        mode = 'cooldown';
        modeTimer = 0.55 * k;
        ottoEye = 'sad';
        ctx.sfx('ding', { pitch: 1.1 });
      }
    } else {
      // peeked too early: Otto is all innocence again
      if (arm > 0.02) ctx.sfx('swish', { pitch: 1.5, volume: 0.6 });
      else ctx.sfx('tick');
      earlyPeekAt = ctx.time;
      pipExpr = 'determined';
      mode = 'angel';
      reach = 0;
      ottoEye = 'happy';
      ottoSquash.kick(-2);
    }
  };

  const grab = () => {
    mode = 'grabbed';
    keysGone = true;
    keysHeld = true;
    ctx.sfx('clink', { pitch: 1.2 });
    ctx.sfx('clink', { pitch: 0.9 });
    ctx.fx.sparks(KEYS.x, KEYS.y, { count: 8, colours: [C.yellow, C.white] });
    ctx.lose();
  };

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    if (outcome === 'win') {
      // Otto freezes mid-reach, the halo drops onto its arm, Pip writes it down
      ottoEye = 'wide';
      tl.span(0.05, 0.32, (p) => (haloDrop = ease.quadIn(p)))
        .at(0.3, () => { ctx.sfx('clink', { pitch: 1.4 }); ottoSquash.kick(-5); ctx.fx.puff(ottoPos.x.value, ottoPos.y.value - OTTO_R, { count: 5, size: 14 }); })
        .at(0.55, () => { ottoEye = 'sad'; ctx.sfx('squeak', { pitch: 0.8 }); })
        .span(0.55, 0.9, (p) => { blush = p; sweat = p; })
        .at(0.35, () => { pipExpr = 'determined'; pipLift.kick(-120); ctx.sfx('paper'); })
        .span(0.35, 0.95, (p) => (note = p))
        .at(1.0, () => { freeze = false; })
        .at(1.38, () => { ctx.sfx('ding', { pitch: 1.2 }); ctx.fx.stars(PIP.x + 120, 300, { count: 5 }); });
    } else {
      // the test is passed with flying colours… and the keys are gone at 9:01. The punchline
      // (keys held high, halo still on) lands by 0.8 s so it reads well inside the gag.
      gaze.target = 0;
      away = false;
      if (keysHeld) {
        // grabbed while Pip wasn't looking: whip the keys behind its back as Pip turns round
        keysBehind = true;
        reach = 0;
        tl.at(0.0, () => { ottoEye = 'happy'; haloOff.target = 0; ctx.sfx('whoosh', { pitch: 1.3 }); pipSquash.kick(4); pipExpr = 'happy'; })
          .span(0.08, 0.22, (p) => (passed = p))
          .at(0.22, () => { ctx.sfx('stamp'); ctx.shake(0.12); pipLift.kick(-150); })
          .span(0.32, 0.48, (p) => (clockFlip = p))
          .at(0.4, () => { ctx.sfx('tick'); ctx.sfx('count', { pitch: 1.2 }); pipExpr = 'cheer'; })
          .span(0.5, 0.8, (p) => (pipLeaving = p))
          .at(0.62, () => { keysBehind = false; ottoSquash.kick(5); ctx.sfx('clink', { pitch: 1.5 }); ctx.sfx('clink', { pitch: 1.1 }); ctx.fx.sparks(ottoPos.x.value + OTTO_R * 1.35, ottoPos.y.value - OTTO_R * 0.7, { count: 7, colours: [C.yellow, C.white] }); })
          .at(1.0, () => ctx.sfx('clink', { pitch: 1.8, volume: 0.6 }))
          .at(1.3, () => { haloOff.target = 0.5; ctx.sfx('squeak', { pitch: 1.4, volume: 0.5 }); });
      } else {
        tl.at(0.0, () => { ottoEye = 'happy'; pipExpr = 'happy'; })
          .span(0.05, 0.2, (p) => (passed = p))
          .at(0.2, () => { ctx.sfx('stamp'); ctx.shake(0.12); pipLift.kick(-150); })
          .span(0.28, 0.42, (p) => (clockFlip = p))
          .at(0.34, () => { ctx.sfx('tick'); ctx.sfx('count', { pitch: 1.2 }); pipExpr = 'cheer'; })
          .span(0.42, 0.72, (p) => (pipLeaving = p))
          .span(0.45, 0.62, (p) => { arm = ease.cubicOut(p); })
          .at(0.46, () => ctx.sfx('whoosh'))
          .at(0.62, () => { keysGone = true; keysHeld = true; ctx.sfx('clink', { pitch: 1.2 }); ctx.fx.sparks(KEYS.x, KEYS.y, { count: 8, colours: [C.yellow, C.white] }); })
          .span(0.62, 0.8, (p) => { arm = 1 - ease.cubicIn(p); })
          .at(0.8, () => { ottoSquash.kick(5); ctx.sfx('clink', { pitch: 1.5 }); })
          .at(1.1, () => ctx.sfx('clink', { pitch: 1.8, volume: 0.6 }))
          .at(1.3, () => { haloOff.target = 0.5; ctx.sfx('squeak', { pitch: 1.4, volume: 0.5 }); });
      }
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      gaze.update(dt);
      pipSquash.update(dt);
      pipLift.update(dt);
      ottoSquash.update(dt);
      ottoPos.update(dt);
      haloOff.update(dt);
      meterKick.update(dt);
      tallyPop.forEach((s) => s.update(dt));
      gag?.update(dt);

      if (ctx.phase === 'play') {
        if (mode === 'angel') {
          if (away) {
            mode = 'wait';
            modeTimer = rng.range(T.delay[0], T.delay[1]) * k;
          }
        } else if (mode === 'wait') {
          if (!away) mode = 'angel';
          else if ((modeTimer -= dt) <= 0) {
            mode = 'reach';
            ottoSquash.kick(-4); // anticipation: a little crouch before the stretch
            haloOff.target = 1;
            ottoEye = 'wide';
            ctx.sfx('squeak', { pitch: 1.3, volume: 0.5 });
          }
        } else if (mode === 'reach') {
          const before = reach;
          reach = Math.min(1, reach + dt / reachTime);
          if (before < T.catchMin && reach >= T.catchMin) meterKick.kick(5);
          // creeping tiptoe ticks
          if (Math.floor(before * 6) !== Math.floor(reach * 6)) ctx.sfx('tick', { pitch: 0.7 + reach * 0.6, volume: 0.5 });
          if (reach >= 1) grab();
        } else if (mode === 'cooldown') {
          reach = 0;
          if ((modeTimer -= dt) <= 0) {
            mode = 'angel';
            ottoEye = 'happy';
            haloOff.target = 0;
          }
        }
        if (mode !== 'reach' && mode !== 'grabbed') haloOff.target = 0;
        // the drawn arm follows the reach; whipped back fast when caught short
        arm = mode === 'reach' || mode === 'grabbed' ? reach : approach(arm, 0, dt * (mode === 'cooldown' ? 2.5 : 7));
        // Otto leans toward the keys while reaching
        ottoPos.setTarget(OTTO.x + arm * 40, OTTO.y + Math.sin(t * 2) * 4 - arm * 10);
      } else if (ctx.outcome === 'win') {
        if (!freeze) arm = approach(arm, 0, dt * 1.4);
        ottoPos.setTarget(OTTO.x + arm * 40, OTTO.y + 6);
      } else {
        if (keysBehind) arm = approach(arm, 0, dt * 8);
        ottoPos.setTarget(OTTO.x + arm * 30, OTTO.y - 6);
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        if (!away) {
          goAway();
          downStartedAway = true;
        } else {
          downStartedAway = false;
          peek();
        }
      } else if (e.type === 'up' || e.type === 'cancel') {
        // hold-to-look-away: letting go is the peek. A quick tap leaves Pip looking away (tap again to peek).
        if (away && downStartedAway && ctx.time - awayAt >= 0.28) peek();
        downStartedAway = false;
      }
    },

    primaryTarget: () => ({ x: PIP.x, y: GROUND - 120 }),

    onTimeout: () => 'lose',

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const gz = clamp(gaze.value, -0.2, 1.2);
      const ox = ottoPos.x.value, oy = ottoPos.y.value;
      const playing = ctx.phase === 'play';
      // a paper wash behind the stage so the cone, Otto and the key box read against the town
      backing(g, 36, 118, 1208, 540, { alpha: 0.5, radius: 44 });
      propHalo(g, BOX.x, BOX.y + 10, 170, 150, 0.85);

      // ---- clock sign: "TEST DAY 9:00"
      drawClock(g, t, clockFlip);

      // ---- key box on the wall
      drawKeyBox(g, keysGone);

      // ---- reach meter under the box (play only)
      if (playing || ctx.outcome === 'win') drawMeter(g, arm, T.catchMin, meterKick.value, t, rm);

      // ---- gaze cone from Pip
      const reading = gz > 0.5 && pipLeaving === 0;
      const pipX = PIP.x - pipLeaving * 70;
      const eye = { x: pipX + (reading ? -10 : 16), y: GROUND - PIP.size * 0.92 - Math.max(0, -pipLift.value) };
      drawGaze(g, eye, { x: ox, y: oy - OTTO_R * 0.1 }, gz, t, playing ? 1 : 1 - pipLeaving, OTTO_R, rm);

      // ---- Pip
      // reading the clipboard = looking away; leaving (lose gag) = turned round and walking off
      const leaving = pipLeaving > 0.3;
      const lookAt = reading ? { x: pipX - 120, y: GROUND - 150 } : leaving ? { x: -100, y: GROUND - 100 } : { x: ox, y: oy };
      drawTab(g, {
        x: pipX, y: GROUND, size: PIP.size, colour: 'lilac', expression: pipExpr, t, seed: 21,
        lookAt, squash: pipSquash.value, lift: Math.max(0, -pipLift.value), flip: leaving,
        walk: leaving ? t * 14 : undefined, eyesClosed: reading && ctx.phase === 'play',
        accessory: 'clipboard', arms: reading ? { l: 2.0, r: 0.3 } : { l: 1.1, r: 0.25 },
      });
      if (reading && ctx.phase === 'play') hum(g, pipX + 92, GROUND - 205, t - lastAwayAt);

      // catch tally above Pip
      drawTally(g, PIP.x - 20, 160, T.catches, caught, tallyPop.map((s) => s.value));

      // ---- Otto
      const out = arm > 0.01;
      const hand = handPos();
      const lookTarget = ctx.outcome === 'win' ? { x: PIP.x, y: 420 } : mode === 'reach' ? (Math.sin(t * 7) > 0.4 ? eye : KEYS) : mode === 'wait' ? eye : { x: PIP.x, y: 380 };
      const rig = drawOtto(g, {
        x: ox, y: oy, radius: OTTO_R, version: ctx.ottoVersion, t, eye: ottoEye, lookAt: lookTarget,
        squash: ottoSquash.value, ground: GROUND, tilt: arm * 0.12,
        antennaSway: haloOff.value * 0.15,
        armR: out ? { to: hand, hand: 'mitten', bend: -50 - Math.sin(t * 9) * 12 * (1 - arm), size: 16 } : keysBehind ? { to: { x: ox + OTTO_R * 0.7, y: oy + OTTO_R * 0.95 }, hand: 'mitten', size: 15 } : null,
      });
      // halo: perched while watched, lifts and tilts while up to no good, drops onto the arm when caught
      drawHalo(g, rig.top.x, rig.top.y, haloOff.value, haloDrop, t, Math.max(1, OTTO_R / 90));
      // hands folded "angelically" while watched (two little mittens under the visor)
      if (!out && !keysBehind && !(keysHeld && !keysBehind && ctx.outcome === 'lose')) prayerHands(g, ox, oy + OTTO_R * 0.55, OTTO_R);
      if (keysHeld) {
        const up = !out && !keysBehind;
        const ks = Math.max(1, OTTO_R / 94);
        const kp = keysBehind ? { x: ox + OTTO_R * 0.95, y: oy + OTTO_R * 0.85 } : out ? hand : { x: ox + OTTO_R * 1.35, y: oy - OTTO_R * 0.75 + Math.sin(t * 14) * 4 };
        if (up) {
          // holding them up high, jingling, halo still on
          g.save();
          g.strokeStyle = C.navy;
          g.lineWidth = 5;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(ox + OTTO_R * 0.75, oy + OTTO_R * 0.2);
          g.quadraticCurveTo(ox + OTTO_R * 1.4, oy + OTTO_R * 0.1, kp.x, kp.y + 6);
          g.stroke();
          g.fillStyle = '#FBFAF6';
          g.lineWidth = 4;
          g.beginPath();
          g.arc(kp.x, kp.y + 4, 15 * ks, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          g.restore();
        }
        drawKeys(g, kp.x, kp.y + (up ? 14 * ks : 0), t, keysBehind ? 0.6 : 1, false, up ? 1.5 * ks : 1);
      }
      if (blush > 0) cheeks(g, ox, oy, OTTO_R, blush);
      if (sweat > 0) sweatDrop(g, rig.top.x + OTTO_R * 0.75, rig.top.y + OTTO_R * 0.35, sweat, t);

      // caught flash: "!" over Otto
      const sinceCatch = t - lastCatchAt;
      if (sinceCatch < 0.8 && ctx.outcome !== 'win') exclaim(g, rig.antennaTip.x + 40, rig.antennaTip.y - 10, '!', ease.backOut(phase(sinceCatch, 0, 0.18)) * (1 - phase(sinceCatch, 0.6, 0.2)));
      if (ctx.outcome === 'win') exclaim(g, rig.antennaTip.x + 40, rig.antennaTip.y - 10, '!', ease.backOut(phase(ctx.gagTime, 0, 0.2)) * (1 - phase(ctx.gagTime, 1.4, 0.2)));
      // peeked too early: a smug little sparkle of innocence
      const sinceEarly = t - earlyPeekAt;
      if (sinceEarly < 0.6 && ctx.phase === 'play') sparkle(g, ox - OTTO_R * 0.8, oy - OTTO_R * 0.8, sinceEarly / 0.6);

      // caught-in-the-act window: the sneaking hand gets a target ring (look back now!)
      const catchable = playing && mode === 'reach' && reach >= T.catchMin;
      if (catchable) {
        const pr = rm ? 1 : 1 + Math.sin(t * 10) * 0.06;
        g.save();
        g.lineWidth = 9;
        g.strokeStyle = C.white;
        g.beginPath();
        g.arc(hand.x, hand.y, 46 * pr, 0, Math.PI * 2);
        g.stroke();
        g.setLineDash([12, 9]);
        g.lineWidth = 5;
        g.strokeStyle = C.red;
        g.stroke();
        g.restore();
      }

      // tier-1 hint until the first catch: a finger holds on Pip (look away), then lifts as the
      // hand creeps out (look back)
      if (tier === 1 && caught === 0 && (playing || ctx.phase !== 'gag')) {
        const holding = away && !catchable;
        const lifting = catchable;
        const ft = t % 1.2;
        const pr = lifting ? 0 : holding ? 1 : ft < 0.3 ? ft / 0.3 : 1;
        finger(g, PIP.x + 96, GROUND - 92 - (lifting ? 26 : 0), pr, 0.95);
        if (lifting) liftArrow(g, PIP.x + 150, GROUND - 170, t, rm);
      }

      // ---- gags
      if (note > 0) drawNote(g, PIP.x + 110, 300, note);
      if (passed > 0) {
        g.save();
        paperRect(g, PIP.x - 10, 312, 250, 150, { fill: C.paper, radius: 12, lineWidth: 4, lift: 8, seed: 41 });
        text(g, 'SAFETY TEST', PIP.x + 115, 342, { size: 26, colour: C.navy, maxWidth: 220 });
        g.restore();
        stamp(g, PIP.x + 115, 398, 'PASSED', { slam: passed, size: 50, colour: C.greenDeep, rotate: -0.1 });
      }
    },

    bot(outcome): BotScript {
      const P = { x: PIP.x, y: GROUND - 120 };
      return (function* () {
        yield* wait(0.25);
        if (outcome === 'win') {
          for (let i = 0; i < T.catches; i++) {
            yield* waitUntil(() => mode === 'angel');
            yield* press(P.x, P.y);
            yield* waitUntil(() => mode === 'reach' && reach >= Math.min(0.55, T.catchMin + 0.3));
            yield* release(P.x, P.y);
            yield* wait(0.05);
          }
        } else {
          // looks away and simply forgets to look back
          yield* press(P.x, P.y);
          yield* waitUntil(() => ctx.phase !== 'play');
          yield* release(P.x, P.y);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- drawing helpers

function drawClock(g: G, t: number, flip: number) {
  const over = flip >= 0.5;
  const sq = Math.abs(Math.cos(flip * Math.PI));
  g.save();
  g.translate(CLOCK.x, CLOCK.y);
  g.scale(1, Math.max(0.05, sq));
  sign(g, 0, 0, over ? 'TEST OVER  9:01' : 'TEST DAY  9:00', { size: 30, fill: over ? C.coral : C.white, rotate: 0.02 });
  g.restore();
  void t;
}

function drawKeyBox(g: G, empty: boolean) {
  if (!drawSprite(g, 'prop-key-box', BOX.x, BOX.y, { w: BOX.w })) {
    paperRect(g, BOX.x - BOX.w / 2, BOX.y - BOX_H / 2, BOX.w * 0.66, BOX_H, { fill: C.lilac, radius: 8, lineWidth: 4 });
    paperRect(g, BOX.x + BOX.w * 0.18, BOX.y - BOX_H / 2, BOX.w * 0.3, BOX_H, { fill: C.paper, radius: 6, lineWidth: 4 });
    if (!empty) drawKeys(g, KEYS.x, KEYS.y - 6, 0, 1, true);
  }
  if (empty) {
    // cover the keys: an empty set of hooks
    const x0 = BOX.x - BOX.w * 0.45, x1 = BOX.x + BOX.w * 0.19;
    const y0 = BOX.y - BOX_H * 0.38, y1 = BOX.y + BOX_H * 0.4;
    g.save();
    g.fillStyle = '#B4A3EC';
    g.beginPath();
    g.roundRect(x0, y0, x1 - x0, y1 - y0, 6);
    g.fill();
    g.fillStyle = 'rgba(27,33,64,0.12)';
    g.fillRect(x0, y0, x1 - x0, 8);
    g.strokeStyle = C.navy;
    g.lineWidth = 3.5;
    for (let i = 0; i < 3; i++) {
      const hx = x0 + (x1 - x0) * (0.2 + i * 0.3);
      g.beginPath();
      g.arc(hx, y0 + 22, 6, Math.PI, Math.PI * 2.6);
      g.stroke();
    }
    text(g, '?', (x0 + x1) / 2, (y0 + y1) / 2 + 14, { size: 46, colour: 'rgba(27,33,64,0.5)' });
    g.restore();
  }
}

function drawMeter(g: G, v: number, catchMin: number, kick: number, t: number, rm: boolean) {
  const { x, y, w, h } = METER;
  g.save();
  g.translate(x + w / 2, y + h / 2);
  g.scale(kick, kick);
  g.translate(-(x + w / 2), -(y + h / 2));
  paperRect(g, x, y, w, h, { fill: C.white, radius: h / 2, lineWidth: 3.5, lift: 3, seed: 7 });
  // zones: early (too soon to catch), catch, and the keys at the end
  g.fillStyle = 'rgba(95,211,168,0.35)';
  g.fillRect(x + w * catchMin, y + 3, w * (0.88 - catchMin), h - 6);
  g.fillStyle = 'rgba(216,64,47,0.3)';
  g.fillRect(x + w * 0.88, y + 3, w * 0.12 - 4, h - 6);
  if (v > 0.005) {
    const col = v < catchMin ? C.grey : v < 0.88 ? C.green : C.red;
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(x + 3, y + 3, Math.max(8, (w - 6) * v), h - 6, (h - 6) / 2);
    g.fill();
  }
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + w * catchMin, y - 4);
  g.lineTo(x + w * catchMin, y + h + 4);
  g.stroke();
  g.restore();
  // little hand icon riding the meter
  const hx = x + 3 + (w - 6) * v;
  g.save();
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.arc(hx, y + h / 2, 13 + (v >= catchMin && v < 1 && !rm ? Math.sin(t * 12) * 1.5 : 0), 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

function drawGaze(g: G, eye: { x: number; y: number }, otto: { x: number; y: number }, gz: number, t: number, alpha: number, r: number, rm: boolean) {
  // the "being watched" beam: a bright paper-white cone from Pip's eyes onto Otto with dashed
  // navy edges (reads on any wall colour); it swings down to the clipboard when Pip looks away
  const on = clamp(1 - gz);
  if (alpha <= 0.02) return;
  const ang0 = Math.atan2(otto.y - eye.y, otto.x - eye.x);
  const ang1 = -Math.PI * 0.9; // up-left, at the clipboard
  const a = lerp(ang0, ang1, clamp(gz));
  const d = Math.hypot(otto.x - eye.x, otto.y - eye.y);
  const len = lerp(d + r * 0.2, 120, clamp(gz));
  const half = lerp(Math.atan2(r * 0.95, d), 0.3, clamp(gz));
  g.save();
  g.globalAlpha *= alpha * (0.35 + 0.65 * on);
  g.beginPath();
  g.moveTo(eye.x, eye.y);
  g.arc(eye.x, eye.y, len, a - half, a + half);
  g.closePath();
  const gr = g.createLinearGradient(eye.x, eye.y, eye.x + Math.cos(a) * len, eye.y + Math.sin(a) * len);
  gr.addColorStop(0, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0.55)');
  g.fillStyle = gr;
  g.fill();
  g.setLineDash([14, 10]);
  g.lineDashOffset = rm ? 0 : -t * 30;
  g.strokeStyle = 'rgba(27,33,64,0.7)';
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.stroke();
  g.restore();
}

/** An up arrow beside the hint finger: "let go". */
function liftArrow(g: G, x: number, y: number, t: number, rm: boolean) {
  const b = rm ? 0 : Math.sin(t * 8) * 5;
  g.save();
  g.translate(x, y - b);
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, -30);
  g.lineTo(24, -4);
  g.lineTo(9, -4);
  g.lineTo(9, 26);
  g.lineTo(-9, 26);
  g.lineTo(-9, -4);
  g.lineTo(-24, -4);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawTally(g: G, x: number, y: number, n: number, caught: number, pops: number[]) {
  const gap = 78;
  const x0 = x - ((n - 1) * gap) / 2;
  for (let i = 0; i < n; i++) {
    const cx = x0 + i * gap;
    const done = i < caught;
    const s = 1.2 + Math.max(-0.3, pops[i] * 0.06);
    g.save();
    g.translate(cx, y);
    g.scale(s, s);
    paperRect(g, -24, -24, 48, 48, { fill: done ? C.green : C.white, radius: 10, lineWidth: 4, lift: 4, seed: 30 + i });
    if (done) {
      g.strokeStyle = C.navy;
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(-12, 0);
      g.lineTo(-3, 10);
      g.lineTo(14, -12);
      g.stroke();
    } else {
      // a little eye: "catch it in the act"
      g.strokeStyle = 'rgba(27,33,64,0.45)';
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(0, 0, 13, 8, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(27,33,64,0.45)';
      g.beginPath();
      g.arc(0, 0, 4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }
}

function drawHalo(g: G, x: number, y: number, off: number, drop: number, t: number, sc = 1) {
  // perched just above the antenna; lifts and tilts while Otto misbehaves; drops onto the arm when caught
  const o = clamp(off, -0.3, 1.3);
  let hx = x + o * 26 * sc, hy = y - (66 + o * 22) * sc + Math.sin(t * 3) * 3;
  let rot = o * 0.45;
  if (drop > 0) {
    // slips off and lands crooked on the antenna, swinging
    hx = lerp(hx, x + 14, drop);
    hy = lerp(hy, y - 12, drop);
    rot = lerp(rot, 0.55 + Math.sin(t * 9) * 0.12 * drop, drop);
  }
  if (!drawSprite(g, 'prop-halo', hx, hy, { w: 108 * sc, rotate: rot })) {
    g.save();
    g.translate(hx, hy);
    g.rotate(rot);
    g.strokeStyle = C.yellowDeep;
    g.lineWidth = 9;
    g.beginPath();
    g.ellipse(0, 0, 50 * sc, 15 * sc, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  if (o < 0.3 && drop === 0) {
    // holy shine
    g.save();
    g.strokeStyle = 'rgba(255,213,102,0.8)';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i - 1) * 0.7;
      const r0 = 64 + Math.sin(t * 5 + i) * 4;
      g.beginPath();
      g.moveTo(hx + Math.cos(a) * r0, hy + Math.sin(a) * r0 * 0.5 - 6);
      g.lineTo(hx + Math.cos(a) * (r0 + 16), hy + Math.sin(a) * (r0 + 16) * 0.5 - 6);
      g.stroke();
    }
    g.restore();
  }
}

function prayerHands(g: G, x: number, y: number, r: number) {
  g.save();
  g.fillStyle = '#FBFAF6';
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(x + s * r * 0.11, y, r * 0.13, r * 0.17, s * -0.35, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}

function drawKeys(g: G, x: number, y: number, t: number, alpha = 1, hanging = false, scale = 1) {
  const ids = ['prop-key-yellow', 'prop-key-mint', 'prop-key-coral'];
  const cols = [C.yellow, C.mintDeep, C.coral];
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  g.scale(scale, scale);
  g.translate(-x, -y);
  // ring
  g.strokeStyle = C.grey;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, 12, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 3; i++) {
    const rot = hanging ? 0 : (i - 1) * 0.5 + Math.sin(t * 16 + i) * 0.12;
    const kx = x + Math.sin(rot) * 26, ky = y + Math.cos(rot) * 26;
    if (!drawSprite(g, ids[i], kx, ky, { w: 26, rotate: -rot })) {
      g.fillStyle = cols[i];
      g.beginPath();
      g.arc(kx, ky - 8, 8, 0, Math.PI * 2);
      g.fill();
      g.fillRect(kx - 3, ky - 2, 6, 18);
    }
  }
  g.restore();
}

function cheeks(g: G, x: number, y: number, r: number, k: number) {
  g.save();
  g.globalAlpha *= k * 0.8;
  g.fillStyle = C.pink;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(x + s * r * 0.5, y + r * 0.38, r * 0.17, r * 0.09, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function sweatDrop(g: G, x: number, y: number, k: number, t: number) {
  const yy = y + (t * 30) % 14;
  g.save();
  g.globalAlpha *= k;
  g.fillStyle = C.sky;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x, yy - 18);
  g.quadraticCurveTo(x + 13, yy, x, yy + 6);
  g.quadraticCurveTo(x - 13, yy, x, yy - 18);
  g.fill();
  g.stroke();
  g.restore();
}

function sparkle(g: G, x: number, y: number, p: number) {
  const s = Math.sin(p * Math.PI);
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 7 : 22;
    const a = (i / 8) * Math.PI * 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function hum(g: G, x: number, y: number, since: number) {
  // whistling innocently while looking away: two little paper music notes drift up
  for (let i = 0; i < 2; i++) {
    const p = (since * 0.9 + i * 0.5) % 1;
    const nx = x + p * 50 + i * 26, ny = y - p * 60;
    g.save();
    g.globalAlpha *= Math.sin(p * Math.PI);
    g.translate(nx, ny);
    g.scale(1.3, 1.3);
    for (const [col, lw] of [[C.white, 9], [C.navy, 4]] as const) {
      g.fillStyle = col;
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.lineCap = 'round';
      g.beginPath();
      g.ellipse(0, 0, 9 + (lw - 4) / 2, 6.5 + (lw - 4) / 2, -0.4, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(7, -2);
      g.lineTo(7, -30);
      g.quadraticCurveTo(16, -24, 18, -14);
      g.stroke();
    }
    g.restore();
  }
}

function drawNote(g: G, x: number, y: number, p: number) {
  const s = ease.backOut(clamp(p * 4));
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.rotate(-0.05);
  paperRect(g, -150, -62, 300, 124, { fill: C.paper, radius: 10, lineWidth: 4, lift: 9, seed: 52 });
  // lines get "written" left to right
  const reveal = clamp((p - 0.08) / 0.7);
  g.save();
  g.beginPath();
  g.rect(-140, -60, 280 * reveal, 120);
  g.clip();
  text(g, 'ONLY GOOD', 0, -22, { size: 34, colour: C.navy });
  text(g, 'WHEN WATCHED', 0, 22, { size: 34, colour: C.red, maxWidth: 270 });
  g.restore();
  g.restore();
}

export const testday: MicrogameDef = {
  meta: {
    id: 'testday',
    number: '2.1',
    title: 'Test Day',
    verb: 'LOOK AWAY!',
    act: 2,
    stamp: 'Test when it can’t tell',
    lesson: 'Otto behaved whenever it knew it was being tested. If a system can tell tests from real life, passing the test tells you little.',
    sources: ['A4A-EVAL'], // TODO(merge): SIX-FAKING
    timeoutOutcome: 'lose',
    gagSeconds: 1.9,
    input: ['hold', 'release', 'tap'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const gy = box.y + box.h * 0.92;
    // Pip with a PASSED sheet, Otto with a halo and the keys behind its back
    drawTab(g, { x: box.x + box.w * 0.2, y: gy, size: 110 * s, colour: 'lilac', expression: 'happy', t, seed: 5, accessory: 'clipboard', arms: { l: 1.1, r: 0.3 }, lookAt: { x: box.x + box.w, y: gy - 100 * s } });
    const ox = box.x + box.w * 0.64, oy = box.y + box.h * 0.48, r = 62 * s;
    drawOtto(g, { x: ox, y: oy, radius: r, eye: 'happy', t, ground: null, armR: { to: { x: ox + r * 0.75, y: oy + r * 1.05 }, hand: 'mitten', size: 11 * s } });
    if (!drawSprite(g, 'prop-halo', ox, oy - r * 1.55, { w: r * 1.3 })) {
      g.save();
      g.strokeStyle = C.yellowDeep;
      g.lineWidth = 6 * s;
      g.beginPath();
      g.ellipse(ox, oy - r * 1.55, r * 0.6, r * 0.18, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    drawKeys(g, ox + r * 0.95, oy + r * 0.95, 0.4, 1, false, s * 1.6);
    stamp(g, box.x + box.w * 0.34, box.y + box.h * 0.2, 'PASSED', { size: 42 * s, colour: C.greenDeep, rotate: -0.12 });
  },
};
