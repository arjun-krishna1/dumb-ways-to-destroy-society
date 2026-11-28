/**
 * 1.4 Party Hats — SAY WHEN!
 * Otto feeds paper into the hat machine; each hat flies onto a Tab's head and a "needed" pip
 * fills. The ENOUGH button stays greyed and sunk ("not yet!") until the last needed hat lands,
 * then pops up red. Press it then. The only way to lose is over-production: wait too long and
 * Otto, with the paper gone, starts feeding the table, the chair and the curtains into the
 * machine, and the room becomes a mountain of hats that grows, wobbles and topples.
 *
 * Pressing early is not a loss: the button answers "not yet!" and Otto shakes its head. Mashing
 * it jams it for a moment (each press inside the jam re-arms it), so spamming can't win.
 *
 * Tier 1: 3–5 Tabs, slow, a long "say when" window. Tier 2: 4–6, faster. Tier 3: 4–7 and the
 * hats come in irregular 1s and 2s (always landing exactly on the target).
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperCircle, paperRect, phase,
  say, text, type G, type OttoEye, type Pt, type TabColour, type TabExpression, type TabRig,
} from '../kit';
import { backing, calm, fxCount, ottoRadius, paperWash, pickVariant } from './act1kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 648;
const MACHINE = { x: 790, w: 320 };
const MACHINE_H = MACHINE.w * (303 / 388);
const HOPPER = { x: MACHINE.x + 34, y: GROUND - MACHINE_H + 10 };
const CHUTE = { x: MACHINE.x - MACHINE.w * 0.42, y: GROUND - MACHINE_H * 0.42 };
const TABLE = { x: 1110, w: 250 };
const TABLE_TOP = GROUND - TABLE.w * (191 / 292) + 14;
const CHAIR = { x: 1236, w: 112 };
const CURTAIN = { x: 1110, y: 112, w: 300 };
const BUTTON = { x: 196, y: 286, r: 66 };
const PIPS = { x: 610, y: 166 };
const OTTO_HOME = { x: 1000, y: 330 };
const HAT_IDS = ['prop-hat-coral', 'prop-hat-mint', 'prop-hat-yellow'] as const;
const HAT_FILL = [C.coral, C.mint, C.yellow];
const TAB_COLS: TabColour[] = ['yellow', 'coral', 'lilac', 'mint', 'white', 'pink', 'cyan'];
/** The hat mountain's centre and size. */
const MOUND = { x: 470, half: 400, h: 330 };
/** Seconds a press jams the button when it isn't ready yet. */
const JAM = 0.3;

