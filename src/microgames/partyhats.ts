/**
 * 1.4 Party Hats — SAY WHEN!
 * Otto feeds paper into the hat machine; each hat flies onto a Tab's head and the counter climbs.
 * There is exactly enough paper for the Tabs waiting. Press ENOUGH when every Tab has a hat.
 * Too early: someone goes without. Too late: Otto runs out of paper and reaches for the table,
 * then the chairs, the curtains... and the room becomes a hill of hats.
 *
 * Tier 1: 5 Tabs, slow count. Tier 2: 5 Tabs, faster. Tier 3: 4–7 Tabs and the counter jumps
 * irregularly by 1 or 2 (always landing exactly on the target, so the moment is still catchable).
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperCircle, paperRect, phase,
  sign, text, type G, type OttoEye, type Pt, type TabColour, type TabExpression, type TabRig,
} from '../kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 648;
const MACHINE = { x: 770, w: 320 };
const MACHINE_H = MACHINE.w * (303 / 388);
const HOPPER = { x: MACHINE.x + 34, y: GROUND - MACHINE_H + 10 };
const CHUTE = { x: MACHINE.x - MACHINE.w * 0.42, y: GROUND - MACHINE_H * 0.42 };
const COUNTER = { x: MACHINE.x - 20, y: GROUND - MACHINE_H - 64 };
const TABLE = { x: 1105, w: 250 };
const TABLE_TOP = GROUND - TABLE.w * (191 / 292) + 14;
const CHAIR = { x: 1236, w: 112 };
const CURTAIN = { x: 1110, y: 112, w: 300 };
const BUTTON = { x: 252, y: 250, r: 70 };
const OTTO_HOME = { x: 990, y: 330 };
const OTTO_R = 66;
const HAT_IDS = ['prop-hat-coral', 'prop-hat-mint', 'prop-hat-yellow'] as const;
const HAT_FILL = [C.coral, C.mint, C.yellow];
const TAB_COLS: TabColour[] = ['yellow', 'coral', 'lilac', 'mint', 'white', 'pink', 'cyan'];

type Feed = 'paper' | 'table' | 'chair' | 'curtain';
interface Flyer { from: Pt; to: () => Pt; t0: number; dur: number; hat: number; onLand: () => void; done: boolean; spin: number; tiny?: boolean }
interface PileHat { x: number; y: number; rot: number; hat: number; s: number }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const need = tier === 3 ? rng.int(4, 7) : 5;
  const authored = tierValue(tier, [
    { start: 0.5, interval: 0.62 },
    { start: 0.38, interval: 0.44 },
    { start: 0.36, interval: 0.52 },
  ]);
  // the counter's increments: 1s, or a shuffled mix of 1s and 2s that sums exactly to `need`
  const steps: number[] = [];
  if (tier < 3) for (let i = 0; i < need; i++) steps.push(1);
  else {
    const twos = Math.floor(need / 2) - (need >= 6 ? 1 : 0);
    for (let i = 0; i < twos; i++) steps.push(2);
    for (let i = 0; i < need - twos * 2; i++) steps.push(1);
    rng.shuffle(steps);
    if (steps[steps.length - 1] === 1 && steps.includes(2) && rng.chance(0.5)) {
      // end on a jump sometimes, so the last moment can't be predicted by rhythm
      const j = steps.indexOf(2);
      steps[j] = 1;
      steps[steps.length - 1] = 2;
    }
  }
  // fit the schedule to the fuse; the final "say when" window keeps a human-sized floor
  const k = clamp(ctx.duration / storyDuration(tier), 0.4, 1);
  const window = Math.max(0.44, authored.interval * k);
  const start = authored.start * Math.max(k, 0.6);
  const budget = ctx.duration - 0.2 - window - start;
  const interval = Math.min(authored.interval * k, budget / Math.max(1, steps.length - 1));
  const stepAt = steps.map((_, i) => start + i * interval);

  let count = 0;
  let stepIdx = 0;
  let pressed = false;
  let overrun = 0; // items fed after the paper ran out
  const fed = { table: 0, chair: 0, curtain: 0 }; // 0..1 swallowed
  const hasHat = Array.from({ length: need }, () => false);
  const hatOf = Array.from({ length: need }, (_, i) => (i + (tier === 3 ? 1 : 0)) % 3);
  const tabExpr: TabExpression[] = Array.from({ length: need }, () => 'neutral');
  const tabLift = Array.from({ length: need }, () => new Spring(0, 260, 12));
  const tabSquash = Array.from({ length: need }, () => new Spring(1, 380, 11));
  const flyers: Flyer[] = [];
  const machineSq = new Spring(1, 420, 10);
  const counterPop = new Spring(1, 360, 10);
  const btnPress = new Spring(0, 520, 18);
  const ottoSq = new Spring(1, 300, 10);
  const ottoTilt = new Spring(0, 140, 9);
  let ottoEye: OttoEye = 'dot';
  let ottoHat = 0; // 0..1 hat landing on Otto
  let gag: Timeline | null = null;
  let pile = 0; // 0..1 hat mountain
  let counterShown = 0;
  let counterRoll = false;
  let earlyStop = false;
  let lookT = -1;
  let tinyHat = -1;

  // tab layout along the left
  const xs = Array.from({ length: need }, (_, i) => (need === 1 ? 320 : lerp(74, 560, i / (need - 1))));
  const spacing = need > 1 ? (560 - 74) / (need - 1) : 200;
  const tabSize = Math.min(96, spacing * 0.86);
  const tabRigs: (TabRig | null)[] = Array.from({ length: need }, () => null);

  // the hat mountain (precomputed so it is deterministic and stable)
  const pileHats: PileHat[] = [];
  for (let i = 0; i < 320; i++) {
    const x = rng.range(-80, 1360);
    const surf = pileSurface(x, 1);
    const y = lerp(surf + 30, GROUND + 70, Math.pow(rng.next(), 1.6));
    pileHats.push({ x, y, rot: rng.range(-1.2, 1.2), hat: rng.int(0, 2), s: rng.range(0.75, 1.15) });
  }
  pileHats.sort((a, b) => a.y - b.y);

  const tabTop = (i: number): Pt => {
    const r = tabRigs[i];
    return r ? r.top : { x: xs[i], y: GROUND - tabSize * 0.95 };
  };
  const nextFeed = (): Feed => (count < need ? 'paper' : overrun === 0 ? 'table' : overrun === 1 ? 'chair' : 'curtain');
  const sheetsLeft = () => need - count;

  const launchHat = (target: number | 'pile' | 'otto', hat: number) => {
    const from = { x: CHUTE.x, y: CHUTE.y };
    if (typeof target === 'number') {
      flyers.push({
        from, to: () => tabTop(target), t0: ctx.time, dur: 0.24, hat, spin: rng.range(-1, 1), done: false,
        onLand: () => {
          hasHat[target] = true;
          tabSquash[target].kick(-4);
          tabExpr[target] = 'happy';
          ctx.sfx('boing', { pitch: 1.2 + target * 0.06, volume: 0.5 });
        },
      });
    } else if (target === 'pile') {
      const tx = MACHINE.x - 240 + rng.range(-60, 60);
      flyers.push({ from, to: () => ({ x: tx, y: GROUND - 10 }), t0: ctx.time, dur: 0.3, hat, spin: rng.range(-3, 3), done: false, onLand: () => ctx.fx.puff(tx, GROUND, { count: 3, size: 12 }) });
    }
  };

  const step = () => {
    const inc = steps[stepIdx] ?? 1;
    stepIdx++;
    const feed = nextFeed();
    machineSq.kick(-4);
    counterPop.kick(5);
    ottoSq.kick(3);
    ctx.fx.puff(HOPPER.x, HOPPER.y, { count: 4, size: 14 });
    if (feed === 'paper') {
      for (let j = 0; j < inc; j++) {
        const target = count;
        count++;
        launchHat(target, hatOf[target]);
      }
      ctx.sfx('pop', { pitch: 0.9 + count * 0.07 });
      ctx.sfx('count', { pitch: 0.9 + count * 0.05, volume: 0.5 });
      if (count >= need) lookT = ctx.time; // the paper has run out
    } else {
      // nothing left to make hats from, so... the furniture
      swallow(feed);
      ctx.lose();
    }
  };

  const swallow = (feed: Feed) => {
    if (feed === 'paper') return;
    overrun++;
    count++;
    ctx.sfx('whoosh', { pitch: 0.8 + overrun * 0.1 });
    ctx.sfx('pop', { pitch: 0.7 });
    machineSq.kick(-7);
    counterPop.kick(6);
    ctx.shake(0.15);
    ctx.fx.scraps(HOPPER.x, HOPPER.y, { count: 8 });
    launchHat('pile', count % 3);
    if (feed === 'table') fed.table = 0.001;
    if (feed === 'chair') fed.chair = 0.001;
    if (feed === 'curtain') fed.curtain = 0.001;
  };

  const press = () => {
    pressed = true;
    btnPress.target = 1;
    btnPress.kick(12);
    ctx.sfx('click');
    ctx.sfx('squeak', { pitch: 0.8 });
    ctx.fx.sparks(BUTTON.x, BUTTON.y, { count: 8, colours: [C.yellow, C.white] });
    machineSq.kick(3);
    if (count === need) ctx.win();
    else {
      earlyStop = true;
      ctx.lose();
    }
  };

  const startGag = (outcome: Outcome) => {
    const gs = ctx.gagDuration / 2;
    const tl = new Timeline();
    if (outcome === 'win') {
      tl.at(0.05, () => { ctx.sfx('ding'); ottoEye = 'happy'; ctx.fx.puff(HOPPER.x, HOPPER.y - 10, { count: 6, size: 18 }); })
        .at(0.25 * gs, () => {
          ctx.sfx('cheer');
          for (let i = 0; i < need; i++) {
            const d = i * 0.06;
            tl.at(0.25 * gs + d, () => { tabExpr[i] = 'cheer'; tabLift[i].kick(-900); tabSquash[i].kick(4); });
          }
        })
        .at(0.4 * gs, () => { ctx.fx.confetti(200, 560, { count: 40, power: 820, angle: -1.2 }); ctx.fx.confetti(480, 560, { count: 40, power: 820, angle: -1.9 }); })
        .span(0.7 * gs, 1.05 * gs, (p) => (ottoHat = p))
        .at(1.05 * gs, () => { ottoSq.kick(-5); ctx.sfx('boing', { pitch: 1.3 }); ctx.fx.stars(OTTO_HOME.x, OTTO_HOME.y - OTTO_R - 30, { count: 6 }); })
        .at(1.3 * gs, () => { for (let i = 0; i < need; i++) tabLift[i].kick(-600); ctx.sfx('laugh', { volume: 0.6 }); });
    } else if (earlyStop) {
      ottoEye = 'sad';
      tl.at(0.15 * gs, () => { ctx.sfx('powerdown', { volume: 0.6 }); ctx.fx.puff(HOPPER.x, HOPPER.y, { count: 6, size: 18, colours: [C.greyLight] }); })
        .at(0.32 * gs, () => {
          // the machine coughs up one last, very small hat
          const i = hasHat.indexOf(false);
          if (i < 0) return;
          ctx.sfx('pop', { pitch: 2.2, volume: 0.6 });
          flyers.push({ from: { ...CHUTE }, to: () => tabTop(i), t0: ctx.time, dur: 0.3, hat: 2, spin: 0.4, done: false, tiny: true, onLand: () => { tinyHat = i; tabSquash[i].kick(-2); ctx.sfx('squeak', { pitch: 1.8, volume: 0.5 }); } });
        })
        .at(0.6 * gs, () => {
          ctx.sfx('gasp', { volume: 0.7 });
          hasHat.forEach((h, i) => { tabExpr[i] = h ? 'worried' : 'sad'; if (!h) tabSquash[i].kick(-3); });
        })
        .at(0.9 * gs, () => ottoTilt.kick(4));
    } else {
      // too late: nobody said stop, so Otto keeps going
      ottoEye = 'happy';
      const feeds: Feed[] = (['table', 'chair', 'curtain'] as Feed[]).slice(overrun);
      feeds.forEach((f, i) => tl.at((0.12 + i * 0.22) * gs, () => swallow(f)));
      tl.at(0.15 * gs, () => hasHat.forEach((_, i) => (tabExpr[i] = 'surprised')))
        .at(0.75 * gs, () => { counterRoll = true; ctx.sfx('whoosh', { pitch: 0.6 }); })
        .span(0.75 * gs, 1.55 * gs, (p, tt) => {
          pile = ease.cubicOut(p);
          if (Math.floor(tt * 14) !== Math.floor((tt - 1 / 60) * 14)) {
            ctx.sfx('pop', { pitch: 0.8 + p, volume: 0.35 });
            machineSq.kick(-3);
          }
        })
        .at(1.1 * gs, () => { ctx.shake(0.25); ctx.sfx('thud'); hasHat.forEach((_, i) => (tabExpr[i] = 'worried')); })
        .span(1.35 * gs, 1.65 * gs, (p) => (ottoHat = p))
        .at(1.65 * gs, () => { ctx.sfx('ding', { pitch: 1.4 }); ottoSq.kick(-4); });
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      machineSq.update(dt);
      counterPop.update(dt);
      btnPress.update(dt);
      ottoSq.update(dt);
      ottoTilt.update(dt);
      tabLift.forEach((s) => s.update(dt));
      tabSquash.forEach((s) => s.update(dt));
      gag?.update(dt);
      for (const f of flyers) {
        if (!f.done && t - f.t0 >= f.dur) {
          f.done = true;
          f.onLand();
        }
      }
      for (const key of ['table', 'chair', 'curtain'] as const) if (fed[key] > 0) fed[key] = Math.min(1, fed[key] + dt * 4);
      counterShown = counterRoll ? Math.min(9999, counterShown + dt * (200 + counterShown * 5)) : count;
      if (ctx.phase === 'play' && stepIdx < stepAt.length + 1) {
        const at = stepIdx < stepAt.length ? stepAt[stepIdx] : stepAt[stepAt.length - 1] + window;
        if (t >= at) step();
      }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      if (Math.hypot(e.x - BUTTON.x, e.y - BUTTON.y) < BUTTON.r + 40 && !pressed) {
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

      // ---- the room: curtain, table with paper, chair
      if (fed.curtain < 1) drawCurtain(g, CURTAIN.x, CURTAIN.y, CURTAIN.w, fed.curtain);
      if (fed.chair < 1) drawFed(g, fed.chair, CHAIR.x, GROUND - 60, () => drawChair(g, CHAIR.x, GROUND + 6, CHAIR.w));
      // Otto's grab on the table during the "say when" window: it starts to lift
      const reaching = ctx.phase === 'play' && count >= need;
      const reachP = reaching ? phase(t, lookT + 0.12, Math.max(0.2, window - 0.12)) : 0;
      if (fed.table < 1) {
        drawFed(g, fed.table, TABLE.x, TABLE_TOP, () => {
          g.save();
          g.translate(TABLE.x, GROUND + 6 - reachP * 26);
          g.rotate(-reachP * 0.06 + (reaching ? Math.sin(t * 40) * 0.01 : 0));
          drawTable(g, 0, 0, TABLE.w);
          drawPaperStack(g, -30, TABLE_TOP - GROUND - 6, sheetsLeft(), need);
          g.restore();
        });
      }

      // ---- the button on its wall plate
      drawButton(g, btnPress.value, pressed, t, ctx.phase === 'play');

      // ---- the machine
      g.save();
      g.translate(MACHINE.x, GROUND + 8);
      const sq = machineSq.value;
      g.scale(1 / Math.sqrt(sq), sq);
      if (!drawSprite(g, 'prop-hat-machine', 0, 0, { w: MACHINE.w, anchor: [0.5, 1], flipX: true })) drawMachineFallback(g, MACHINE.w, MACHINE_H);
      g.restore();
      // ---- hat mountain: it swallows the machine and lifts everyone up
      if (pile > 0) drawPile(g, pileHats, pile);

      // ---- Tabs
      for (let i = 0; i < need; i++) {
        const surf = pile > 0 ? Math.min(GROUND, pileSurface(xs[i], pile) + 26) : GROUND;
        const r = drawTab(g, {
          x: xs[i], y: surf, size: tabSize, colour: TAB_COLS[i % TAB_COLS.length], expression: tabExpr[i], t, seed: i * 3 + 1,
          lookAt: ctx.phase === 'play' ? { x: CHUTE.x, y: CHUTE.y } : { x: OTTO_HOME.x, y: OTTO_HOME.y },
          lift: -Math.min(0, tabLift[i].value), squash: tabSquash[i].value,
          arms: tabExpr[i] === 'cheer' ? 'up' : tabExpr[i] === 'sad' ? 'down' : 'none',
        });
        tabRigs[i] = r;
        if (hasHat[i]) drawHat(g, r.top.x + 4, r.top.y + 8, tabSize * 0.7, hatOf[i], 0.12 + Math.sin(i * 2.1) * 0.08);
        else if (i === tinyHat) drawHat(g, r.top.x + 2, r.top.y + 4, tabSize * 0.28, 2, 0.25);
        if (!hasHat[i] && ctx.outcome === 'lose' && earlyStop) exclaim(g, r.top.x + 30, r.top.y - 40, '?', ease.backOut(phase(ctx.gagTime, 0.5 + i * 0.05, 0.25)));
        else if (!hasHat[i] && ctx.phase === 'play') drawHatGhost(g, r.top.x, r.top.y + 6, tabSize * 0.5, t + i * 0.3);
      }

      if (pile <= 0) pencilStrut(g, COUNTER.x, COUNTER.y + 58, GROUND - MACHINE_H + 30);
      // the counter
      g.save();
      g.translate(COUNTER.x, Math.min(COUNTER.y, pileSurface(COUNTER.x, pile) - 40));
      const cp = counterPop.value;
      g.scale(cp, cp);
      const big = Math.floor(counterShown);
      paperRect(g, -84, -58, 168, 116, { fill: C.paper, radius: 16, lineWidth: 5, lift: 8, seed: 21 });
      paperCircle(g, -50, -36, 8, { fill: C.grey, lineWidth: 2.5, lift: 0, shadow: 0 });
      paperCircle(g, 50, -36, 8, { fill: C.grey, lineWidth: 2.5, lift: 0, shadow: 0 });
      text(g, 'HATS', 0, -32, { size: 24, colour: C.navy });
      text(g, String(big).replace(/\B(?=(\d{3})+$)/g, ','), 0, 18, { size: 66, colour: count > need ? C.red : C.navy, maxWidth: 150 });
      g.restore();

      // ---- flying hats
      for (const f of flyers) {
        if (f.done) continue;
        const p = clamp((t - f.t0) / f.dur);
        const to = f.to();
        const x = lerp(f.from.x, to.x, p);
        const y = lerp(f.from.y, to.y, p) - Math.sin(p * Math.PI) * 150;
        drawHat(g, x, y, tabSize * (f.tiny ? 0.28 : 0.7), f.hat, f.spin * p * 6);
      }

      // ---- Otto, feeding the hopper
      const carryP = ctx.phase === 'play' ? carryPhase(t) : 1;
      const src = nextFeed() === 'paper' ? { x: TABLE.x - 30, y: TABLE_TOP - 30 } : { x: TABLE.x + 40, y: TABLE_TOP + 10 };
      const handGo = ease.quadInOut(carryP);
      const hand = reaching
        ? { x: lerp(HOPPER.x + 60, TABLE.x - 70, ease.backOut(reachP)), y: lerp(HOPPER.y - 40, TABLE_TOP + 4, ease.backOut(reachP)) }
        : ctx.phase === 'play' ? { x: lerp(src.x, HOPPER.x + 10, handGo), y: lerp(src.y, HOPPER.y - 40, handGo) - Math.sin(handGo * Math.PI) * 70 } : { x: HOPPER.x + 40, y: HOPPER.y - 60 };
      const ox = OTTO_HOME.x + Math.sin(t * 2.2) * 8 + (pile > 0 ? -60 : 0);
      const oy = OTTO_HOME.y + (pile > 0 ? lerp(0, -120, pile) : 0);
      const rig = drawOtto(g, {
        x: ox, y: oy, radius: OTTO_R, version: ctx.ottoVersion, t, eye: ottoEye, squash: ottoSq.value, tilt: ottoTilt.value * 0.05,
        lookAt: reaching ? { x: TABLE.x, y: TABLE_TOP } : ctx.phase === 'play' ? hand : { x: 320, y: 560 },
        ground: pile > 0 ? null : GROUND - 4,
        armL: ctx.phase === 'play' ? { to: hand, hand: reaching ? 'palm' : 'mitten', bend: -30 } : ctx.outcome === 'lose' && earlyStop ? { to: { x: ox - 100, y: oy - 20 }, hand: 'palm' } : null,
        armR: ctx.outcome === 'lose' && earlyStop ? { to: { x: ox + 100, y: oy - 20 }, hand: 'palm' } : null,
      });
      if (ctx.phase === 'play' && !reaching && carryP < 0.98 && sheetsLeft() > 0) {
        // the sheet being carried
        paperRect(g, hand.x - 22, hand.y - 34, 44, 34, { fill: C.white, radius: 3, lineWidth: 3, lift: 3, seed: stepIdx });
      }
      if (reaching) exclaim(g, rig.antennaTip.x + 30, rig.antennaTip.y - 6, '?', ease.backOut(phase(t, lookT, 0.15)));
      if (ottoHat > 0) {
        const p = ease.bounceOut(ottoHat);
        drawHat(g, rig.top.x + 6, lerp(rig.top.y - 260, rig.top.y + 12, p), 70, 1, 0.15);
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        if (outcome === 'win') {
          yield* waitUntil(() => count >= need);
          yield* wait(Math.min(0.14, window * 0.3));
          yield* tap(BUTTON.x, BUTTON.y);
        } else {
          // say "when" too soon
          yield* waitUntil(() => count >= Math.max(1, need - 2));
          yield* tap(BUTTON.x + 20, BUTTON.y + 10);
        }
        yield* idle();
      })();
    },
  };

  /** 0..1 through the current carry (the hand reaches the hopper at each step). */
  function carryPhase(t: number): number {
    const next = stepIdx < stepAt.length ? stepAt[stepIdx] : stepAt[stepAt.length - 1] + window;
    const prev = stepIdx === 0 ? 0 : stepAt[stepIdx - 1];
    return clamp((t - prev) / Math.max(0.05, next - prev));
  }
}

