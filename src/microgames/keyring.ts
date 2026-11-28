/**
 * 3.4 One Key Ring — SHARE THE KEYS!
 * Otto works perfectly. That isn't the problem: one crowned Tab holds a ring with every key in
 * town. Hand the keys out to the other residents before the town gate swings shut. Every
 * resident needs one. Tier 3: the crowned Tab snatches one back (telegraphed).
 *
 * Design notes (adjusted after playtest round 1):
 * - A key that lands hangs on a lanyard round the resident's neck, so who holds what is obvious
 *   at a glance. A resident's "I need a key" thought bubble stays until their key lands.
 * - Input grammar: drag a key and it drops where the POINTER lets go (onto the keyless resident
 *   nearest the pointer), not where the spring-lagged sprite happens to be. A tap on the ring
 *   or a key sends the next key to the next keyless resident; a tap on a keyless resident sends
 *   them one. Keys still in flight when the fuse ends are delivered before the timeout is judged.
 * - Fewer residents on short Overtime fuses (cut content, never extend time). The fuse is at
 *   most ×1.25 the act timer.
 * - The loss gag never shows everyone holding keys: when the gate shuts, the crowned Tab reels
 *   every handed-out key back onto the ring.
 * - The crowned Tab is lilac in Act 3 (coral on the coral wall disappeared), with a soft halo.
 * - Keyboard: Space sends the next key to the next resident.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, bubble, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, hasSprite, lerp, paperRect, phase, sign,
  type G, type TabColour, type TabExpression, type TabRig,
} from '../kit';
import { halo, pulseOf } from './act3kit';
import { drag, idle, tap, wait, waitUntil, type BotScript } from './bot';
import { type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 644;
const GATE = { x: 556, bottom: 520, w: 380 };
const BOSS = { x: 214, size: 150 };
/** Otto at capability size: v3 is far too big for the frame and leans in from the left edge. */
const OTTO_AT = [{ x: 96, y: 250, r: 56 }, { x: 112, y: 236, r: 92 }, { x: -24, y: 250, r: 236 }] as const;
const KEY_IDS = ['prop-key-yellow', 'prop-key-coral', 'prop-key-mint'];
const KEY_FILL = [C.yellow, C.coral, C.mint];
const KEY_W = 54;
const DROP_X = 640;
const TAP_SLOP = 30;
const LANYARD = [C.red, C.cyan, C.lilacDeep, C.greenDeep];