type Feed = 'table' | 'chair' | 'curtain';
type Decor = 'bunting' | 'balloons' | 'cake';
interface Flyer { from: Pt; to: () => Pt; t0: number; dur: number; hat: number; onLand: () => void; done: boolean; spin: number }
/** One hat in the over-production mountain: flies in, lands, may topple. */
interface PileHat { tx: number; ty: number; x: number; y: number; rot: number; hat: number; s: number; t0: number; state: 'wait' | 'fly' | 'rest' | 'fall' | 'down'; vx: number; vy: number; vr: number }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const authored = tierValue(tier, [
    { start: 0.5, interval: 0.62, window: 1.25, needs: [3, 4, 5] },
    { start: 0.4, interval: 0.46, window: 0.9, needs: [4, 5, 6] },
    { start: 0.36, interval: 0.52, window: 0.75, needs: [4, 5, 6, 7] },
  ]);
  const k = clamp(ctx.duration / storyDuration(tier), 0.4, 1);
  // vary the target, but never the same count twice running; cut it down at high tempo
  const rawNeed = authored.needs[pickVariant('partyhats', authored.needs.length, rng)];
  const need = Math.max(3, rawNeed - (k < 0.6 ? 2 : k < 0.85 ? 1 : 0));
  const decor: Decor = rng.pick(['bunting', 'balloons', 'cake'] as Decor[]);
  const feeds: Feed[] = rng.chance(0.5) ? ['table', 'chair', 'curtain'] : ['chair', 'table', 'curtain'];
  const tabCols = rng.shuffle(TAB_COLS);
  const hatShift = rng.int(0, 2);

  // the counter's increments: 1s, or a shuffled mix of 1s and 2s that sums exactly to `need`
  const steps: number[] = [];
  if (tier < 3) for (let i = 0; i < need; i++) steps.push(1);
  else {
    const twos = Math.floor(need / 2) - (need >= 6 ? 1 : 0);
    for (let i = 0; i < twos; i++) steps.push(2);
    for (let i = 0; i < need - twos * 2; i++) steps.push(1);
    const sh = rng.shuffle(steps);
    steps.splice(0, steps.length, ...sh);
    if (steps[steps.length - 1] === 1 && steps.includes(2) && rng.chance(0.5)) {
      const j = steps.indexOf(2);
      steps[j] = 1;
      steps[steps.length - 1] = 2;
    }
  }
  // fit the schedule to the fuse; the "say when" window keeps a human-sized floor
  const FLIGHT = 0.24;
  const window = Math.max(0.5, authored.window * k);
  const start = authored.start * Math.max(k, 0.6);
  const budget = ctx.duration - 0.2 - window - start - FLIGHT;
  const interval = Math.min(authored.interval * Math.max(k, 0.5), budget / Math.max(1, steps.length - 1));
  const stepAt = steps.map((_, i) => start + i * interval);

  let count = 0;
  let stepIdx = 0;
  let pressed = false;
  let readyAt = -1; // when the last needed hat landed
  let jamUntil = -1;
  let notYetT = -9;
  let shakeT = -9;
  let overrun = 0;
  const fed: Record<Feed, number> = { table: 0, chair: 0, curtain: 0 };
  const hasHat = Array.from({ length: need }, () => false);
  const hatOf = Array.from({ length: need }, (_, i) => (i + hatShift) % 3);
  const tabExpr: TabExpression[] = Array.from({ length: need }, () => 'neutral');
  const tabLift = Array.from({ length: need }, () => new Spring(0, 260, 12));
  const tabSquash = Array.from({ length: need }, () => new Spring(1, 380, 11));
  const tabTilt = Array.from({ length: need }, () => 0);
  const pipPop = Array.from({ length: need }, () => new Spring(0, 340, 12));
  const flyers: Flyer[] = [];
  const machineSq = new Spring(1, 420, 10);
  const counterPop = new Spring(1, 360, 10);
  const btnPress = new Spring(0, 520, 18);
  const btnUp = new Spring(0, 300, 11); // 0 sunk / not ready, 1 popped up / ready
  const btnWiggle = new Spring(0, 400, 8);
  const ottoSq = new Spring(1, 300, 10);
  const ottoTilt = new Spring(0, 140, 9);
  let ottoEye: OttoEye = 'dot';
  let ottoHat = 0;
  let gag: Timeline | null = null;
  let counterShown = 0;
  let counterRoll = false;
  let mound = 0; // 0..1 how much of the mountain has landed (tab surface)
  let sway = 0; // mountain wobble
  let toppled = false;

  const R = ottoRadius(ctx, [54, 72, 98]);
  const otto = { x: OTTO_HOME.x, y: OTTO_HOME.y - (ctx.ottoVersion === 3 ? 30 : 0) };

  // tab layout along the left, under the button
  const xs = Array.from({ length: need }, (_, i) => lerp(80, 580, need === 1 ? 0.5 : i / (need - 1)));
  const spacing = need > 1 ? 500 / (need - 1) : 200;
  const tabSize = Math.min(96, spacing * 0.86);
  const tabRigs: (TabRig | null)[] = Array.from({ length: need }, () => null);

  // the hat mountain, precomputed so it is deterministic and stable
  const pile: PileHat[] = [];
  const nPile = ctx.reducedMotion ? 34 : 96;
  for (let i = 0; i < nPile; i++) {
    const u = (rng.next() + rng.next() + rng.next()) / 3 - 0.5; // bell-ish
    const tx = MOUND.x + u * 2 * MOUND.half;
    const d = (tx - MOUND.x) / MOUND.half;
    const top = MOUND.h * Math.max(0, 1 - d * d);
    const ty = GROUND + 8 - Math.pow(rng.next(), 0.8) * top;
    pile.push({ tx, ty, x: CHUTE.x, y: CHUTE.y, rot: rng.range(-1.2, 1.2), hat: rng.int(0, 2), s: rng.range(0.8, 1.15), t0: 0, state: 'wait', vx: 0, vy: 0, vr: 0 });
  }
  pile.sort((a, b) => b.ty - a.ty); // bottom first, so it grows upward

  const ready = () => readyAt >= 0;
  const jammed = () => ctx.time < jamUntil;
  const tabTop = (i: number): Pt => {
    const r = tabRigs[i];
    return r ? r.top : { x: xs[i], y: GROUND - tabSize * 0.95 };
  };
  const sheetsLeft = () => need - count;
  /** Mountain surface at x (for Tabs riding it). */
  const surface = (x: number) => {
    const d = (x - MOUND.x) / MOUND.half;
    return GROUND - MOUND.h * mound * Math.max(0, 1 - d * d);
  };

  const launchHat = (target: number, hat: number) => {
    flyers.push({
      from: { ...CHUTE }, to: () => tabTop(target), t0: ctx.time, dur: FLIGHT, hat, spin: rng.range(-1, 1), done: false,
      onLand: () => {
        hasHat[target] = true;
        tabSquash[target].kick(-4);
        tabExpr[target] = 'happy';
        pipPop[target].target = 1;
        pipPop[target].kick(10);
        ctx.sfx('boing', { pitch: 1.2 + target * 0.06, volume: 0.5 });
        if (hasHat.every(Boolean) && readyAt < 0 && ctx.phase === 'play') {
          // the moment: the button pops up, ready
          readyAt = ctx.time;
          btnUp.target = 1;
          btnUp.kick(9);
          ctx.sfx('ding', { pitch: 1.25 });
          ctx.fx.sparks(BUTTON.x, BUTTON.y - 20, { count: fxCount(ctx, 10), colours: [C.yellow, C.white] });
        }
      },
    });
  };

  const step = () => {
    const inc = steps[stepIdx] ?? 1;
    stepIdx++;
    machineSq.kick(-4);
    counterPop.kick(5);
    ottoSq.kick(3);
    ctx.fx.puff(HOPPER.x, HOPPER.y, { count: 4, size: 14 });
    for (let j = 0; j < inc && count < need; j++) {
      const target = count;
      count++;
      launchHat(target, hatOf[target]);
    }
    ctx.sfx('pop', { pitch: 0.9 + count * 0.07 });
    ctx.sfx('count', { pitch: 0.9 + count * 0.05, volume: 0.5 });
  };

  const swallow = (feed: Feed) => {
    if (fed[feed] > 0) return;
    overrun++;
    count++;
    fed[feed] = 0.001;
    ctx.sfx('whoosh', { pitch: 0.8 + overrun * 0.1 });
    ctx.sfx('pop', { pitch: 0.7 });
    machineSq.kick(-7);
    counterPop.kick(6);
    ctx.shake(0.12);
    ctx.fx.scraps(HOPPER.x, HOPPER.y, { count: fxCount(ctx, 8) });
  };

  const notYet = () => {
    jamUntil = ctx.time + JAM;
    notYetT = ctx.time;
    shakeT = ctx.time;
    btnWiggle.kick(14);
    btnPress.kick(4);
    ctx.sfx('buzz', { volume: 0.45, pitch: 1.3 });
    ctx.sfx('squeak', { pitch: 1.6, volume: 0.4 });
  };

  const press = () => {
    if (pressed) return;
    if (!ready() || jammed()) {
      notYet();
      return;
    }
    pressed = true;
    btnPress.target = 1;
    btnPress.kick(12);
    ctx.sfx('click');
    ctx.sfx('squeak', { pitch: 0.8 });
    ctx.fx.sparks(BUTTON.x, BUTTON.y, { count: 8, colours: [C.yellow, C.white] });
    machineSq.kick(3);
    ctx.win();
  };

  const startGag = (outcome: Outcome) => {
    const D = ctx.gagDuration;
    const gs = D / 2;
    const tl = new Timeline();
    if (outcome === 'win') {
      tl.at(0.05, () => { ctx.sfx('ding'); ottoEye = 'happy'; ctx.fx.puff(HOPPER.x, HOPPER.y - 10, { count: 6, size: 18 }); })
        .at(0.25 * gs, () => {
          ctx.sfx('cheer');
          for (let i = 0; i < need; i++) {
            const d = i * 0.06;
            tl.at(0.25 * gs + d, () => { tabExpr[i] = 'cheer'; tabLift[i].kick(ctx.reducedMotion ? -400 : -900); tabSquash[i].kick(4); });
          }
        })
        .at(0.4 * gs, () => { ctx.fx.confetti(200, 560, { count: fxCount(ctx, 40), power: 820, angle: -1.2 }); ctx.fx.confetti(480, 560, { count: fxCount(ctx, 40), power: 820, angle: -1.9 }); })
        .span(0.7 * gs, 1.05 * gs, (p) => (ottoHat = p))
        .at(1.05 * gs, () => { ottoSq.kick(-5); ctx.sfx('boing', { pitch: 1.3 }); ctx.fx.stars(otto.x, otto.y - R - 30, { count: 6 }); })
        .at(1.3 * gs, () => { for (let i = 0; i < need; i++) tabLift[i].kick(-600); ctx.sfx('laugh', { volume: 0.6 }); });
    } else {
      // over-production: nobody said stop, so Otto keeps going
      ottoEye = 'happy';
      btnUp.target = 0.6;
      // anticipation: everything Otto can reach goes in, one after another
      feeds.forEach((f, i) => tl.at((0.02 + i * 0.12) * D, () => swallow(f)));
      tl.at(0.06 * D, () => { hasHat.forEach((_, i) => (tabExpr[i] = 'surprised')); counterRoll = true; ctx.sfx('whoosh', { pitch: 0.6 }); });
      // consequence: a stream of hats builds a mountain under everyone's feet
      const streamEnd = 0.5;
      pile.forEach((h, i) => (h.t0 = (0.04 + (i / pile.length) * (streamEnd - 0.04)) * D));
      tl.at(0.2 * D, () => ctx.sfx('pop', { pitch: 1.1, volume: 0.4 }))
        .at(0.3 * D, () => { hasHat.forEach((_, i) => (tabExpr[i] = 'worried')); ctx.sfx('gasp', { volume: 0.5 }); })
        .at(0.42 * D, () => ctx.sfx('pop', { pitch: 1.4, volume: 0.4 }))
        // it sways...
        .span(0.52 * D, 0.7 * D, (p) => (sway = Math.sin(p * Math.PI * 3) * p * 1))
        .at(0.55 * D, () => ctx.sfx('squeak', { pitch: 0.6, volume: 0.6 }))
        // ...and topples
        .at(0.7 * D, () => topple())
        // settle: Otto, delighted with its work, gets a hat too
        .span(0.82 * D, 0.95 * D, (p) => (ottoHat = p))
        .at(0.95 * D, () => { ctx.sfx('ding', { pitch: 1.4 }); ottoSq.kick(-4); });
    }
    gag = tl;
  };

  const topple = () => {
    toppled = true;
    sway = 0;
    ctx.sfx('thud');
    ctx.sfx('whoosh', { pitch: 0.7 });
    ctx.shake(0.3);
    const cut = GROUND - MOUND.h * 0.3;
    for (const h of pile) {
      if (h.state === 'wait' || h.state === 'fly') { h.x = h.tx; h.y = h.ty; h.state = 'rest'; }
      if (h.y < cut) {
        h.state = 'fall';
        const left = h.x < MOUND.x + 60 || rng.chance(0.25);
        h.vx = left ? rng.range(-620, -140) : rng.range(120, 560);
        h.vy = rng.range(-380, -60);
        h.vr = rng.range(-9, 9);
      }
    }
    for (let i = 0; i < need; i++) {
      tabExpr[i] = 'surprised';
      tabTilt[i] = xs[i] < MOUND.x ? -0.5 : 0.5;
      tabSquash[i].kick(5);
    }
  };

  return {
    update(dt) {
      const t = ctx.time;
      machineSq.update(dt);
      counterPop.update(dt);
      btnPress.update(dt);
      btnUp.update(dt);
      btnWiggle.update(dt);
      ottoSq.update(dt);
      ottoTilt.update(dt);
      tabLift.forEach((s) => s.update(dt));
      tabSquash.forEach((s) => s.update(dt));
      pipPop.forEach((s) => s.update(dt));
      gag?.update(dt);
      for (const f of flyers) {
        if (!f.done && t - f.t0 >= f.dur) {
          f.done = true;
          f.onLand();
        }
      }
      for (const key of ['table', 'chair', 'curtain'] as const) if (fed[key] > 0) fed[key] = Math.min(1, fed[key] + dt * 4);
      counterShown = counterRoll ? Math.min(9999, counterShown + dt * (60 + counterShown * 5)) : count;

      // Otto shakes its head after a "not yet" press
      const sh = t - shakeT;
      ottoTilt.target = sh < 0.45 ? Math.sin(sh * 40) * 3 * (1 - sh / 0.45) : 0;

      if (ctx.phase === 'play') {
        if (stepIdx < stepAt.length && t >= stepAt[stepIdx]) step();
        // too late: the paper is gone, so Otto feeds the furniture
        if (ready() && !pressed && t >= readyAt + window) {
          swallow(feeds[0]);
          ctx.lose();
        }
      } else if (ctx.outcome === 'lose') {
        // the mountain: hats arc out of the chute onto their spots, then (maybe) topple
        const gt = ctx.gagTime;
        let landed = 0;
        for (const h of pile) {
          if (h.state === 'wait' && gt >= h.t0) { h.state = 'fly'; }
          if (h.state === 'fly') {
            const p = clamp((gt - h.t0) / 0.16);
            h.x = lerp(CHUTE.x, h.tx, p);
            h.y = lerp(CHUTE.y, h.ty, p) - Math.sin(p * Math.PI) * 120;
            if (p >= 1) { h.state = 'rest'; h.x = h.tx; h.y = h.ty; }
          } else if (h.state === 'fall') {
            h.vy += 2400 * dt;
            h.x += h.vx * dt;
            h.y += h.vy * dt;
            h.rot += h.vr * dt;
            const floor = GROUND + 8 - (h.hat % 2) * 10;
            if (h.y >= floor) {
              h.y = floor;
              if (h.vy > 260) { h.vy *= -0.32; h.vx *= 0.55; h.vr *= 0.5; }
              else { h.state = 'down'; h.vx = 0; }
            }
            if (h.x < -60 || h.x > 1340) h.state = 'down';
          }
          if (h.state === 'rest') landed++;
        }
        const target = toppled ? 0.3 : landed / pile.length;
        mound = toppled ? Math.max(0.3, mound - dt * 3) : Math.max(mound, target);
      }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      if (Math.hypot(e.x - BUTTON.x, e.y - (BUTTON.y + 10)) < BUTTON.r + 56) {
        press();
        return;
      }
      for (let i = 0; i < need; i++) {
        if (Math.abs(e.x - xs[i]) < spacing / 2 && e.y > GROUND - tabSize * 1.4 && e.y < GROUND + 20) {
          tabSquash[i].kick(-3);
          ctx.sfx('boing', { pitch: 1.5, volume: 0.4 });
          return;
        }
      }
      ctx.sfx('tap', { volume: 0.5 });
      ctx.fx.puff(e.x, e.y, { count: 4, size: 12 });
    },

    primaryTarget: () => ({ x: BUTTON.x, y: BUTTON.y }),

    onTimeout: () => 'lose',

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const live = ctx.phase === 'play';

      // ---- the room: curtain, decor, table with paper, chair
      if (fed.curtain < 1) drawCurtain(g, CURTAIN.x, CURTAIN.y, CURTAIN.w, fed.curtain);
      if (decor === 'bunting') drawBunting(g, t, hatShift);
      else if (decor === 'balloons') drawBalloons(g, t, hatShift);
      if (fed.chair < 1) drawFed(g, fed.chair, CHAIR.x, GROUND - 60, () => drawChair(g, CHAIR.x, GROUND + 6, CHAIR.w));
      // during the "say when" window Otto grips the next thing to feed in: it starts to lift
      const reaching = live && ready() && !pressed;
      const reachP = reaching ? phase(t, readyAt + 0.1, Math.max(0.2, window - 0.1)) : 0;
      const nextIsTable = feeds[0] === 'table';
      if (fed.table < 1) {
        drawFed(g, fed.table, TABLE.x, TABLE_TOP, () => {
          const lift = nextIsTable ? reachP : 0;
          g.save();
          g.translate(TABLE.x, GROUND + 6 - lift * 26);
          g.rotate(-lift * 0.06 + (reaching && nextIsTable ? Math.sin(t * 40) * 0.01 : 0));
          drawTable(g, 0, 0, TABLE.w);
          drawPaperStack(g, -30, TABLE_TOP - GROUND - 6, sheetsLeft(), need);
          if (decor === 'cake') drawCake(g, 66, TABLE_TOP - GROUND - 6, hatShift);
          g.restore();
        });
      }

      // ---- the button on its wall plate
      drawButton(g, ctx, btnPress.value, btnUp.value, btnWiggle.value, pressed, ready() && !jammed(), t, live);

      // ---- the "needed" pips: one per Tab, filling as hats land
      drawPips(g, ctx, need, hasHat, pipPop.map((s) => s.value), hatOf, overrun, Math.floor(counterShown), counterPop.value, t);

      // ---- the machine
      backing(g, MACHINE.x, GROUND + 8, MACHINE.w, MACHINE_H, 0.4);
      g.save();
      g.translate(MACHINE.x, GROUND + 8);
      const sq = machineSq.value;
      g.scale(1 / Math.sqrt(sq), sq);
      if (!drawSprite(g, 'prop-hat-machine', 0, 0, { w: MACHINE.w, anchor: [0.5, 1], flipX: true })) drawMachineFallback(g, MACHINE.w, MACHINE_H);
      g.restore();

      // ---- the hat mountain (behind the Tabs riding it), swaying as one before it topples
      const restHats = pile.filter((h) => h.state === 'rest' || h.state === 'down');
      g.save();
      if (sway) {
        g.translate(MOUND.x, GROUND);
        g.transform(1, 0, sway * 0.18, 1, 0, 0);
        g.translate(-MOUND.x, -GROUND);
      }
      for (const h of restHats) if (h.state === 'rest') drawHat(g, h.x, h.y, 78 * h.s, h.hat, h.rot);
      g.restore();
      for (const h of restHats) if (h.state === 'down') drawHat(g, h.x, h.y, 78 * h.s, h.hat, h.rot);

      // ---- Tabs (riding the mountain if there is one)
      for (let i = 0; i < need; i++) {
        const surf = mound > 0 ? Math.min(GROUND, surface(xs[i]) + 22) : GROUND;
        const sx = sway ? (GROUND - surf) * sway * 0.18 : 0;
        const r = drawTab(g, {
          x: xs[i] + sx, y: surf, size: tabSize, colour: tabCols[i % tabCols.length], expression: tabExpr[i], t, seed: i * 3 + 1,
          lookAt: live ? { x: CHUTE.x, y: CHUTE.y } : { x: otto.x, y: otto.y },
          lift: -Math.min(0, tabLift[i].value), squash: tabSquash[i].value, tilt: toppled ? tabTilt[i] * (1 - phase(ctx.gagTime, ctx.gagDuration * 0.8, 0.3)) : 0,
          arms: tabExpr[i] === 'cheer' ? 'up' : tabExpr[i] === 'surprised' && mound > 0 ? 'up' : 'none',
        });
        tabRigs[i] = r;
        if (hasHat[i]) drawHat(g, r.top.x + 4, r.top.y + 8, tabSize * 0.7, hatOf[i], 0.12 + Math.sin(i * 2.1) * 0.08);
        else if (live) drawHatGhost(g, r.top.x, r.top.y + 6, tabSize * 0.5, t + i * 0.3, ctx.reducedMotion);
      }
      // the stream and the topple are in front of everything
      for (const h of pile) if (h.state === 'fly' || h.state === 'fall') drawHat(g, h.x, h.y, 78 * h.s, h.hat, h.rot);

      // ---- flying hats to Tabs
      for (const f of flyers) {
        if (f.done) continue;
        const p = clamp((t - f.t0) / f.dur);
        const to = f.to();
        const x = lerp(f.from.x, to.x, p);
        const y = lerp(f.from.y, to.y, p) - Math.sin(p * Math.PI) * 150;
        drawHat(g, x, y, tabSize * 0.7, f.hat, f.spin * p * 6);
      }

      // ---- Otto, feeding the hopper
      const carryP = live ? carryPhase(t) : 1;
      const src = { x: TABLE.x - 30, y: TABLE_TOP - 30 };
      const handGo = ease.quadInOut(carryP);
      const grip = nextIsTable ? { x: TABLE.x - 70, y: TABLE_TOP + 4 } : { x: CHAIR.x - 30, y: GROUND - 120 };
      const hand = reaching
        ? { x: lerp(HOPPER.x + 60, grip.x, ease.backOut(reachP)), y: lerp(HOPPER.y - 40, grip.y, ease.backOut(reachP)) }
        : live ? { x: lerp(src.x, HOPPER.x + 10, handGo), y: lerp(src.y, HOPPER.y - 40, handGo) - Math.sin(handGo * Math.PI) * 70 } : { x: HOPPER.x + 40, y: HOPPER.y - 60 };
      const ox = otto.x + Math.sin(t * 2.2) * 8 + (mound > 0 ? 40 : 0);
      const oy = otto.y + (mound > 0 ? -60 * mound : 0);
      const rig = drawOtto(g, {
        x: ox, y: oy, radius: R, version: ctx.ottoVersion, t, eye: t - shakeT < 0.5 && live ? 'squint' : ottoEye, squash: ottoSq.value, tilt: ottoTilt.value * 0.05,
        lookAt: reaching ? grip : t - shakeT < 0.5 ? BUTTON : live ? hand : { x: 420, y: 520 },
        ground: GROUND - 4,
        armL: live ? { to: hand, hand: reaching ? 'palm' : 'mitten', bend: -30 } : ctx.outcome === 'lose' ? { to: { x: ox - R * 1.6, y: oy - R * 0.4 + Math.sin(t * 9) * 10 }, hand: 'palm' } : null,
      });
      if (live && !reaching && carryP < 0.98 && sheetsLeft() > 0) {
        paperRect(g, hand.x - 22, hand.y - 34, 44, 34, { fill: C.white, radius: 3, lineWidth: 3, lift: 3, seed: stepIdx });
      }
      if (reaching) exclaim(g, rig.antennaTip.x + 30, rig.antennaTip.y - 6, '?', ease.backOut(phase(t, readyAt, 0.15)));
      if (t - notYetT < 0.6 && live) {
        const p = phase(t - notYetT, 0, 0.14);
        say(g, BUTTON.x + 200, BUTTON.y + 40 - (t - notYetT) * 24, 'NOT YET!', { size: 32, scale: ease.backOut(p), tail: { x: BUTTON.x + 90, y: BUTTON.y + 20 }, fill: C.paper });
      }
      if (ottoHat > 0) {
        const p = ease.bounceOut(ottoHat);
        drawHat(g, rig.top.x + 6, lerp(rig.top.y - 260, rig.top.y + 12, p), R * 1.05, 1, 0.15);
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        if (outcome === 'win') {
          // one curious early press (it's not a loss), then the real one once the button pops up
          yield* waitUntil(() => count >= 2);
          if (!ready()) yield* tap(BUTTON.x, BUTTON.y);
          yield* waitUntil(() => ready() && !jammed());
          yield* wait(Math.min(0.14, window * 0.25));
          yield* tap(BUTTON.x, BUTTON.y);
        } else {
          // too eager, then distracted: press early, look away, and Otto never hears "stop"
          yield* waitUntil(() => count >= Math.max(1, need - 2));
          yield* tap(BUTTON.x + 20, BUTTON.y + 10);
        }
        yield* idle();
      })();
    },
  };

  /** 0..1 through the current carry (the hand reaches the hopper at each step). */
  function carryPhase(t: number): number {
    if (stepIdx >= stepAt.length) return 1;
    const next = stepAt[stepIdx];
    const prev = stepIdx === 0 ? 0 : stepAt[stepIdx - 1];
    return clamp((t - prev) / Math.max(0.05, next - prev));
  }
}

