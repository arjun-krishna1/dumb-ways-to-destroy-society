/**
 * 3.4 One Key Ring — SHARE IT!
 * Otto works perfectly. That isn't the problem: one crowned Tab holds a ring with every key in
 * town. Drag keys off the ring to the other residents before the town gate swings shut.
 * Every resident needs one. Tier 3: the crowned Tab snatches one back (telegraphed).
 *
 * Design notes (spec is silent / adjusted):
 * - A key dropped anywhere on the residents' side goes to the nearest resident without one, so
 *   the skill is speed and attention, not pixel-precise drops on a phone.
 * - The snatch is telegraphed for ~0.4 s (an "!" and a dotted line to the key) so it reads as
 *   a rule of the game rather than a cheat. You can only win once the snatch has happened.
 * - Keyboard: Space sends the next key to the next resident.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, bubble, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, hasSprite, lerp, paperRect, phase, sign, type G,
  type TabColour, type TabExpression, type TabRig,
} from '../kit';
import { drag, idle, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 644;
const GATE = { x: 640, bottom: 512, w: 470 };
const BOSS = { x: 236, size: 132 };
const OTTO = { x: 104, y: 250 };
const KEY_IDS = ['prop-key-yellow', 'prop-key-coral', 'prop-key-mint'];
const KEY_W = 50;
const DROP_X = 560;

interface Key { pos: Spring2; rot: Spring; state: 'ring' | 'held' | 'fly' | 'given'; owner: number; slot: number; sprite: string; flyT: number }
interface Resident { x: number; colour: TabColour; seed: number; size: number; key: number; expr: TabExpression; lift: Spring; squash: Spring; hand: { x: number; y: number } }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const n = tier === 1 ? 3 : 5;
  const colours = rng.shuffle<TabColour>(['yellow', 'lilac', 'mint', 'white', 'pink', 'cyan']);
  const xs = n === 3 ? [770, 950, 1130] : [686, 806, 926, 1046, 1166];
  const residents: Resident[] = xs.map((x, i) => ({
    x, colour: colours[i], seed: 40 + i * 3, size: n === 3 ? 100 : 88, key: -1, expr: 'worried', lift: new Spring(0, 260, 12),
    squash: new Spring(1, 380, 12), hand: { x: x + 50, y: GROUND - 90 },
  }));
  let ring = { x: 370, y: 529 }; // updated from the crowned Tab's hand every frame
  const slotPos = (slot: number, total: number) => {
    const a = lerp(0.15, Math.PI - 0.15, total <= 1 ? 0.5 : slot / (total - 1));
    return { x: ring.x + Math.cos(a) * 66, y: ring.y + 34 + Math.sin(a) * 50 };
  };
  const keys: Key[] = residents.map((_, i) => {
    const p = slotPos(i, n);
    return { pos: new Spring2(p.x, p.y, 320, 22), rot: new Spring(0, 160, 7), state: 'ring' as const, owner: -1, slot: i, sprite: KEY_IDS[i % 3], flyT: 0 };
  });

  // the snatch (tier 3)
  const snatchMode = tier === 3;
  let snatch: { at: number; victim: number; key: number; done: boolean } | null = null;
  const tele = tierValue(tier, [0.4, 0.4, 0.42]);
  let held: Key | null = null;
  let given = 0;
  const bossExpr = { v: 'smug' as TabExpression };
  const bossScale = new Spring(1, 200, 11);
  const bossLift = new Spring(0, 260, 12);
  const ringSwing = new Spring(0, 140, 5);
  const ottoSquash = new Spring(1, 300, 10);
  let ottoSalute = 0;
  let crownOff: { x: number; y: number; vx: number; vy: number; rot: number; vr: number } | null = null;
  let gateOpen = 1;
  let slam = 0;
  let bossRig: TabRig | null = null;
  let sash = 0;

  const ringKeys = () => keys.filter((k) => k.state === 'ring');
  const keyless = () => residents.map((r, i) => (r.key < 0 && !isTargeted(i) ? i : -1)).filter((i) => i >= 0);
  const isTargeted = (ri: number) => keys.some((k) => k.state === 'fly' && k.owner === ri);
  const resetSlots = () => {
    const rk = ringKeys();
    rk.forEach((k, i) => (k.slot = i));
  };

  const sendTo = (k: Key, ri: number) => {
    k.state = 'fly';
    k.owner = ri;
    k.flyT = 0;
    const r = residents[ri];
    k.pos.setTarget(r.hand.x, r.hand.y);
    ctx.sfx('whoosh', { pitch: 1.3, volume: 0.6 });
    resetSlots();
  };
  const returnToRing = (k: Key) => {
    k.state = 'fly';
    k.owner = -1;
    k.flyT = 0;
    ctx.sfx('swish', { pitch: 0.9 });
  };
  const nearestKeyless = (x: number): number => {
    const free = keyless();
    if (!free.length) return -1;
    return free.reduce((b, i) => (Math.abs(residents[i].x - x) < Math.abs(residents[b].x - x) ? i : b), free[0]);
  };

  const checkWin = () => {
    if (residents.every((r) => r.key >= 0) && (!snatchMode || snatch?.done)) ctx.win();
  };

  const hitKey = (x: number, y: number): Key | null => {
    let best: Key | null = null, bd = 76;
    for (const k of keys) {
      if (k.state !== 'ring') continue;
      const d = Math.hypot(k.pos.x.value - x, k.pos.y.value + 10 - y);
      if (d < bd) { bd = d; best = k; }
    }
    // a tap on the ring itself picks the nearest key on it
    if (!best && Math.hypot(ring.x - x, ring.y - y) < 80) best = ringKeys()[0] ?? null;
    return best;
  };

  return {
    update(dt) {
      const t = ctx.time;
      for (const k of keys) {
        if (k === held) k.pos.setTarget(ctx.pointer.x, ctx.pointer.y + 20);
        else if (k.state === 'ring') {
          const p = slotPos(k.slot, Math.max(1, ringKeys().length));
          k.pos.setTarget(p.x, p.y);
        } else if (k.state === 'fly') {
          k.flyT += dt;
          if (k.owner >= 0) {
            const r = residents[k.owner];
            k.pos.setTarget(r.hand.x, r.hand.y);
            if (Math.hypot(k.pos.x.value - r.hand.x, k.pos.y.value - r.hand.y) < 40 || k.flyT > 0.18) {
              k.state = 'given';
              r.key = keys.indexOf(k);
              r.expr = 'cheer';
              r.lift.kick(-260);
              r.squash.kick(-3);
              given++;
              ctx.sfx('clink');
              ctx.sfx('ding', { pitch: 1 + given * 0.08 });
              ctx.fx.stars(r.hand.x, r.hand.y, { count: 5, power: 240 });
              if (ctx.phase === 'play') checkWin();
            }
          } else {
            const p = slotPos(k.slot, Math.max(1, ringKeys().length + 1));
            k.pos.setTarget(p.x, p.y);
            if (Math.hypot(k.pos.x.value - p.x, k.pos.y.value - p.y) < 20 || k.flyT > 0.35) {
              k.state = 'ring';
              resetSlots();
              ringSwing.kick(4);
              ctx.sfx('clink', { pitch: 0.8 });
            }
          }
        } else if (k.state === 'given' && k.owner >= 0) {
          const r = residents[k.owner];
          k.pos.snap(r.hand.x, r.hand.y);
        }
        k.pos.update(dt);
        k.rot.target = k === held ? clamp(k.pos.x.velocity * 0.0008, -0.5, 0.5) : k.state === 'ring' ? Math.sin(t * 2 + k.slot) * 0.06 + ringSwing.value * 0.05 : 0;
        k.rot.update(dt);
      }
      residents.forEach((r) => { r.lift.update(dt); r.squash.update(dt); });
      bossScale.update(dt);
      bossLift.update(dt);
      ringSwing.update(dt);
      ottoSquash.update(dt);
      if (crownOff) {
        crownOff.vy += 1600 * dt;
        crownOff.x += crownOff.vx * dt;
        crownOff.y += crownOff.vy * dt;
        crownOff.rot += crownOff.vr * dt;
        if (crownOff.y > GROUND - 10) {
          crownOff.y = GROUND - 10;
          crownOff.vy *= -0.35;
          crownOff.vx *= 0.6;
          crownOff.vr *= 0.5;
          if (Math.abs(crownOff.vy) > 80) ctx.sfx('clink', { pitch: 0.7, volume: 0.5 });
        }
      }

      if (ctx.phase === 'play') {
        gateOpen = 1 - ease.quadIn(ctx.progress) * 0.86;
        // tier 3: the crowned Tab snatches one key back, with a clear wind-up
        if (snatchMode && !snatch && (given >= 3 || ctx.progress > 0.42)) {
          const owners = residents.map((r, i) => (r.key >= 0 ? i : -1)).filter((i) => i >= 0);
          if (owners.length) {
            const victim = owners[owners.length - 1];
            snatch = { at: t + tele, victim, key: residents[victim].key, done: false };
            bossExpr.v = 'determined';
            bossLift.kick(-140);
            ctx.sfx('alert');
          }
        }
        if (snatch && !snatch.done && t >= snatch.at) {
          snatch.done = true;
          const r = residents[snatch.victim];
          const k = keys[snatch.key];
          if (r.key === snatch.key) {
            r.key = -1;
            r.expr = 'sad';
            r.squash.kick(3);
            returnToRing(k);
            given--;
            ctx.sfx('whoosh', { pitch: 0.7 });
            ctx.sfx('snap');
            bossExpr.v = 'smug';
            ringSwing.kick(-6);
          }
          checkWin();
        }
        if (ctx.timeLeft < 0.9 && ctx.timeLeft + dt >= 0.9) ctx.sfx('squeak', { pitch: 0.6, volume: 0.6 });
        return;
      }
      const gt = ctx.gagTime;
      if (ctx.outcome === 'win') {
        gateOpen = Math.min(1, gateOpen + dt * 3);
        if (gt > 0.25 && !crownOff) {
          const top = bossRig?.top ?? { x: BOSS.x, y: GROUND - 180 };
          crownOff = { x: top.x - 10, y: top.y - 20, vx: -160, vy: -720, rot: 0, vr: -9 };
          ctx.sfx('boing');
          bossExpr.v = 'laugh';
          bossScale.kick(-1.5);
        }
        if (gt > 0.55 && gt - dt <= 0.55) {
          ctx.sfx('cheer');
          ctx.fx.confetti(900, 380, { count: 40 });
          residents.forEach((r, i) => r.lift.kick(-220 - i * 25));
        }
        if (gt > 1.1 && gt - dt <= 1.1) residents.forEach((r) => r.lift.kick(-160));
      } else {
        // the gate slams; one Tab runs Tabletop, and Otto, working perfectly, salutes
        gateOpen = Math.max(0, gateOpen - dt * 8);
        if (gateOpen <= 0 && !slam) {
          slam = 1;
          ctx.sfx('thud');
          ctx.shake(0.35);
          ctx.fx.puff(GATE.x, GATE.bottom - 10, { count: 10, size: 24 });
          residents.forEach((r) => (r.expr = 'sad'));
        }
        if (gt > 0.35 && gt - dt <= 0.35) {
          bossScale.target = 1.28;
          bossScale.kick(2);
          bossExpr.v = 'smug';
          ctx.sfx('powerup', { pitch: 0.8 });
        }
        sash = ease.backOut(phase(gt, 0.55, 0.25));
        ottoSalute = ease.backOut(phase(gt, 0.75, 0.25));
        if (gt > 0.75 && gt - dt <= 0.75) { ottoSquash.kick(3); ctx.sfx('ding', { pitch: 0.9 }); }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        const k = hitKey(e.x, e.y);
        if (!k) return;
        held = k;
        k.state = 'held';
        k.pos.snap(k.pos.x.value, k.pos.y.value);
        ringSwing.kick(5);
        ctx.sfx('grab');
        ctx.fx.sparks(k.pos.x.value, k.pos.y.value, { count: 4, colours: [C.yellow, C.white], size: 8 });
      } else if ((e.type === 'up' || e.type === 'cancel') && held) {
        const k = held;
        held = null;
        const x = k.pos.x.value;
        const ri = x > DROP_X ? nearestKeyless(x) : -1;
        if (ri >= 0) sendTo(k, ri);
        else returnToRing(k);
      }
    },

    onKey(k: KeyName) {
      if (k === 'primary') {
        const key = ringKeys()[0];
        const ri = nearestKeyless(1280);
        if (key && ri >= 0) {
          const free = keyless();
          sendTo(key, free[0]);
        } else ctx.sfx('tick', { pitch: 0.7 });
        return true;
      }
      return k === 'primaryUp';
    },

    primaryTarget: () => null,

    draw(g: G) {
      const t = ctx.time;
      drawGate(g, GATE.x, GATE.bottom, GATE.w, gateOpen);
      if (ctx.phase === 'play' && gateOpen < 0.45) {
        // the gate creaks: a warning wobble on the doors
        sign(g, GATE.x, GATE.bottom - GATE.w * (318 / 516) - 34, 'CLOSING', { size: 24, fill: C.yellow, colour: C.red, rotate: Math.sin(t * 18) * 0.05 });
      }

      // drop zone hint while dragging
      if (held) {
        g.save();
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.strokeStyle = 'rgba(255,255,255,0.7)';
        g.setLineDash([14, 10]);
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(DROP_X + 30, 300, 1280 - DROP_X - 50, 340, 30);
        g.fill();
        g.stroke();
        g.restore();
      }

      // Otto: working perfectly, OK badge and all
      const salute = ottoSalute;
      const ox = OTTO.x, oy = OTTO.y;
      const rigO = drawOtto(g, {
        x: ox, y: oy, radius: 62, version: ctx.ottoVersion, t, eye: ctx.outcome === 'lose' ? 'wide' : 'happy', squash: ottoSquash.value,
        lookAt: bossRig?.head ?? { x: BOSS.x, y: GROUND - 200 }, ground: GROUND - 6, badge: { text: 'OK' },
        armR: salute > 0 ? { to: { x: lerp(ox + 70, ox + 36, salute), y: lerp(oy + 40, oy - 58, salute) }, hand: 'palm', size: 20 } : null,
      });
      void rigO;

      // the crowned Tab with the ring
      const lose = ctx.outcome === 'lose';
      const bs = bossScale.value;
      bossRig = drawTab(g, {
        x: BOSS.x, y: GROUND, size: BOSS.size * bs, colour: 'coral', expression: bossExpr.v, t, seed: 17, lift: -Math.min(0, bossLift.value),
        arms: { l: 0.4, r: 1.95 }, lookAt: snatch && !snatch.done ? { x: residents[snatch.victim].x, y: GROUND - 80 } : held ? { x: held.pos.x.value, y: held.pos.y.value } : { x: 900, y: 500 },
        accessory: sash > 0 ? 'sash' : undefined, sashText: 'IN CHARGE',
      });
      ring = { x: bossRig.handR.x + 14, y: bossRig.handR.y + 6 };
      // crown
      if (!crownOff) {
        const sc = lose ? 1 + (bs - 1) * 1.5 : 1;
        if (!drawSprite(g, 'prop-crown', bossRig.top.x - BOSS.size * 0.1, bossRig.top.y + 6, { w: 70 * sc * bs, anchor: [0.5, 1], rotate: -0.12 })) crownCode(g, bossRig.top.x - 12, bossRig.top.y + 6, 60 * sc);
      } else if (!drawSprite(g, 'prop-crown', crownOff.x, crownOff.y, { w: 70, rotate: crownOff.rot, anchor: [0.5, 0.6] })) crownCode(g, crownOff.x, crownOff.y, 60);

      // the ring and its keys
      if (!drawSprite(g, 'prop-key-ring', ring.x, ring.y, { w: 96, rotate: ringSwing.value * 0.04 })) {
        g.strokeStyle = C.grey;
        g.lineWidth = 10;
        g.beginPath();
        g.arc(ring.x, ring.y, 40, 0, Math.PI * 2);
        g.stroke();
      }
      // snatch telegraph: a dotted pull-line to the key about to be taken
      if (snatch && !snatch.done && ctx.phase === 'play') {
        const r = residents[snatch.victim];
        const p = 1 - (snatch.at - t) / tele;
        g.save();
        g.strokeStyle = C.red;
        g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 30);
        g.lineWidth = 5;
        g.setLineDash([12, 10]);
        g.lineDashOffset = t * 60;
        g.beginPath();
        g.moveTo(ring.x, ring.y);
        g.quadraticCurveTo((ring.x + r.hand.x) / 2, Math.min(ring.y, r.hand.y) - 140, r.hand.x, r.hand.y);
        g.stroke();
        g.restore();
        exclaim(g, bossRig.top.x + 30, bossRig.top.y - 50, '!', ease.backOut(clamp(p * 3)));
      }

      // residents (behind the flying keys)
      residents.forEach((r, i) => {
        const has = r.key >= 0;
        const rig = drawTab(g, {
          x: r.x, y: GROUND, size: r.size, colour: r.colour, expression: r.expr, t, seed: r.seed, lift: -Math.min(0, r.lift.value), squash: r.squash.value,
          arms: has ? { l: 0.35, r: 2.55 } : r.expr === 'sad' ? 'down' : { l: 0.9, r: 1.25 },
          lookAt: held ? { x: held.pos.x.value, y: held.pos.y.value } : has ? { x: r.x + 60, y: GROUND - 220 } : { x: ring.x, y: ring.y },
        });
        r.hand = { x: rig.handR.x + 4, y: rig.handR.y + 18 };
        if (!has && ctx.phase === 'play') keySlot(g, rig.top.x + 16, rig.top.y - 56, t + i * 0.4, { x: rig.top.x - 4, y: rig.top.y - 4 });
        void i;
      });

      // keys
      const order = keys.slice().sort((a, b) => (a === held ? 1 : 0) - (b === held ? 1 : 0));
      for (const k of order) drawKey(g, k.sprite, k.pos.x.value, k.pos.y.value, k.rot.value, k === held ? 1.2 : 1);

      if (lose && slam) {
        sign(g, GATE.x + 10, GATE.bottom - GATE.w * (318 / 516) - 30, 'GATE CLOSED', { size: 30, fill: C.paper, colour: C.red, rotate: -0.05 });
      }
    },

    bot(outcome: Outcome): BotScript {
      return (function* () {
        yield* wait(0.25);
        if (outcome === 'win') {
          while (ctx.phase === 'play') {
            const k = ringKeys()[0];
            const free = keyless();
            if (!k || !free.length) {
              yield;
              continue;
            }
            const r = residents[free[0]];
            yield* drag(() => ({ x: k.pos.x.value, y: k.pos.y.value }), () => ({ x: r.x, y: GROUND - 120 }), 0.2);
          }
        } else {
          // shares one key, then dithers: drags another and drops it back near the ring
          const k = ringKeys()[0];
          yield* drag(() => ({ x: k.pos.x.value, y: k.pos.y.value }), { x: residents[0].x, y: GROUND - 120 }, 0.3);
          yield* waitUntil(() => ringKeys().length > 0, 1);
          const k2 = ringKeys()[0];
          if (k2) yield* drag(() => ({ x: k2.pos.x.value, y: k2.pos.y.value }), { x: 470, y: 380 }, 0.4);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- drawing helpers

function drawKey(g: G, id: string, x: number, y: number, rot: number, s: number) {
  // keys hang from their bow (top), so rotate about the top
  g.save();
  g.translate(x, y - 34 * s);
  g.rotate(rot);
  if (!drawSprite(g, id, 0, 0, { w: KEY_W * s, anchor: [0.5, 0.08] })) {
    g.fillStyle = C.yellow;
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 14 * s, 14 * s, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    paperRect(g, -5 * s, 26 * s, 10 * s, 50 * s, { fill: C.yellow, lineWidth: 3, shadow: 0, lift: 0 });
  }
  g.restore();
}

/** A little thought bubble with a key in it over a resident's head: "I need one of those". */
function keySlot(g: G, x: number, y: number, t: number, tail: { x: number; y: number }) {
  const yy = y + Math.sin(t * 3) * 3;
  bubble(g, x, yy, 76, 58, { thought: true, tail, seed: 12 });
  g.save();
  g.translate(x, yy);
  g.rotate(-0.5);
  g.strokeStyle = C.grey;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(-12, 0, 9, 0, Math.PI * 2);
  g.moveTo(-3, 0);
  g.lineTo(20, 0);
  g.moveTo(14, 0);
  g.lineTo(14, 7);
  g.moveTo(20, 0);
  g.lineTo(20, 8);
  g.stroke();
  g.restore();
}