interface Key { pos: Spring2; rot: Spring; state: 'ring' | 'held' | 'fly' | 'given'; owner: number; slot: number; sprite: string; fill: string; flyT: number }
interface Resident { x: number; colour: TabColour; seed: number; size: number; key: number; expr: TabExpression; lift: Spring; squash: Spring; anchor: { x: number; y: number }; lanyard: string }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const base = 6 / Math.max(0.1, ctx.tempo);
  // tier 3 trades a resident for the snatch, so the action count stays fair for a drag game
  let n = tier === 2 ? 4 : 3;
  if (base < 3.4) n = 3;
  const bossColour: TabColour = ctx.act === 3 ? 'lilac' : 'coral';
  // residents never match the boss or the act wall (mint / yellow / coral-pink)
  const wallClash: TabColour[] = ctx.act === 1 ? ['mint'] : ctx.act === 2 ? ['yellow'] : ['pink'];
  const pool = (['yellow', 'lilac', 'mint', 'white', 'pink', 'cyan'] as TabColour[]).filter((c) => c !== bossColour && !wallClash.includes(c));
  const colours = rng.shuffle(pool);
  const xs = n === 3 ? [800, 962, 1124] : [742, 874, 1006, 1138];
  const size = n === 3 ? 118 : 106;
  // the key's bow hangs just under the mouth, so the key itself covers the lower body, not the face
  const anchorOf = (x: number, lift = 0) => ({ x: x + 2, y: GROUND - lift - size * 0.34 - size * 0.24 + 28 });
  const residents: Resident[] = xs.map((x, i) => ({
    x, colour: colours[i % colours.length], seed: 40 + i * 3, size, key: -1, expr: 'worried', lift: new Spring(0, 260, 12),
    squash: new Spring(1, 380, 12), anchor: anchorOf(x), lanyard: LANYARD[i % LANYARD.length],
  }));
  let ring = { x: 330, y: 529 }; // updated from the crowned Tab's hand every frame
  const slotPos = (slot: number, total: number) => {
    const a = lerp(0.15, Math.PI - 0.15, total <= 1 ? 0.5 : slot / (total - 1));
    return { x: ring.x + Math.cos(a) * 66, y: ring.y + 34 + Math.sin(a) * 50 };
  };
  const keys: Key[] = residents.map((_, i) => {
    const p = slotPos(i, n);
    return { pos: new Spring2(p.x, p.y, 320, 22), rot: new Spring(0, 160, 7), state: 'ring' as const, owner: -1, slot: i, sprite: KEY_IDS[i % 3], fill: KEY_FILL[i % 3], flyT: 0 };
  });

  // the snatch (tier 3)
  const snatchMode = tier === 3;
  let snatch: { at: number; victim: number; key: number; done: boolean } | null = null;
  const tele = 0.45;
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
  let reeled = false;

  const ringKeys = () => keys.filter((k) => k.state === 'ring');
  const isTargeted = (ri: number) => keys.some((k) => k.state === 'fly' && k.owner === ri);
  const keyless = () => residents.map((r, i) => (r.key < 0 && !isTargeted(i) ? i : -1)).filter((i) => i >= 0);
  const resetSlots = () => ringKeys().forEach((k, i) => (k.slot = i));

  const sendTo = (k: Key, ri: number) => {
    k.state = 'fly';
    k.owner = ri;
    k.flyT = 0;
    const r = residents[ri];
    k.pos.setTarget(r.anchor.x, r.anchor.y);
    ctx.sfx('whoosh', { pitch: 1.3, volume: 0.6 });
    resetSlots();
  };
  const returnToRing = (k: Key) => {
    k.state = 'fly';
    k.owner = -1;
    k.flyT = 0;
    ctx.sfx('swish', { pitch: 0.9 });
  };
  /** The keyless resident nearest x (the one under the pointer wins). */
  const nearestKeyless = (x: number): number => {
    const free = keyless();
    if (!free.length) return -1;
    return free.reduce((b, i) => (Math.abs(residents[i].x - x) < Math.abs(residents[b].x - x) ? i : b), free[0]);
  };
  const land = (k: Key) => {
    const r = residents[k.owner];
    k.state = 'given';
    r.key = keys.indexOf(k);
    r.expr = 'cheer';
    r.lift.kick(-240);
    r.squash.kick(-3);
    given++;
    ctx.sfx('clink');
    ctx.sfx('ding', { pitch: 1 + given * 0.08 });
    ctx.fx.stars(r.anchor.x, r.anchor.y, { count: 5, power: 240 });
  };

  const allHold = () => residents.every((r) => r.key >= 0);
  const checkWin = () => {
    if (ctx.phase === 'play' && allHold() && (!snatchMode || snatch?.done)) ctx.win();
  };

  const hitKey = (x: number, y: number): Key | null => {
    let best: Key | null = null, bd = 72;
    for (const k of keys) {
      if (k.state !== 'ring') continue;
      const d = Math.hypot(k.pos.x.value - x, k.pos.y.value + 6 - y);
      if (d < bd) { bd = d; best = k; }
    }
    // a press on the ring itself picks the first key on it
    if (!best && Math.hypot(ring.x - x, ring.y + 20 - y) < 92) best = ringKeys()[0] ?? null;
    return best;
  };
  const hitResident = (x: number, y: number): number => {
    for (let i = 0; i < residents.length; i++) {
      const r = residents[i];
      if (Math.abs(x - r.x) < 66 && y > GROUND - r.size * 1.34 - 110 && y < GROUND + 10) return i;
    }
    return -1;
  };
  /** Tap: the next ring key goes to `ri` (or the first keyless resident). */
  const giveNext = (ri = -1): boolean => {
    const k = ringKeys()[0];
    const free = keyless();
    const to = ri >= 0 && free.includes(ri) ? ri : free[0];
    if (!k || to === undefined) {
      ctx.sfx('tick', { pitch: 0.7 });
      return false;
    }
    ringSwing.kick(5);
    sendTo(k, to);
    return true;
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
            k.pos.setTarget(r.anchor.x, r.anchor.y);
            if (Math.hypot(k.pos.x.value - r.anchor.x, k.pos.y.value - r.anchor.y) < 40 || k.flyT > 0.2) {
              land(k);
              checkWin();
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
          k.pos.snap(r.anchor.x, r.anchor.y);
        }
        k.pos.update(dt);
        k.rot.target = k === held ? clamp(k.pos.x.velocity * 0.0008, -0.5, 0.5) : k.state === 'ring' ? Math.sin(t * 2 + k.slot) * 0.06 + ringSwing.value * 0.05 : k.state === 'given' ? Math.sin(t * 3 + k.owner) * 0.08 : 0;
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
        gateOpen = 1 - ease.quadIn(ctx.progress);
        // tier 3: the crowned Tab snatches one key back, with a clear wind-up
        if (snatchMode && !snatch && (given >= 2 || ctx.progress > 0.35)) {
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
          ctx.fx.confetti(940, 380, { count: ctx.reducedMotion ? 16 : 40 });
          residents.forEach((r, i) => { r.expr = 'cheer'; r.lift.kick(-220 - i * 25); });
        }
        if (gt > 1.1 && gt - dt <= 1.1) residents.forEach((r) => r.lift.kick(-160));
      } else {
        // the gate slams; the crowned Tab reels every key back onto the ring; one Tab runs
        // Tabletop, and Otto, working perfectly, salutes
        gateOpen = Math.max(0, gateOpen - dt * 8);
        if (gateOpen <= 0 && !slam) {
          slam = 1;
          ctx.sfx('thud');
          ctx.shake(0.35);
          ctx.fx.puff(GATE.x, GATE.bottom - 10, { count: 10, size: 24 });
        }
        if (gt > 0.15 && !reeled) {
          reeled = true;
          for (const k of keys) {
            if (k.state === 'given' || k.state === 'fly' || k.state === 'held') {
              if (k.owner >= 0 && k.state === 'given') residents[k.owner].key = -1;
              returnToRing(k);
            }
          }
          held = null;
          residents.forEach((r) => (r.expr = 'sad'));
          ringSwing.kick(-8);
          ctx.sfx('whoosh', { pitch: 0.6 });
        }
        if (gt > 0.4 && gt - dt <= 0.4) {
          bossScale.target = 1.25;
          bossScale.kick(2);
          bossExpr.v = 'smug';
          ctx.sfx('powerup', { pitch: 0.8 });
        }
        sash = ease.backOut(phase(gt, 0.55, 0.25));
        ottoSalute = ease.backOut(phase(gt, 0.8, 0.25));
        if (gt > 0.8 && gt - dt <= 0.8) { ottoSquash.kick(3); ctx.sfx('ding', { pitch: 0.9 }); }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        const k = hitKey(e.x, e.y);
        if (k) {
          held = k;
          k.state = 'held';
          k.pos.snap(k.pos.x.value, k.pos.y.value);
          ringSwing.kick(5);
          ctx.sfx('grab');
          ctx.fx.sparks(k.pos.x.value, k.pos.y.value, { count: 4, colours: [C.yellow, C.white], size: 8 });
          return;
        }
        const ri = hitResident(e.x, e.y);
        if (ri >= 0 && residents[ri].key < 0) {
          giveNext(ri);
          return;
        }
        ctx.sfx('tick', { pitch: 0.8, volume: 0.5 });
      } else if ((e.type === 'up' || e.type === 'cancel') && held) {
        const k = held;
        held = null;
        k.state = 'ring';
        const moved = Math.hypot(e.x - e.startX, e.y - e.startY);
        if (moved < TAP_SLOP && e.type === 'up') {
          // a tap on the ring / a key: the next key goes to the next keyless resident
          giveNext();
          return;
        }
        // a drag: resolve at the POINTER, not the lagging sprite
        const under = hitResident(e.x, e.y);
        const ri = e.x <= DROP_X ? -1 : under >= 0 && keyless().includes(under) ? under : nearestKeyless(e.x);
        if (ri >= 0) sendTo(k, ri);
        else returnToRing(k);
      }
    },

    onKey(k: KeyName) {
      if (k === 'primary') {
        giveNext();
        return true;
      }
      return k === 'primaryUp';
    },

    primaryTarget: () => null,

    onTimeout() {
      // keys already in flight are delivered before the timeout is judged
      for (const k of keys) if (k.state === 'fly' && k.owner >= 0) land(k);
      return allHold() ? 'win' : 'lose';
    },

    draw(g: G) {
      const t = ctx.time;
      const lose = ctx.outcome === 'lose';

      // Otto, at capability size, behind everything: working perfectly, OK badge and all
      const o = OTTO_AT[ctx.ottoVersion - 1];
      drawOtto(g, {
        x: o.x, y: o.y, radius: o.r, version: ctx.ottoVersion, t, eye: lose ? 'wide' : 'happy', squash: ottoSquash.value, seed: 4,
        lookAt: bossRig?.head ?? { x: BOSS.x, y: GROUND - 200 }, ground: ctx.ottoVersion === 3 ? null : GROUND - 6, badge: { text: 'OK' },
        armR: ottoSalute > 0 ? { to: { x: lerp(o.x + o.r * 1.1, o.x + o.r * 0.55, ottoSalute), y: lerp(o.y + o.r * 0.6, o.y - o.r * 0.95, ottoSalute) }, hand: 'palm', size: Math.min(34, o.r * 0.32) } : null,
      });

      drawGate(g, GATE.x, GATE.bottom, GATE.w, gateOpen);
      const gateTop = GATE.bottom - GATE.w * (318 / 516);
      if (ctx.phase === 'play' && gateOpen < 0.5) {
        sign(g, GATE.x, gateTop - 36, 'CLOSING', { size: 28, fill: C.yellow, colour: C.red, rotate: ctx.reducedMotion ? -0.03 : Math.sin(t * 18) * 0.05 });
      }

      // drop zone hint while dragging
      if (held) {
        g.save();
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.strokeStyle = 'rgba(255,255,255,0.8)';
        g.setLineDash([14, 10]);
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(DROP_X + 20, 300, 1280 - DROP_X - 36, 352, 30);
        g.fill();
        g.stroke();
        g.restore();
      }

      // the crowned Tab with the ring
      const bs = bossScale.value;
      halo(g, BOSS.x + 40, GROUND - 130, 200, 170, 0.55);
      bossRig = drawTab(g, {
        x: BOSS.x, y: GROUND, size: BOSS.size * bs, colour: bossColour, expression: bossExpr.v, t, seed: 17, lift: -Math.min(0, bossLift.value),
        arms: { l: 0.4, r: 1.95 }, lookAt: snatch && !snatch.done ? { x: residents[snatch.victim].x, y: GROUND - 80 } : held ? { x: held.pos.x.value, y: held.pos.y.value } : { x: 900, y: 500 },
        accessory: sash > 0 ? 'sash' : undefined,
      });
      ring = { x: bossRig.handR.x + 14, y: bossRig.handR.y + 6 };
      if (sash > 0) sign(g, bossRig.top.x, bossRig.top.y - 96, 'IN CHARGE', { size: 30, fill: C.paper, colour: C.navy, rotate: -0.05, alpha: clamp(sash) });
      // crown
      if (!crownOff) {
        const sc = lose ? 1 + (bs - 1) * 1.5 : 1;
        if (!drawSprite(g, 'prop-crown', bossRig.top.x - BOSS.size * 0.1, bossRig.top.y + 6, { w: 70 * sc * bs, anchor: [0.5, 1], rotate: -0.12 })) crownCode(g, bossRig.top.x - 12, bossRig.top.y + 6, 60 * sc);
      } else if (!drawSprite(g, 'prop-crown', crownOff.x, crownOff.y, { w: 70, rotate: crownOff.rot, anchor: [0.5, 0.6] })) crownCode(g, crownOff.x, crownOff.y, 60);

      // the ring
      if (!drawSprite(g, 'prop-key-ring', ring.x, ring.y, { w: 100, rotate: ringSwing.value * 0.04 })) {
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
        g.globalAlpha = 0.55 + 0.45 * pulseOf(ctx, t, 5, 1);
        g.lineWidth = 6;
        g.setLineDash([14, 10]);
        g.lineDashOffset = ctx.reducedMotion ? 0 : t * 60;
        g.beginPath();
        g.moveTo(ring.x, ring.y);
        g.quadraticCurveTo((ring.x + r.anchor.x) / 2, Math.min(ring.y, r.anchor.y) - 160, r.anchor.x, r.anchor.y);
        g.stroke();
        g.restore();
        exclaim(g, bossRig.top.x + 30, bossRig.top.y - 50, '!', ease.backOut(clamp(p * 3)));
      }

      // residents, each with a lanyard once their key lands
      residents.forEach((r, i) => {
        const has = r.key >= 0;
        const lift = -Math.min(0, r.lift.value);
        const rig = drawTab(g, {
          x: r.x, y: GROUND, size: r.size, colour: r.colour, expression: r.expr, t, seed: r.seed, lift, squash: r.squash.value,
          arms: has ? (r.expr === 'cheer' ? 'up' : 'down') : r.expr === 'sad' ? 'down' : { l: 0.9, r: 1.25 },
          lookAt: held ? { x: held.pos.x.value, y: held.pos.y.value } : has ? { x: r.anchor.x, y: r.anchor.y + 40 } : { x: ring.x, y: ring.y },
        });
        r.anchor = anchorOf(r.x, lift);
        if (has) lanyard(g, r, lift);
        if (!has) keyThought(g, rig.top.x + 18, rig.top.y - 62, ctx.reducedMotion ? 0 : t + i * 0.4, { x: rig.top.x - 4, y: rig.top.y - 4 });
      });

      // keys (held key on top)
      const order = keys.slice().sort((a, b) => (a === held ? 1 : 0) - (b === held ? 1 : 0));
      for (const k of order) drawKey(g, k.sprite, k.fill, k.pos.x.value, k.pos.y.value, k.rot.value, k === held ? 1.25 : k.state === 'given' ? 0.82 : 1.05);

      if (lose && slam) sign(g, GATE.x + 10, gateTop - 34, 'GATE CLOSED', { size: 32, fill: C.paper, colour: C.red, rotate: -0.05 });
    },

    bot(outcome: Outcome): BotScript {
      return (function* () {
        yield* wait(0.25);
        if (outcome === 'win') {
          // drag keys one by one, dropping each on a keyless resident (dropped at the pointer);
          // after a snatch, tap the ring to send the returned key
          let i = 0;
          while (ctx.phase === 'play') {
            const k = ringKeys()[0];
            const free = keyless();
            if (!k || !free.length) {
              yield;
              continue;
            }
            const r = residents[free[0]];
            if (i++ % 2 === 0) yield* drag(() => ({ x: k.pos.x.value, y: k.pos.y.value }), () => ({ x: r.x, y: GROUND - 120 }), 0.2);
            else yield* tap(ring.x, ring.y);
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

/** A key on a lanyard: a cord looped round the resident's neck, the key hanging on its chest. */
function lanyard(g: G, r: Resident, lift: number) {
  const s = r.size;
  const top = GROUND - lift - s * 0.34 - s * 0.66;
  const a = r.anchor;
  g.save();
  g.lineCap = 'round';
  for (const [w, col] of [[8, C.navy], [5, r.lanyard]] as const) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(r.x - s * 0.5 + 6, top);
    g.quadraticCurveTo(r.x - s * 0.34, a.y - 20, a.x, a.y - 28);
    g.quadraticCurveTo(r.x + s * 0.34, a.y - 20, r.x + s * 0.5 - 6, top);
    g.stroke();
  }
  g.restore();
}

function drawKey(g: G, id: string, fill: string, x: number, y: number, rot: number, s: number) {
  // keys hang from their bow (top), so rotate about the top
  g.save();
  g.translate(x, y - 34 * s);
  g.rotate(rot);
  if (!drawSprite(g, id, 0, 0, { w: KEY_W * s, anchor: [0.5, 0.08] })) {
    g.fillStyle = fill;
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 14 * s, 14 * s, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    paperRect(g, -5 * s, 26 * s, 10 * s, 50 * s, { fill, lineWidth: 3, shadow: 0, lift: 0 });
  }
  g.restore();
}

/** A thought bubble with a key in it over a resident's head: "I need one of those". */
function keyThought(g: G, x: number, y: number, t: number, tail: { x: number; y: number }) {
  const yy = y + Math.sin(t * 3) * 3;
  bubble(g, x, yy, 92, 68, { thought: true, tail, seed: 12 });
  g.save();
  g.translate(x, yy);
  g.rotate(-0.5);
  g.strokeStyle = C.navy;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(-15, 0, 11, 0, Math.PI * 2);
  g.moveTo(-4, 0);
  g.lineTo(24, 0);
  g.moveTo(16, 0);
  g.lineTo(16, 9);
  g.moveTo(24, 0);
  g.lineTo(24, 10);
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

/**
 * The town gate; `open` 1 = wide open, 0 = shut. The posts are the gate art; the doors are
 * drawn as swinging panels in perspective (the free edge grows as it swings toward us), with
 * bars, rails and shading, instead of squashed slices of a sprite.
 */
function drawGate(g: G, x: number, bottom: number, w: number, open: number) {
  const h = w * (318 / 516);
  const left = x - w / 2;
  const hingeL = left + w * 0.19, hingeR = left + w * 0.81;
  const dw = (hingeR - hingeL) / 2;
  const th = clamp(open) * 1.3;
  const doorTop = bottom - h * 0.8, doorBot = bottom - h * 0.06;
  const door = (hinge: number, dir: 1 | -1) => {
    const fx = hinge + dir * dw * Math.cos(th);
    const grow = Math.sin(th) * 0.16;
    const ft = doorTop - (doorBot - doorTop) * grow * 0.4, fb = doorBot + (doorBot - doorTop) * grow * 0.6;
    const at = (k: number) => ({ x: lerp(hinge, fx, k), top: lerp(doorTop, ft, k), bot: lerp(doorBot, fb, k) });
    // panel
    g.save();
    g.beginPath();
    g.moveTo(hinge, doorTop);
    g.lineTo(fx, ft);
    g.lineTo(fx, fb);
    g.lineTo(hinge, doorBot);
    g.closePath();
    g.fillStyle = 'rgba(27,33,64,0.12)';
    g.fill();
    // bars
    g.strokeStyle = C.navy;
    g.lineCap = 'round';
    for (let i = 0; i <= 6; i++) {
      const p = at(i / 6);
      g.lineWidth = 9;
      g.strokeStyle = C.navy;
      g.beginPath();
      g.moveTo(p.x, p.top);
      g.lineTo(p.x, p.bot);
      g.stroke();
      g.lineWidth = 5;
      g.strokeStyle = mixShade(C.yellowDeep, th / 1.3);
      g.beginPath();
      g.moveTo(p.x, p.top + 2);
      g.lineTo(p.x, p.bot - 2);
      g.stroke();
    }
    // rails
    for (const k of [0.04, 0.5, 0.94]) {
      const a = { x: hinge, y: lerp(doorTop, doorBot, k) }, b = { x: fx, y: lerp(ft, fb, k) };
      g.lineWidth = 14;
      g.strokeStyle = C.navy;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      g.lineWidth = 8;
      g.strokeStyle = mixShade(C.yellow, th / 1.3);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    // the latch on the free edge
    if (open < 0.05) {
      g.fillStyle = C.cyan;
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(fx - dir * 14 - 6, (ft + fb) / 2 - 16, 12, 32, 6);
      g.fill();
      g.stroke();
    }
    g.restore();
  };
  // ground shadow under the gate
  g.save();
  g.fillStyle = 'rgba(27,33,64,0.18)';
  g.beginPath();
  g.ellipse(x, bottom - 2, w * 0.52, 14, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
  door(hingeL, 1);
  door(hingeR, -1);
  // posts: the gate art's pillars, or paper ones
  const clip = (x0: number, x1: number) => {
    g.save();
    g.beginPath();
    g.rect(x0, bottom - h - 10, x1 - x0, h + 20);
    g.clip();
    drawSprite(g, 'prop-gate-closed', x, bottom, { w, anchor: [0.5, 1] });
    g.restore();
  };
  if (hasSprite('prop-gate-closed')) {
    clip(left - 4, hingeL + 2);
    clip(hingeR - 2, left + w + 4);
  } else {
    paperRect(g, left, bottom - h, w * 0.19, h, { fill: C.mint, radius: 6, seed: 3 });
    paperRect(g, hingeR, bottom - h, w * 0.19, h, { fill: C.mint, radius: 6, seed: 4 });
  }
}

/** Darken a hex colour a little as a door turns side-on. */
function mixShade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = 1 - 0.28 * clamp(k);
  const r = Math.round(((n >> 16) & 255) * f), gg = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return `rgb(${r},${gg},${b})`;
}

export const keyring: MicrogameDef = {
  meta: {
    id: 'keyring',
    number: '3.4',
    title: 'One Key Ring',
    verb: 'SHARE THE KEYS!',
    act: 3,
    stamp: 'Who holds the keys?',
    lesson: 'Nothing went wrong with Otto. One person simply ended up with all the keys. AI that stays under control can still concentrate power.',
    // TODO(merge): add 'SIX-POWER' once src/content/sources.ts has the key
    sources: ['SEQ-BIGDEAL'],
    timeoutOutcome: 'lose',
    // one action per resident (plus the snatch at tier 3): a little longer than a reflex game,
    // never more than ×1.25
    durationScale: [1.1, 1.2, 1.25],
    gagSeconds: 1.9,
    input: ['drag', 'tap'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / 360, box.h / 300);
    const gy = box.y + box.h * 0.93;
    drawGate(g, box.x + box.w * 0.64, box.y + box.h * 0.72, 250 * s, 0);
    const rig = drawTab(g, { x: box.x + box.w * 0.24, y: gy, size: 110 * s, colour: 'coral', expression: 'smug', t, seed: 17, arms: { l: 0.4, r: 1.25 }, accessory: 'sash' });
    if (!drawSprite(g, 'prop-crown', rig.top.x - 12 * s, rig.top.y + 6 * s, { w: 80 * s, anchor: [0.5, 1], rotate: -0.12 })) crownCode(g, rig.top.x - 12 * s, rig.top.y, 60 * s);
    drawSprite(g, 'prop-key-ring', rig.handR.x + 12 * s, rig.handR.y + 6 * s, { w: 80 * s });
    for (let i = 0; i < 3; i++) drawKey(g, KEY_IDS[i], KEY_FILL[i], rig.handR.x + 12 * s + (i - 1) * 30 * s, rig.handR.y + 60 * s, (i - 1) * 0.3, s * 0.9);
    const ox = box.x + box.w * 0.9, oy = box.y + box.h * 0.3;
    drawOtto(g, { x: ox, y: oy, radius: 36 * s, eye: 'wide', t, ground: null, badge: { text: 'OK' }, armR: { to: { x: ox + 26 * s, y: oy - 44 * s }, hand: 'palm', size: 16 * s } });
  },
};