function storyDuration(tier: 1 | 2 | 3): number {
  return [6, 4.8, 4][tier - 1];
}

function drawHat(g: G, x: number, y: number, w: number, hat: number, rot: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (!drawSprite(g, HAT_IDS[hat % 3], 0, 0, { w, anchor: [0.5, 1] })) {
    const h = w * 1.25;
    g.fillStyle = HAT_FILL[hat % 3];
    g.strokeStyle = C.navy;
    g.lineWidth = Math.max(2, w * 0.05);
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(0, -h);
    g.lineTo(w / 2, 0);
    g.closePath();
    g.fill();
    g.stroke();
    paperCircle(g, 0, -h, w * 0.1, { fill: C.white, lineWidth: 2, lift: 0, shadow: 0 });
  }
  g.restore();
}

/** A dashed hat outline over a hatless head: "this one still needs one". */
function drawHatGhost(g: G, x: number, y: number, w: number, t: number, still: boolean) {
  const h = w * 1.2;
  g.save();
  g.translate(x, y - (still ? 0 : Math.abs(Math.sin(t * 3)) * 4));
  g.setLineDash([6, 6]);
  g.lineDashOffset = still ? 0 : -t * 20;
  g.strokeStyle = 'rgba(27,33,64,0.55)';
  g.lineWidth = 3.5;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(0, -h);
  g.lineTo(w / 2, 0);
  g.closePath();
  g.stroke();
  g.restore();
}