function crownCode(g: G, x: number, y: number, w: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = C.yellow;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(-w / 2, -w * 0.5);
  g.lineTo(-w / 4, -w * 0.25);
  g.lineTo(0, -w * 0.55);
  g.lineTo(w / 4, -w * 0.25);
  g.lineTo(w / 2, -w * 0.5);
  g.lineTo(w / 2, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

/** The town gate; `open` 1 = wide open, 0 = shut. Doors swing about their hinges. */
function drawGate(g: G, x: number, bottom: number, w: number, open: number) {
  const h = w * (318 / 516);
  const left = x - w / 2;
  const sx = lerp(1, 0.3, clamp(open));
  const hingeL = left + w * 0.19, hingeR = left + w * 0.81;
  const draw = () => drawSprite(g, 'prop-gate-closed', x, bottom, { w, anchor: [0.5, 1] });
  const clip = (x0: number, x1: number, fn: () => void) => {
    g.save();
    g.beginPath();
    g.rect(x0, bottom - h - 10, x1 - x0, h + 20);
    g.clip();
    fn();
    g.restore();
  };
  const sprite = hasSprite('prop-gate-closed');
  const door = (hinge: number, x0: number, x1: number, dir: number) => {
    g.save();
    g.translate(hinge, 0);
    g.scale(sx, 1);
    g.translate(-hinge, 0);
    // a door swinging toward us looks a touch taller at its free edge
    if (sprite) clip(x0, x1, draw);
    else {
      paperRect(g, x0, bottom - h * 0.78, x1 - x0, h * 0.74, { fill: C.yellow, radius: 6, lineWidth: 4, seed: 9 + dir });
      for (let i = 1; i < 5; i++) {
        const bx = x0 + ((x1 - x0) * i) / 5;
        g.strokeStyle = C.navy;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(bx, bottom - h * 0.72);
        g.lineTo(bx, bottom - h * 0.1);
        g.stroke();
      }
    }
    g.restore();
  };
  door(hingeL, hingeL - 2, x, -1);
  door(hingeR, x, hingeR + 2, 1);
  if (sprite) {
    clip(left - 4, hingeL, draw);
    clip(hingeR, left + w + 4, draw);
  } else {
    paperRect(g, left, bottom - h, w * 0.19, h, { fill: C.mint, radius: 6, seed: 3 });
    paperRect(g, hingeR, bottom - h, w * 0.19, h, { fill: C.mint, radius: 6, seed: 4 });
  }
}

export const keyring: MicrogameDef = {
  meta: {
    id: 'keyring',
    number: '3.4',
    title: 'One Key Ring',
    verb: 'SHARE IT!',
    act: 3,
    stamp: 'Who holds the keys?',
    lesson: 'Nothing went wrong with Otto. One person simply ended up with all the keys. AI that stays under control can still concentrate power.',
    sources: ['SEQ-BIGDEAL'],
    timeoutOutcome: 'lose',
    // one drag per resident (plus the snatch at tier 3) needs a longer fuse than a single tap
    durationScale: [1.2, 1.5, 1.75],
    gagSeconds: 1.9,
    input: ['drag'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / 360, box.h / 300);
    const gy = box.y + box.h * 0.93;
    drawGate(g, box.x + box.w * 0.62, box.y + box.h * 0.72, 250 * s, 0);
    const rig = drawTab(g, { x: box.x + box.w * 0.24, y: gy, size: 110 * s, colour: 'coral', expression: 'smug', t, seed: 17, arms: { l: 0.4, r: 1.25 }, accessory: 'sash', sashText: 'IN CHARGE' });
    if (!drawSprite(g, 'prop-crown', rig.top.x - 12 * s, rig.top.y + 6 * s, { w: 80 * s, anchor: [0.5, 1], rotate: -0.12 })) crownCode(g, rig.top.x - 12 * s, rig.top.y, 60 * s);
    drawSprite(g, 'prop-key-ring', rig.handR.x + 12 * s, rig.handR.y + 6 * s, { w: 80 * s });
    for (let i = 0; i < 3; i++) drawKey(g, KEY_IDS[i], rig.handR.x + 12 * s + (i - 1) * 30 * s, rig.handR.y + 60 * s, (i - 1) * 0.3, s * 0.9);
    const ox = box.x + box.w * 0.9, oy = box.y + box.h * 0.3;
    drawOtto(g, { x: ox, y: oy, radius: 36 * s, eye: 'wide', t, ground: null, badge: { text: 'OK' }, armR: { to: { x: ox + 26 * s, y: oy - 44 * s }, hand: 'palm', size: 16 * s } });
  },
};
