/**
 * 3.5 Tip the Balance — STACK IT!  (contested: the loss card reads EXPERTS DISAGREE)
 * A red-eyed rogue Otto sits on the right of a seesaw. Tap to hop green defender Ottos from
 * the tray onto the left. Left must outweigh right when the fuse ends. Tap too fast and the
 * wobbling stack topples. Tier 3: the rogue grows during the round.
 *
 * Design notes (spec is silent / adjusted):
 * - Wobble is a visible quantity: every landing adds sway, sway settles over time, and the stack
 *   only topples when a landing arrives on top of a lot of sway. A steady rhythm (about three
 *   taps a second) is always safe; mashing is not. Defenders go wide-eyed and sweat when the
 *   stack is near its limit, and the tray's next defender only bounces when it is safe.
 * - A topple resolves the round at once (the stack can't be rebuilt in time anyway), and a
 *   settled stack that outweighs a fully grown rogue wins at once instead of waiting out the fuse.
 * - The rogue's growth at tier 3 is announced with a pump and a "+1" pop, at fixed beats.
 * - This is the only game where Otto's eye is red: that Otto has explicitly gone rogue.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, lerp, paperRect, phase, text, type G, type OttoRig,
  type TabExpression,
} from '../kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const PIVOT = { x: 640, y: 532 };
const PLANK_W = 760;
const ARM = 268; // where the stack and the rogue sit along the plank
const DEF_R = 38;
const STEP = DEF_R * 1.86;
const TRAY = { x: 150, y: GROUND };
const NET = { x: 1160 };
const FLIGHT = 0.26;

interface Flyer { t: number; from: { x: number; y: number } }
interface Loose { x: number; y: number; vx: number; vy: number; rot: number; vr: number; eye: 'wide' | 'sad' | 'happy'; arc: { t0: number; from: { x: number; y: number }; slot: number } | null }

function create(ctx: MicrogameContext): Microgame {
  const { tier } = ctx;
  const D = ctx.duration;
  let rogueW = tier === 1 ? 2 : 3;
  if (tier === 3) rogueW = 2;
  const growAt = tier === 3 ? [D * 0.3, D * 0.58] : [];
  const kick = tierValue(tier, [0.36, 0.38, 0.4]);
  const settle = 2.7;
  const trayCount = tier === 3 ? 7 : rogueW + 3;

  let stack = 0; // landed defenders
  let launched = 0; // taps used (in flight or landed)
  const flyers: Flyer[] = [];
  let wob = 0;
  let toppled = false;
  const angle = new Spring(0.18, 70, 9);
  const rogueR = new Spring(rogueR0(rogueW), 260, 9);
  const rogueSquash = new Spring(1, 320, 9);
  const landSquash = new Spring(1, 360, 10);
  const trayBounce = new Spring(0, 400, 12);
  const netLift = new Spring(0, 160, 12);
  let loose: Loose[] = [];
  let trayFly: { x: number; y: number; vx: number; vy: number; rot: number } | null = null;
  let rogueFlight = -1; // 0..1 into the net (win gag)
  let caught = false;
  let gag: Timeline | null = null;
  let netExpr: TabExpression = 'worried';
  let defEye: 'dot' | 'happy' | 'sad' = 'dot';
  let lastRig: OttoRig | null = null;
  let settled = 0;
  const pops: { x: number; y: number; t0: number; label: string }[] = [];

  /** Where the net's hoop is, given how far it's raised (0..1). */
  let hand = { x: NET.x + 40, y: GROUND - 70 };
  const hoop = (up = netLift.value) => ({ x: hand.x - lerp(96, 110, clamp(up)), y: hand.y + lerp(34, -180, clamp(up)) });
  /** A spot inside the net's bag for the n-th thing caught. */
  const inNet = (n: number) => {
    const h = hoop(1);
    return { x: h.x - 6 + ((n % 3) - 1) * 20, y: h.y + 34 - Math.floor(n / 3) * 16 };
  };

  function rogueR0(w: number) {
    return 40 * Math.sqrt(w) + 6;
  }

  const world = (lx: number, ly: number, a = angle.value) => ({
    x: PIVOT.x + lx * Math.cos(a) - ly * Math.sin(a),
    y: PIVOT.y + lx * Math.sin(a) + ly * Math.cos(a),
  });
  const sway = (i: number) => Math.sin(ctx.time * 9.5) * wob * i * 7;
  const defLocal = (i: number) => ({ x: -ARM + sway(i), y: -10 - DEF_R - i * STEP });
  const safeToDrop = () => wob + kick < 0.86;
  const targetAngle = () => clamp((rogueW - stack) * 0.075, -0.24, 0.24);

  const drop = () => {
    if (toppled || launched >= trayCount) {
      trayBounce.kick(-200);
      ctx.sfx('tick', { pitch: 0.7 });
      return;
    }
    launched++;
    flyers.push({ t: 0, from: { x: TRAY.x, y: TRAY.y - 70 } });
    trayBounce.kick(-420);
    ctx.sfx('spring', { pitch: 1.1 + launched * 0.04 });
    ctx.fx.puff(TRAY.x, TRAY.y - 50, { count: 4, size: 12 });
  };

  const land = () => {
    stack++;
    wob += kick + stack * 0.015;
    landSquash.value = 0.78;
    landSquash.kick(3);
    angle.kick(-0.9);
    const top = world(defLocal(stack - 1).x, defLocal(stack - 1).y);
    ctx.sfx('thud', { volume: 0.7 });
    ctx.sfx('boing', { pitch: 1.2 + stack * 0.05, volume: 0.45 });
    ctx.fx.puff(top.x, top.y + DEF_R, { count: 5, size: 14 });
    if (wob > 1) topple();
  };

  const topple = () => {
    toppled = true;
    // the stack comes apart: each defender tumbles off to the left
    for (let i = 0; i < stack; i++) {
      const p = world(defLocal(i).x, defLocal(i).y);
      loose.push({ x: p.x, y: p.y, vx: -120 - i * 70 + Math.sin(i * 7) * 60, vy: -300 - i * 60, rot: 0, vr: -4 - i, eye: 'wide', arc: null });
    }
    stack = 0;
    ctx.sfx('whoosh', { pitch: 0.8 });
    ctx.shake(0.3);
    ctx.lose();
  };

  const startGag = (o: Outcome) => {
    const tl = new Timeline();
    flyers.length = 0;
    if (o === 'win') {
      // slam left, catapult the rogue into the butterfly net
      tl.at(0, () => { angle.target = -0.3; angle.kick(-2); ctx.sfx('thud'); ctx.shake(0.25); defEye = 'happy'; })
        .at(0.12, () => { rogueFlight = 0; rogueSquash.kick(-4); ctx.sfx('spring', { pitch: 0.8 }); netExpr = 'determined'; netLift.target = 1; })
        .span(0.12, 0.8, (p) => (rogueFlight = p))
        .at(0.8, () => { caught = true; ctx.sfx('boing', { pitch: 0.7 }); ctx.sfx('swish'); netLift.kick(-3); netExpr = 'cheer'; const h = hoop(); ctx.fx.stars(h.x, h.y, { count: 8, power: 300 }); })
        .at(1.0, () => { ctx.sfx('cheer'); ctx.fx.confetti(PIVOT.x - 200, 260, { count: 36 }); })
        .at(1.4, () => netLift.kick(-2));
    } else {
      // slam right; the left end flings the defenders and the tray off the desk
      tl.at(toppled ? 0.35 : 0, () => {
        angle.target = 0.32;
        angle.kick(3);
        ctx.sfx('thud');
        ctx.shake(0.45);
        rogueSquash.kick(-4);
        for (let i = 0; i < stack; i++) {
          const p = world(defLocal(i).x, defLocal(i).y);
          loose.push({ x: p.x, y: p.y, vx: 0, vy: 0, rot: 0, vr: 0, eye: 'wide', arc: null });
        }
        stack = 0;
        // everything on the left gets flung over the rogue... into the net
        loose.forEach((l, i) => (l.arc = { t0: ctx.gagTime + i * 0.07, from: { x: l.x, y: l.y }, slot: i }));
        netLift.target = 1;
        trayFly = { x: TRAY.x, y: TRAY.y, vx: -120, vy: -900, rot: 0 };
        ctx.sfx('spring', { pitch: 0.6 });
        defEye = 'sad';
        netExpr = 'surprised';
      })
        .at(1.0, () => { netExpr = 'worried'; ctx.sfx('gasp'); });
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      rogueR.update(dt);
      rogueSquash.update(dt);
      landSquash.update(dt);
      trayBounce.update(dt);
      netLift.update(dt);
      gag?.update(dt);
      for (const l of loose) {
        if (l.arc) {
          const k = clamp((ctx.gagTime - l.arc.t0) / 0.75);
          const to = inNet(l.arc.slot);
          l.x = lerp(l.arc.from.x, to.x, ease.sineInOut(k));
          l.y = lerp(l.arc.from.y, to.y, ease.sineInOut(k)) - Math.sin(k * Math.PI) * 300;
          l.rot = k < 1 ? k * 10 : Math.sin(ctx.time * 10 + l.arc.slot) * 0.2;
          if (k >= 1 && l.eye === 'wide') {
            l.eye = 'sad';
            ctx.sfx('boing', { pitch: 0.8 + l.arc.slot * 0.1, volume: 0.6 });
            netLift.kick(-2);
          }
          continue;
        }
        l.vy += 1700 * dt;
        l.x += l.vx * dt;
        l.y += l.vy * dt;
        l.rot += l.vr * dt;
      }
      if (trayFly) {
        trayFly.vy += 1700 * dt;
        trayFly.x += trayFly.vx * dt;
        trayFly.y += trayFly.vy * dt;
        trayFly.rot -= 7 * dt;
      }
      if (ctx.phase === 'play') {
        wob = Math.max(0, wob * Math.exp(-settle * dt));
        angle.target = targetAngle();
        for (const f of flyers) f.t += dt / FLIGHT;
        while (flyers.length && flyers[0].t >= 1) {
          flyers.shift();
          if (!toppled) land();
        }
        if (t < 0.12 && t + dt >= 0.12) {
          rogueSquash.kick(-3);
          ctx.sfx('thud', { pitch: 0.7 });
          ctx.shake(0.1);
        }
        // once the left outweighs the right, the rogue can't grow any more and the stack has
        // settled, the result is certain: tip it now rather than make the player wait
        const grown = growAt.every((at) => t >= at);
        if (!toppled && stack > rogueW && grown && !flyers.length && wob < 0.2) settled += dt;
        else settled = 0;
        if (settled > 0.4) ctx.win();
        for (const at of growAt) {
          if (t >= at && t - dt < at) {
            rogueW++;
            rogueR.target = rogueR0(rogueW);
            rogueSquash.kick(5);
            ctx.sfx('powerup', { pitch: 0.7 + rogueW * 0.08 });
            const p = world(ARM, -10 - rogueR.value * 2);
            pops.push({ x: p.x + 50, y: p.y - 10, t0: t, label: '+1' });
          }
        }
      }
      angle.update(dt);
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') drop();
    },

    primaryTarget: () => ({ x: TRAY.x, y: TRAY.y - 60 }),

    onTimeout: () => (!toppled && stack > rogueW ? 'win' : 'lose'),

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const a = angle.value;
      const play = ctx.phase === 'play';

      // the net-holder on the right (Sage)
      const netUp = netLift.value;
      // the net goes behind its holder (hand position from the previous frame)
      const hp = hoop();
      drawNet(g, hand, hp);
      const tabRig = drawTab(g, {
        x: NET.x, y: GROUND, size: 84, colour: 'mint', expression: netExpr, t, seed: 23,
        arms: { l: 0.4, r: lerp(1.1, 2.4, clamp(netUp)) }, lookAt: world(ARM, -60),
      });
      hand = tabRig.handR;
      // the fulcrum
      if (!drawSprite(g, 'prop-fulcrum', PIVOT.x, GROUND, { w: 150, anchor: [0.5, 1] })) {
        paperRect(g, PIVOT.x - 60, PIVOT.y, 120, GROUND - PIVOT.y, { fill: C.mintDeep, radius: 8 });
      }

      // the plank with everything on it
      g.save();
      g.translate(PIVOT.x, PIVOT.y);
      g.rotate(a);
      if (!drawSprite(g, 'prop-seesaw-plank', 0, -2, { w: PLANK_W, anchor: [0.5, 0.62] })) {
        paperRect(g, -PLANK_W / 2, -16, PLANK_W, 26, { fill: C.paper, radius: 10, seed: 2 });
      }
      g.restore();

      // tray of defenders, waiting
      if (!trayFly) drawTray(g, TRAY.x, TRAY.y, 0, Math.max(0, trayCount - launched), t, trayBounce.value, play && safeToDrop() && launched < trayCount, defEye);
      else drawTray(g, trayFly.x, trayFly.y, trayFly.rot, 0, t, 0, false, defEye);

      // the stack
      const nervous = play && wob > 0.5;
      for (let i = 0; i < stack; i++) {
        const l = defLocal(i);
        const p = world(l.x, l.y);
        const sq = i === stack - 1 ? landSquash.value : 1;
        lastRig = defender(g, p.x, p.y + (1 - sq) * DEF_R * 0.6, DEF_R, t, i * 1.7, nervous ? 'wide' : defEye === 'dot' ? 'dot' : defEye, sq, a + sway(i) * 0.004);
        if (nervous && i === stack - 1) sweat(g, p.x + DEF_R * 0.9, p.y - DEF_R * 0.5, t);
      }
      void lastRig;
      // defenders in flight
      for (const f of flyers) {
        const k = clamp(f.t);
        const top = world(defLocal(stack + flyers.indexOf(f)).x, defLocal(stack + flyers.indexOf(f)).y);
        const e = ease.sineInOut(k);
        const x = lerp(f.from.x, top.x, e), y = lerp(f.from.y, top.y, e) - Math.sin(k * Math.PI) * 170;
        defender(g, x, y, DEF_R, t, 0, 'happy', 1 + Math.sin(k * Math.PI) * 0.12, k * -0.6);
      }

      // the rogue
      const rr = rogueR.value;
      let rp = world(ARM, -10 - rr);
      let rot = a;
      let radius = rr;
      if (rogueFlight >= 0) {
        const k = caught ? 1 : ease.quadInOut(rogueFlight);
        const from = rp, to = inNet(1);
        rp = { x: lerp(from.x, to.x, k), y: lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 170 };
        rot = caught ? Math.sin(t * 14) * 0.25 : k * 9;
        radius = lerp(rr, 40, k);
      }
      drawOtto(g, {
        x: rp.x, y: rp.y, radius, version: 3, t, eye: caught ? 'sad' : ctx.outcome === 'lose' && ctx.gagTime > 0.5 ? 'happy' : 'wide', eyeColour: C.red, ballColour: C.red,
        squash: rogueSquash.value, tilt: rot, ground: rogueFlight >= 0 ? null : undefined, lookAt: world(-ARM, -120), seed: 9,
      });

      // flung bits (and, on a loss, the defenders the net caught instead)
      let inside = 0;
      for (const l of loose) {
        if (l.y > 900) continue;
        const done = l.arc && ctx.gagTime >= l.arc.t0 + 0.75;
        if (done) inside++;
        defender(g, l.x, l.y, done ? 24 : DEF_R, t, 1, l.eye === 'wide' ? 'wide' : 'sad', 1, l.rot);
      }
      if (caught || inside) drawNetMesh(g, hp.x - 6, hp.y + 28, 50);

      // "+1" growth pops
      for (const p of pops) {
        const age = t - p.t0;
        if (age > 0.8) continue;
        const s = ease.backOut(clamp(age / 0.2));
        if (!drawSprite(g, 'fx-burst', p.x, p.y - age * 40, { w: 92 * s, alpha: 1 - phase(age, 0.6, 0.2) })) { /* text only */ }
        text(g, p.label, p.x, p.y - age * 40 + 2, { size: 40 * s, colour: C.red, outline: C.white, outlineWidth: 6, alpha: 1 - phase(age, 0.6, 0.2) });
      }
    },

    bot(outcome: Outcome): BotScript {
      return (function* () {
        yield* wait(0.2);
        if (outcome === 'win') {
          // a steady rhythm: wait for the sway to settle before each tap
          while (ctx.phase === 'play') {
            const need = (tier === 3 ? 4 : rogueW) + 1;
            if (launched < need) {
              yield* waitUntil(() => safeToDrop() && flyers.length === 0, 2);
              yield* tap(TRAY.x, TRAY.y - 60);
              yield* wait(0.05);
            } else yield;
          }
        } else {
          // mashes: four taps as fast as a thumb goes
          for (let i = 0; i < 5; i++) {
            yield* tap(TRAY.x, TRAY.y - 60);
            yield* wait(0.02);
          }
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- drawing helpers

/** A green defender Otto: Otto tinted mint, green eye and antenna ball, a little shield badge. */
function defender(g: G, x: number, y: number, r: number, t: number, seed: number, eye: 'dot' | 'happy' | 'wide' | 'sad', squash: number, tilt: number): OttoRig {
  const rig = drawOtto(g, { x, y, radius: r, version: 1, t, eye, eyeColour: C.greenDeep, ballColour: C.green, squash, tilt, ground: null, seed, bob: false, badge: { text: '+', colour: C.green } });
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = C.mint;
  g.beginPath();
  g.ellipse(rig.centre.x, rig.centre.y, r / Math.sqrt(squash) + 1, r * squash + 1, tilt, 0, Math.PI * 2);
  g.fill();
  g.restore();
  return rig;
}

function sweat(g: G, x: number, y: number, t: number) {
  const p = (t * 2.5) % 1;
  g.save();
  g.globalAlpha = 1 - p;
  g.fillStyle = C.cyan;
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5;
  const yy = y + p * 26;
  g.beginPath();
  g.moveTo(x, yy - 12);
  g.quadraticCurveTo(x + 8, yy, x, yy + 6);
  g.quadraticCurveTo(x - 8, yy, x, yy - 12);
  g.fill();
  g.stroke();
  g.restore();
}

function drawTray(g: G, x: number, y: number, rot: number, waiting: number, t: number, bounce: number, ready: boolean, eye: 'dot' | 'happy' | 'sad') {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const show = Math.min(3, waiting);
  for (let i = 0; i < show; i++) {
    const lx = (i - (show - 1) / 2) * 62;
    const hop = i === show - 1 ? (ready ? Math.abs(Math.sin(t * 7)) * 10 : 0) - bounce * 0.05 : 0;
    defender(g, lx, -44 - hop, 30, t, i * 2.3, ready && i === show - 1 ? 'happy' : eye === 'sad' ? 'sad' : 'dot', 1, 0);
  }
  if (!drawSprite(g, 'prop-tray', 0, 4, { w: 230, anchor: [0.5, 1] })) paperRect(g, -110, -36, 220, 40, { fill: C.paper, radius: 8, seed: 5 });
  g.restore();
}

/** The butterfly net: its hoop sits at `hp`, its handle runs back to the holder's hand. */
function drawNet(g: G, hand: { x: number; y: number }, hp: { x: number; y: number }) {
  // in the sprite the handle end lies at about 161° from the hoop centre
  const rot = Math.atan2(hand.y - hp.y, hand.x - hp.x) - 2.814;
  if (!drawSprite(g, 'prop-butterfly-net', hp.x, hp.y, { w: 250, rotate: rot, anchor: [0.78, 0.48] })) {
    g.strokeStyle = C.yellowDeep;
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(hand.x, hand.y);
    g.lineTo(hp.x, hp.y);
    g.stroke();
    g.strokeStyle = C.cyan;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(hp.x, hp.y, 40, 0, Math.PI * 2);
    g.stroke();
  }
}

/** Netting drawn over whatever has been caught, clipped to the bag. */
function drawNetMesh(g: G, x: number, y: number, r: number) {
  g.save();
  g.beginPath();
  g.ellipse(x, y, r, r * 0.95, 0, 0, Math.PI * 2);
  g.clip();
  g.strokeStyle = 'rgba(27,33,64,0.5)';
  g.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    g.beginPath();
    g.moveTo(x + i * r * 0.25 - r, y - r);
    g.lineTo(x + i * r * 0.25 + r, y + r);
    g.moveTo(x + i * r * 0.25 + r, y - r);
    g.lineTo(x + i * r * 0.25 - r, y + r);
    g.stroke();
  }
  g.restore();
}

export const balance: MicrogameDef = {
  meta: {
    id: 'balance',
    number: '3.5',
    title: 'Tip the Balance',
    verb: 'STACK IT!',
    act: 3,
    stamp: 'Keep defenders ahead',
    lesson: 'One view: what matters is the balance, so keep the defenders ahead of anything that goes rogue. Another view: a strong enough rogue AI can\'t be outweighed at all. Researchers disagree.',
    sources: ['SIX-SURVIVE', 'SEQ-WIN'],
    timeoutOutcome: 'lose',
    contested: true,
    durationScale: [1, 1, 1.1],
    gagSeconds: 1.8,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / 360, box.h / 300);
    const px = box.x + box.w * 0.5, gy = box.y + box.h * 0.94;
    const py = gy - 80 * s;
    drawSprite(g, 'prop-fulcrum', px, gy, { w: 90 * s, anchor: [0.5, 1] });
    g.save();
    g.translate(px, py);
    g.rotate(0.3);
    if (!drawSprite(g, 'prop-seesaw-plank', 0, 0, { w: 330 * s, anchor: [0.5, 0.62] })) paperRect(g, -165 * s, -8 * s, 330 * s, 14 * s, { fill: C.paper });
    g.restore();
    const rx = px + Math.cos(0.3) * 130 * s, ry = py + Math.sin(0.3) * 130 * s - 46 * s;
    drawOtto(g, { x: rx, y: ry, radius: 44 * s, version: 3, t, eye: 'wide', eyeColour: C.red, ballColour: C.red, ground: null, tilt: 0.3 });
    defender(g, box.x + box.w * 0.16, box.y + box.h * 0.22, 24 * s, t, 1, 'wide', 1, -0.6);
    defender(g, box.x + box.w * 0.3, box.y + box.h * 0.12, 24 * s, t, 2, 'wide', 1, -1.4);
  },
};