/** The "needed" pips: a hat outline per Tab that fills in as each hat lands, then a count. */
function drawPips(g: G, ctx: MicrogameContext, need: number, has: boolean[], pop: number[], hatOf: number[], over: number, counter: number, cpop: number, t: number) {
  const gap = 66;
  const w = need * gap + 150;
  const x0 = PIPS.x - w / 2;
  paperWash(g, x0 - 12, PIPS.y - 58, w + 24, 116, 0.55, 30);
  paperRect(g, x0, PIPS.y - 48, w, 96, { fill: C.white, radius: 22, lineWidth: 4.5, lift: 6, seed: 41 });
  for (let i = 0; i < need; i++) {
    const x = x0 + 44 + i * gap;
    if (has[i]) {
      const s = 0.6 + 0.4 * Math.min(1.2, pop[i]);
      g.save();
      g.translate(x, PIPS.y + 30);
      g.scale(s, s);
      drawHat(g, 0, 0, 46, hatOf[i], 0);
      g.restore();
    } else drawHatGhost(g, x, PIPS.y + 28, 42, t + i * 0.3, ctx.reducedMotion);
  }
  // the count: n/need, red once it goes over
  const cx = x0 + 44 + need * gap + 24;
  const done = has.filter(Boolean).length;
  const label = over > 0 ? String(Math.max(counter, need + over)).replace(/\B(?=(\d{3})+$)/g, ',') : `${done}/${need}`;
  g.save();
  g.translate(cx, PIPS.y + 2);
  g.scale(cpop, cpop);
  text(g, label, 0, 0, { size: 44, colour: over > 0 ? C.red : C.navy, maxWidth: 140 });
  g.restore();
}