function storyDuration(tier: 1 | 2 | 3): number {
  return [6, 4.8, 4][tier - 1];
}

/** y of the hat mountain's surface at x, for growth 0..1. */
function pileSurface(x: number, k: number): number {
  const top = lerp(GROUND, 150, k);
  const d = (x - 700) / 820;
  return lerp(GROUND, top + d * d * (GROUND - 150) * 0.55, k);
}

function drawPile(g: G, hats: PileHat[], k: number) {
  for (const h of hats) {
    const surf = pileSurface(h.x, k);
    const y = Math.max(h.y, surf + 30) - (1 - k) * 0;
    if (y > GROUND + 80 || surf >= GROUND - 2) continue;
    drawHat(g, h.x, y, 78 * h.s, h.hat, h.rot);
  }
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
function drawHatGhost(g: G, x: number, y: number, w: number, t: number) {
  const h = w * 1.2;
  g.save();
  g.translate(x, y - Math.abs(Math.sin(t * 3)) * 4);
  g.setLineDash([6, 6]);
  g.lineDashOffset = -t * 20;
  g.strokeStyle = 'rgba(27,33,64,0.45)';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(0, -h);
  g.lineTo(w / 2, 0);
  g.closePath();
  g.stroke();
  g.restore();
}

function drawButton(g: G, press: number, pressed: boolean, t: number, live: boolean) {
  const { x, y, r } = BUTTON;
  paperRect(g, x - 128, y - 118, 256, 250, { fill: C.white, radius: 22, lineWidth: 5, lift: 9, seed: 77 });
  for (const sx of [-104, 104]) paperCircle(g, x + sx, y - 94, 7, { fill: C.grey, lineWidth: 2.5, lift: 0, shadow: 0 });
  if (live && !pressed) {
    g.save();
    g.globalAlpha = 0.3 + 0.25 * Math.sin(t * 8);
    g.strokeStyle = C.red;
    g.lineWidth = 7;
    g.beginPath();
    g.arc(x, y - 6, r + 16 + Math.sin(t * 8) * 3, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  const sq = 1 - press * 0.3;
  const id = pressed ? 'prop-button-pressed' : 'prop-button-up';
  if (!drawSprite(g, id, x, y + 40, { w: r * 2.2, anchor: [0.5, 1], squash: sq })) {
    paperRect(g, x - r, y + 6, r * 2, 34, { fill: C.navy, radius: 10, lineWidth: 4 });
    g.fillStyle = C.red;
    g.strokeStyle = C.navy;
    g.lineWidth = 5;
    g.beginPath();
    g.ellipse(x, y + 4 - 26 * sq, r * 0.85, r * 0.45 * sq + 8, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  text(g, 'ENOUGH!', x, y + 88, { size: 40, colour: C.red, outline: C.white, outlineWidth: 6, maxWidth: 230 });
}

function drawPaperStack(g: G, x: number, y: number, n: number, total: number) {
  const cols = [C.white, C.paper, C.pink, C.sky, C.white, C.paper, C.lilac];
  const shown = Math.max(0, n);
  for (let i = 0; i < shown; i++) {
    const yy = y - i * Math.min(14, 70 / Math.max(1, total));
    paperRect(g, x - 52 + Math.sin(i * 2.3) * 4, yy - 12, 104, 12, { fill: cols[i % cols.length], radius: 3, lineWidth: 3, lift: 2, seed: i + 50 });
  }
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

function pencilStrut(g: G, x: number, y0: number, y1: number) {
  g.save();
  g.strokeStyle = C.navy;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 30, y0 - 4);
  g.lineTo(x - 30, y1);
  g.moveTo(x + 30, y0 - 4);
  g.lineTo(x + 30, y1);
  g.stroke();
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
    stamp: 'Enough is a setting',
    lesson: "Nobody said when to stop, so Otto didn't. More resources help with almost any goal, so a system without limits keeps gathering.",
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
    const hats: PileHat[] = [];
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
    sign(g, cx - box.w * 0.2, box.y + box.h * 0.16, '9999', { size: 30 * s, fill: C.paper, colour: C.red });
  },
};