function drawButton(g: G, ctx: MicrogameContext, press: number, up: number, wiggle: number, pressed: boolean, live: boolean, t: number, play: boolean) {
  const { x, y, r } = BUTTON;
  paperRect(g, x - 124, y - 126, 248, 270, { fill: C.white, radius: 22, lineWidth: 5, lift: 9, seed: 77 });
  for (const sx of [-100, 100]) paperCircle(g, x + sx, y - 102, 7, { fill: C.grey, lineWidth: 2.5, lift: 0, shadow: 0 });
  const readyNow = live || pressed;
  if (play && live && !pressed) {
    g.save();
    g.globalAlpha = 0.35 + 0.35 * calm(ctx, t, 8, 0.7);
    g.strokeStyle = C.red;
    g.lineWidth = 8;
    g.beginPath();
    g.arc(x, y - 6, r + 18 + (ctx.reducedMotion ? 0 : Math.sin(t * 8) * 3), 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  g.save();
  g.translate(x, y);
  g.rotate(Math.sin(t * 45) * wiggle * 0.012);
  // not ready: sunk into the plate and greyed, with a dashed "wait" collar. Ready: popped up, red.
  const sink = (1 - up) * 22;
  const sq = 1 - press * 0.3;
  if (!readyNow) {
    g.save();
    g.setLineDash([8, 7]);
    g.strokeStyle = 'rgba(27,33,64,0.5)';
    g.lineWidth = 4;
    g.beginPath();
    g.ellipse(0, 14, r + 6, r * 0.5, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  g.globalAlpha *= readyNow ? 1 : 0.55 + 0.45 * up;
  const id = pressed ? 'prop-button-pressed' : 'prop-button-up';
  if (readyNow ? !drawSprite(g, id, 0, 40 + sink, { w: r * 2.2, anchor: [0.5, 1], squash: sq * (0.8 + 0.2 * up) }) : true) {
    paperRect(g, -r, 6 + sink, r * 2, 34, { fill: C.navy, radius: 10, lineWidth: 4 });
    g.fillStyle = readyNow ? C.red : C.greyLight;
    g.strokeStyle = C.navy;
    g.lineWidth = 5;
    g.beginPath();
    g.ellipse(0, 4 + sink - 26 * sq * (0.4 + 0.6 * up), r * 0.85, r * 0.45 * sq + 8, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
  text(g, 'ENOUGH!', x, y + 100, { size: 40, colour: readyNow ? C.red : C.grey, outline: C.white, outlineWidth: 6, maxWidth: 230 });
}

function drawPaperStack(g: G, x: number, y: number, n: number, total: number) {
  const cols = [C.white, C.paper, C.pink, C.sky, C.white, C.paper, C.lilac];
  const shown = Math.max(0, n);
  for (let i = 0; i < shown; i++) {
    const yy = y - i * Math.min(14, 70 / Math.max(1, total));
    paperRect(g, x - 52 + Math.sin(i * 2.3) * 4, yy - 12, 104, 12, { fill: cols[i % cols.length], radius: 3, lineWidth: 3, lift: 2, seed: i + 50 });
  }
}

function drawCake(g: G, x: number, y: number, v: number) {
  paperRect(g, x - 34, y - 40, 68, 40, { fill: [C.pink, C.lilac, C.sky][v % 3], radius: 6, lineWidth: 3.5, lift: 2, seed: 61 });
  paperRect(g, x - 34, y - 48, 68, 14, { fill: C.white, radius: 6, lineWidth: 3.5, lift: 1, seed: 62 });
  paperRect(g, x - 3, y - 70, 6, 22, { fill: C.yellow, lineWidth: 2.5, lift: 0, shadow: 0 });
  paperCircle(g, x, y - 76, 5, { fill: C.coral, outline: null, lift: 0, shadow: 0 });
}

function drawBunting(g: G, t: number, v: number) {
  const cols = [[C.coral, C.yellow, C.lilac], [C.cyan, C.pink, C.yellow], [C.lilac, C.coral, C.sky]][v % 3];
  g.save();
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(330, 108);
  g.quadraticCurveTo(620, 160, 940, 108);
  g.stroke();
  for (let i = 0; i < 11; i++) {
    const p = (i + 0.5) / 11;
    const x = lerp(330, 940, p);
    const y = 108 + Math.sin(p * Math.PI) * 26;
    const sw = Math.sin(t * 2 + i) * 0.05;
    g.save();
    g.translate(x, y);
    g.rotate(sw);
    g.fillStyle = cols[i % 3];
    g.beginPath();
    g.moveTo(-16, 0);
    g.lineTo(16, 0);
    g.lineTo(0, 30);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  g.restore();
}

function drawBalloons(g: G, t: number, v: number) {
  const cols = [[C.coral, C.yellow, C.lilac], [C.cyan, C.pink, C.yellow], [C.lilac, C.coral, C.sky]][v % 3];
  const at = [[1180, 330], [1226, 296], [1268, 338]];
  at.forEach(([x, y], i) => {
    const bob = Math.sin(t * 2 + i) * 5;
    g.save();
    g.strokeStyle = C.navy;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(x, y + 30 + bob);
    g.quadraticCurveTo(x + 8, y + 90, 1226, 476);
    g.stroke();
    g.restore();
    g.save();
    g.translate(x, y + bob);
    g.scale(1, 1.2);
    paperCircle(g, 0, 0, 26, { fill: cols[i], lineWidth: 3.5, lift: 3, seed: 80 + i });
    g.restore();
  });
}

function drawFed(g: G, p: number, cx: number, cy: number, draw: () => void) {
  if (p <= 0) {
    draw();
    return;
  }
  // sucked toward the hopper, shrinking and spinning
  const e = ease.quadIn(p);
  g.save();
  g.translate(lerp(0, HOPPER.x - cx, e), lerp(0, HOPPER.y - cy, e) - Math.sin(p * Math.PI) * 80);
  g.translate(cx, cy);
  g.rotate(e * 2.4);
  g.scale(1 - e * 0.85, 1 - e * 0.85);
  g.translate(-cx, -cy);
  draw();
  g.restore();
}

function drawTable(g: G, x: number, y: number, w: number) {
  if (!drawSprite(g, 'prop-table', x, y, { w, anchor: [0.5, 1] })) {
    const h = w * (191 / 292);
    paperRect(g, x - w / 2, y - h, w, 26, { fill: C.wood, radius: 6, lineWidth: 4 });
    paperRect(g, x - w / 2 + 16, y - h + 20, 18, h - 20, { fill: C.wood, lineWidth: 3 });
    paperRect(g, x + w / 2 - 34, y - h + 20, 18, h - 20, { fill: C.wood, lineWidth: 3 });
  }
}

function drawChair(g: G, x: number, y: number, w: number) {
  if (!drawSprite(g, 'prop-chair', x, y, { w, anchor: [0.5, 1] })) {
    const h = w * (196 / 127);
    paperRect(g, x - w / 2, y - h, 16, h, { fill: C.yellow, lineWidth: 3 });
    paperRect(g, x - w / 2, y - h * 0.45, w, 16, { fill: C.yellow, lineWidth: 3 });
    paperRect(g, x + w / 2 - 16, y - h * 0.45, 16, h * 0.45, { fill: C.yellow, lineWidth: 3 });
  }
}

function drawCurtain(g: G, x: number, y: number, w: number, p: number) {
  const h = w * (283 / 324);
  g.save();
  if (p > 0) {
    const e = ease.quadIn(p);
    g.translate(lerp(0, HOPPER.x - x, e), lerp(0, HOPPER.y - (y + h / 2), e));
    g.translate(x, y + h / 2);
    g.rotate(-e * 2);
    g.scale(1 - e * 0.85, 1 - e * 0.85);
    g.translate(-x, -(y + h / 2));
  }
  // the window behind it
  paperRect(g, x - w * 0.36, y + 24, w * 0.72, h * 0.8, { fill: C.sky, radius: 6, lineWidth: 4, lift: 2, seed: 9 });
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x, y + 24);
  g.lineTo(x, y + 24 + h * 0.8);
  g.moveTo(x - w * 0.36, y + 24 + h * 0.4);
  g.lineTo(x + w * 0.36, y + 24 + h * 0.4);
  g.stroke();
  if (!drawSprite(g, 'prop-curtain', x, y, { w, anchor: [0.5, 0] })) {
    paperRect(g, x - w / 2, y, w, 18, { fill: C.wood, lineWidth: 3 });
    paperRect(g, x - w / 2, y + 14, w * 0.26, h * 0.85, { fill: C.coral, lineWidth: 3 });
    paperRect(g, x + w / 2 - w * 0.26, y + 14, w * 0.26, h * 0.85, { fill: C.coral, lineWidth: 3 });
  }
  g.restore();
}

function drawMachineFallback(g: G, w: number, h: number) {
  paperRect(g, -w * 0.4, -h * 0.75, w * 0.8, h * 0.75, { fill: C.lilac, radius: 14, lineWidth: 5 });
  paperRect(g, -w * 0.1, -h, w * 0.3, h * 0.28, { fill: C.greyLight, radius: 6, lineWidth: 4 });
  paperRect(g, -w * 0.5, -h * 0.45, w * 0.12, h * 0.12, { fill: C.greyLight, radius: 4, lineWidth: 4 });
}

export const partyhats: MicrogameDef = {
  meta: {
    id: 'partyhats',
    number: '1.4',
    title: 'Party Hats',
    verb: 'SAY WHEN!',
    act: 1,
    stamp: 'Stopping isn’t automatic',
    lesson: 'Nobody said when to stop, so Otto didn’t. More resources help with almost any goal, so a system without limits keeps gathering.',
    sources: ['SEQ-CONFLICT'],
    timeoutOutcome: 'lose',
    gagSeconds: 2,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const gy = box.y + box.h;
    // a hill of hats with a counter on top and Otto, delighted
    const cx = box.x + box.w / 2;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const hats: { x: number; y: number; rot: number; hat: number; s: number }[] = [];
    for (let i = 0; i < 70; i++) {
      const x = cx + (rnd() - 0.5) * box.w * 1.05;
      const d = (x - cx) / (box.w * 0.55);
      const surf = gy - box.h * 0.62 * Math.max(0, 1 - d * d);
      hats.push({ x, y: lerp(surf + 14 * s, gy + 20 * s, Math.pow(rnd(), 1.5)), rot: (rnd() - 0.5) * 2, hat: Math.floor(rnd() * 3), s: 0.8 + rnd() * 0.4 });
    }
    hats.sort((a, b) => a.y - b.y);
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    for (const h of hats) drawHat(g, h.x, h.y, 44 * s * h.s, h.hat, h.rot);
    drawTab(g, { x: cx - box.w * 0.22, y: gy - box.h * 0.42, size: 54 * s, colour: 'coral', expression: 'surprised', t, seed: 2 });
    g.restore();
    const ox = cx + box.w * 0.18, oy = box.y + box.h * 0.22;
    const rig = drawOtto(g, { x: ox, y: oy, radius: 36 * s, eye: 'happy', t, ground: null });
    drawHat(g, rig.top.x + 3 * s, rig.top.y + 6 * s, 36 * s, 1, 0.15);
    text(g, '9,999', cx - box.w * 0.2, box.y + box.h * 0.16, { size: 30 * s, colour: C.red, outline: C.white, outlineWidth: 5 * s });
  },
};
