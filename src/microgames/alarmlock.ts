/**
 * 2.2 Alarm Beats Lock — LOCK AND BELL!
 * Night in Tabletop. A masked burglar Tab tiptoes up to the door. Tap (or drag) locks and bells
 * from the tray onto the door's slots. Locks only slow the burglar down: each one gets picked.
 * A bell rings the moment someone fiddles with a lock, waking the town. So a door needs at least
 * one lock (something to fiddle with) and one bell (someone finds out). All locks and no bell:
 * a quiet, patient break-in.
 *
 * A "house rules" poster states the rule up front in pictures: lock + bell = tick, lock + lock +
 * lock = cross. Drops land where the pointer is; an item still in the hand when the fuse ends is
 * dropped before the doors are judged.
 *
 * Tier 1: one door, 3 slots. Tier 2: two doors (a second burglar abseils from the roof).
 * Tier 3: two doors, faster burglars, and a cardboard fake bell in the tray. On a short Overtime
 * fuse tiers 2–3 drop to one door (tier 3 keeps the fake bell).
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, Timeline, clamp, drawSprite, drawTab, ease, exclaim, lerp, paperPoly, paperRect,
  text, type G, type Pt, type TabExpression,
} from '../kit';
import { backing, crossBadge, tickBadge } from '../kit/act2';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const DOOR_W = 196;
const DOOR_H = DOOR_W * (388 / 275);
const ITEM = 84;
const SLOT_R = 44;
const START_X = -30;
const ROPE_Y0 = 175;

type Kind = 'lock' | 'bell' | 'fake';

interface Item {
  kind: Kind;
  home: Pt;
  pos: Spring2;
  lift: Spring;
  swing: Spring;
  state: 'tray' | 'held' | 'placed';
  door: number;
  slot: number;
  picked: boolean;
  seed: number;
}

interface Burglar {
  from: 'left' | 'rope';
  x: number;
  y: number; // feet
  standX: number;
  arriveAt: number;
  state: 'approach' | 'pick' | 'caught' | 'inside' | 'away';
  picking: Item | null;
  pickT: number;
  bellT: number;
  expr: TabExpression;
  squash: Spring;
  lift: Spring;
  walk: number;
  sack: number;
  alpha: number;
  armsUp: boolean;
}

interface Door {
  x: number;
  slots: (Item | null)[];
  burglar: Burglar;
  caught: boolean;
  breached: boolean;
  open: number; // 0 closed → 1 open
  shake: Spring;
  ringing: number; // time since ring, -1 none
}

interface Tuning { doors: number[]; slots: number; arrive: number[]; pick: number; locks: number; bells: number; fakes: number }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const k = clamp(ctx.duration / 6, 0.6, 1);
  // Overtime at high tempo: cut content (one door) rather than stretch the fuse
  const short = ctx.duration < 3.3;
  const T = tierValue<Tuning>(tier, [
    { doors: [430], slots: 3, arrive: [2.4], pick: 1.1, locks: 3, bells: 1, fakes: 0 },
    short
      ? { doors: [430], slots: 3, arrive: [2.6], pick: 1.0, locks: 2, bells: 1, fakes: 0 }
      : { doors: [300, 640], slots: 2, arrive: [2.5, 3.1], pick: 1.0, locks: 3, bells: 2, fakes: 0 },
    short
      ? { doors: [430], slots: 3, arrive: [2.6], pick: 0.95, locks: 2, bells: 1, fakes: 1 }
      : { doors: [300, 640], slots: 2, arrive: [2.5, 3.0], pick: 0.9, locks: 3, bells: 2, fakes: 1 },
  ]);
  const pickDur = T.pick * k;
  const houseL = T.doors[0] - (T.doors.length === 1 ? 250 : 180);
  const houseR = T.doors[T.doors.length - 1] + (T.doors.length === 1 ? 250 : 180);

  // ---- tray: up to 3 per row, two shelves on the right
  const kinds: Kind[] = rng.shuffle([
    ...Array<Kind>(T.locks).fill('lock'), ...Array<Kind>(T.bells).fill('bell'), ...Array<Kind>(T.fakes).fill('fake'),
  ]);
  const TRAY_X = T.doors.length === 1 ? 960 : 1060;
  const rows = kinds.length > 3 ? [kinds.slice(0, Math.ceil(kinds.length / 2)), kinds.slice(Math.ceil(kinds.length / 2))] : [kinds];
  const rowY = rows.length === 2 ? [452, 594] : [594];
  const items: Item[] = [];
  rows.forEach((row, ri) => {
    row.forEach((kind, i) => {
      const x = TRAY_X + (i - (row.length - 1) / 2) * 112;
      const home = { x, y: rowY[ri] };
      const it: Item = {
        kind, home, pos: new Spring2(x, home.y, 190, 15), lift: new Spring(0, 300, 16), swing: new Spring(0, 90, 3),
        state: 'tray', door: -1, slot: -1, picked: false, seed: items.length * 13 + 5,
      };
      it.lift.velocity = 8 + items.length * 2; // a little hop as play starts
      items.push(it);
    });
  });

  const doors: Door[] = T.doors.map((x, i) => {
    const rope = i === 1;
    const standX = rope ? x + 150 : x - 150;
    const b: Burglar = {
      from: rope ? 'rope' : 'left', x: rope ? standX : START_X, y: rope ? ROPE_Y0 : GROUND, standX,
      arriveAt: Math.max(1.3, T.arrive[i] * k), state: 'approach', picking: null, pickT: 0, bellT: 0,
      expr: 'determined', squash: new Spring(1, 380, 12), lift: new Spring(0, 260, 12), walk: 0, sack: 0, alpha: 1, armsUp: false,
    };
    return { x, slots: Array(T.slots).fill(null), burglar: b, caught: false, breached: false, open: 0, shake: new Spring(0, 400, 8), ringing: -1 };
  });

  const slotPos = (d: number, s: number): Pt => {
    const n = T.slots;
    const top = GROUND - DOOR_H + 70, bot = GROUND - 62;
    const y = n === 1 ? (top + bot) / 2 : lerp(top, bot, s / (n - 1));
    return { x: doors[d].x - 6, y };
  };

  let held: Item | null = null;
  let grab = { x: 0, y: 0 };
  let downAt = { x: 0, y: 0, t: 0 };
  let selected = -1;
  let lightsOn = 0;
  let gag: Timeline | null = null;
  const windowTabs = T.doors.length === 1
    ? [{ x: houseL + 95, colour: 'yellow' as const }, { x: houseR - 95, colour: 'mint' as const }]
    : [{ x: (T.doors[0] + T.doors[1]) / 2, colour: 'yellow' as const }, { x: houseL + 60, colour: 'coral' as const }];
  const winExpr: TabExpression[] = windowTabs.map(() => 'sleepy');
  const winLift = windowTabs.map(() => new Spring(0, 300, 12));

  const hasBell = (d: Door) => d.slots.some((s) => s && s.kind === 'bell');
  const unpicked = (d: Door) => d.slots.filter((s): s is Item => !!s && s.kind === 'lock' && !s.picked);
  const full = (d: Door) => d.slots.every((s) => s);
  const safe = (d: Door) => d.caught || (hasBell(d) && unpicked(d).length > 0);
  const doomed = (d: Door) => d.breached || (!safe(d) && full(d));

  let judging = false; // set while onTimeout settles an item still in the player's hand
  const checkResolve = () => {
    if (ctx.phase !== 'play' || judging) return;
    if (doors.some(doomed)) ctx.lose();
    else if (doors.every(safe)) ctx.win();
  };

  const place = (it: Item, d: number, s: number) => {
    const door = doors[d];
    it.state = 'placed';
    it.door = d;
    it.slot = s;
    door.slots[s] = it;
    const p = slotPos(d, s);
    it.pos.setTarget(p.x, p.y);
    it.lift.target = 0;
    door.shake.kick(it.kind === 'lock' ? 3 : 1.5);
    if (it.kind === 'lock') ctx.sfx('snap');
    else if (it.kind === 'bell') { ctx.sfx('snap'); ctx.sfx('ding', { pitch: 1.7, volume: 0.35 }); it.swing.kick(5); }
    else { ctx.sfx('snap', { pitch: 0.8 }); ctx.sfx('thud', { pitch: 1.4, volume: 0.4 }); }
    ctx.fx.puff(p.x, p.y + 20, { count: 5, size: 14 });
    checkResolve();
  };

  /**
   * Tap / keyboard: the item goes to the door that is missing that kind of thing (left first),
   * otherwise to the first free slot. Within a door, the top free slot.
   */
  const autoPlace = (it: Item) => {
    const isBell = it.kind !== 'lock';
    const lacks = (d: Door) => d.slots.every((x) => !x || (isBell ? x.kind === 'lock' : x.kind !== 'lock'));
    const open = doors.map((d, i) => ({ d, i })).filter(({ d }) => !d.breached && d.slots.some((x) => !x));
    const pick = open.find(({ d }) => lacks(d)) ?? open[0];
    if (!pick) return false;
    place(it, pick.i, pick.d.slots.findIndex((x) => !x));
    return true;
  };

  const dropAt = (it: Item, x: number, y: number) => {
    let best: { d: number; s: number; dist: number } | null = null;
    doors.forEach((door, d) => {
      if (Math.abs(x - door.x) > DOOR_W * 0.95 || y < GROUND - DOOR_H - 90 || y > GROUND + 40) return;
      door.slots.forEach((sl, s) => {
        if (sl) return;
        const p = slotPos(d, s);
        const dist = Math.abs(p.y - y);
        if (!best || dist < best.dist) best = { d, s, dist };
      });
    });
    if (best) place(it, (best as { d: number }).d, (best as { s: number }).s);
    else {
      it.state = 'tray';
      it.pos.setTarget(it.home.x, it.home.y);
      it.lift.target = 0;
      ctx.sfx('swish', { pitch: 0.9 });
    }
  };

  const hitItem = (x: number, y: number): Item | null => {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (it.state !== 'tray') continue;
      if (Math.abs(x - it.pos.x.value) < 56 && Math.abs(y - it.pos.y.value) < 58) return it;
    }
    return null;
  };

  // ---------------------------------------------------------------- burglar logic
  const ring = (door: Door) => {
    door.caught = true;
    door.ringing = 0;
    const b = door.burglar;
    b.state = 'caught';
    b.expr = 'surprised';
    b.armsUp = true;
    b.lift.kick(-300);
    b.squash.kick(5);
    door.slots.forEach((s) => s && s.kind === 'bell' && s.swing.kick(30));
    ctx.sfx('bell');
    ctx.sfx('alarm', { volume: 0.7 });
    ctx.shake(0.25);
    const bell = door.slots.find((s) => s && s.kind === 'bell');
    if (bell) ctx.fx.stars(bell.pos.x.value, bell.pos.y.value, { count: 7, power: 320 });
  };

  const breach = (door: Door) => {
    door.breached = true;
    door.burglar.state = 'inside';
    ctx.sfx('squeak', { pitch: 0.7 });
  };

  const stepBurglar = (door: Door, dt: number, speed = 1, pickScale = 1) => {
    const b = door.burglar;
    if (b.state === 'approach') {
      const t = ctx.phase === 'play' ? ctx.time : b.arriveAt; // in the gag they hurry over (handled by caller)
      if (b.from === 'left') {
        const p = clamp(t / b.arriveAt);
        b.x = lerp(START_X, b.standX, ease.sineInOut(p));
        b.walk += dt * 9 * speed;
      } else {
        const p = clamp((t - b.arriveAt * 0.35) / (b.arriveAt * 0.65));
        b.y = lerp(ROPE_Y0, GROUND, ease.quadIn(p));
      }
      if (t >= b.arriveAt) {
        b.x = b.standX;
        b.y = GROUND;
        b.squash.kick(-3);
        b.state = 'pick';
        b.expr = 'smug';
        if (b.from === 'rope') ctx.sfx('thud', { volume: 0.5 });
      }
    }
    if (b.state === 'pick') {
      if (!b.picking) {
        const next = unpicked(door)[0];
        if (!next) {
          breach(door);
          return;
        }
        b.picking = next;
        b.pickT = 0;
      }
      b.pickT += dt * pickScale;
      if (Math.floor((b.pickT - dt * pickScale) / 0.13) !== Math.floor(b.pickT / 0.13)) ctx.sfx('tick', { pitch: 1.4, volume: 0.4 });
      const bells = door.slots.filter((s): s is Item => !!s && (s.kind === 'bell' || s.kind === 'fake'));
      if (bells.length) {
        const before = b.bellT;
        b.bellT += dt;
        if (hasBell(door) && b.bellT >= 0.2) {
          ring(door);
          return;
        }
        if (before < 0.2 && b.bellT >= 0.2) {
          // only the cardboard fake: a sad little clunk
          bells.forEach((f) => f.swing.kick(6));
          ctx.sfx('thud', { pitch: 1.6, volume: 0.5 });
        }
      }
      if (b.pickT >= pickDur) {
        const lk = b.picking;
        lk.picked = true;
        lk.swing.kick(8);
        ctx.sfx('click');
        ctx.sfx('clink', { pitch: 0.9, volume: 0.6 });
        ctx.fx.sparks(lk.pos.x.value, lk.pos.y.value - 20, { count: 6, colours: [C.yellow, C.white], power: 260 });
        door.shake.kick(3);
        b.picking = null;
        b.squash.kick(2);
      }
    }
  };

  const startGag = (outcome: Outcome) => {
    held = null;
    const tl = new Timeline();
    if (outcome === 'win') {
      // anyone not yet at their door hurries over and touches a lock: RING
      doors.forEach((door, i) => {
        if (door.caught) return;
        const b = door.burglar;
        const sx = b.x, sy = b.y;
        const at = 0.05 + i * 0.15;
        tl.span(at, at + 0.3, (p) => {
          b.x = lerp(sx, b.standX, ease.quadOut(p));
          b.y = lerp(sy, GROUND, ease.quadIn(p));
          b.walk += 0.4;
        }).at(at + 0.32, () => { b.state = 'pick'; b.expr = 'smug'; b.picking = unpicked(door)[0] ?? null; })
          .at(at + 0.45, () => ring(door));
      });
      tl.span(0.55, 0.95, (p) => (lightsOn = ease.quadOut(p)))
        .at(0.6, () => { windowTabs.forEach((_, i) => { winExpr[i] = 'surprised'; winLift[i].kick(-260); }); ctx.sfx('gasp'); })
        .at(1.0, () => { windowTabs.forEach((_, i) => { winExpr[i] = 'cheer'; winLift[i].kick(-200); }); ctx.sfx('cheer'); ctx.fx.confetti(640, 300, { count: 26 }); })
        .at(1.15, () => doors.forEach((d) => { d.burglar.expr = 'sad'; d.burglar.armsUp = false; d.burglar.state = 'away'; }));
    } else {
      // the quiet way in: pick whatever is left, ease the door open, tiptoe in, tiptoe out with the loot
      const door = doors.find(doomed) ?? doors.find((d) => !safe(d)) ?? doors[0];
      const b = door.burglar;
      const sx = b.x, sy = b.y;
      const locks = unpicked(door);
      let at = 0.05;
      if (b.state === 'approach') {
        tl.span(at, at + 0.25, (p) => { b.x = lerp(sx, b.standX, ease.quadOut(p)); b.y = lerp(sy, GROUND, ease.quadIn(p)); b.walk += 0.4; })
          .at(at + 0.25, () => { b.state = 'pick'; b.expr = 'smug'; });
        at += 0.27;
      }
      locks.forEach((lk) => {
        tl.at(at, () => { b.picking = lk; b.squash.kick(2); ctx.sfx('tick', { pitch: 1.5 }); })
          .at(at + 0.12, () => { lk.picked = true; lk.swing.kick(8); ctx.sfx('click'); ctx.fx.sparks(lk.pos.x.value, lk.pos.y.value - 20, { count: 5, power: 240 }); });
        at += 0.15;
      });
      tl.at(at, () => {
        b.picking = null;
        b.state = 'inside';
        door.breached = true;
        ctx.sfx('squeak', { pitch: 0.6 });
        // the picked locks clatter down onto the step: each one only had to fail once
        door.slots.forEach((it, i) => {
          if (!it || it.kind !== 'lock') return;
          it.pos.setTarget(door.x - 60 + i * 52 + (door.burglar.from === 'left' ? 0 : 20), GROUND - 18);
          it.swing.kick(10);
        });
      })
        .at(at + 0.22, () => { ctx.sfx('clink', { pitch: 0.8 }); ctx.sfx('clink', { pitch: 1.1, volume: 0.6 }); })
        .span(at, at + 0.2, (p) => (door.open = ease.quadOut(p)))
        .span(at + 0.12, at + 0.38, (p) => { b.x = lerp(b.standX, door.x, p); b.alpha = 1 - p; b.walk += 0.3; })
        .at(at + 0.42, () => { b.sack = 1; ctx.sfx('paper', { pitch: 0.7 }); })
        .span(at + 0.5, at + 0.68, (p) => { b.alpha = p; b.x = lerp(door.x, b.standX, p); b.expr = 'smug'; b.walk += 0.3; })
        .span(at + 0.72, at + 1.15, (p) => { b.x = lerp(b.standX, b.standX + (door.burglar.from === 'left' ? -420 : 420), ease.quadIn(p)); b.walk += 0.35; })
        .at(at + 0.75, () => ctx.sfx('swish', { pitch: 0.7, volume: 0.5 }));
    }
    gag = tl;
  };

  return {
    update(dt) {
      for (const it of items) {
        if (it === held) it.pos.setTarget(ctx.pointer.x - grab.x, ctx.pointer.y - grab.y);
        it.pos.update(dt);
        it.lift.update(dt);
        it.swing.update(dt);
      }
      for (const d of doors) {
        if (d.open > 0) {
          // anything still hanging on the door swings round with it
          const hinge = d.x - DOOR_W / 2;
          d.slots.forEach((it, si) => {
            if (!it || it.kind === 'lock') return;
            const p = slotPos(doors.indexOf(d), si);
            it.pos.snap(hinge + (p.x - hinge) * (1 - d.open * 0.78), p.y);
          });
        }
        d.shake.update(dt);
        d.burglar.squash.update(dt);
        d.burglar.lift.update(dt);
        if (d.ringing >= 0) d.ringing += dt;
      }
      winLift.forEach((s) => s.update(dt));
      gag?.update(dt);
      if (ctx.phase === 'play') {
        for (const d of doors) {
          if (d.caught || d.breached) continue;
          stepBurglar(d, dt);
        }
        checkResolve();
      } else {
        for (const d of doors) {
          const b = d.burglar;
          if (b.state === 'away') {
            b.x += (b.from === 'left' ? -1 : 1) * dt * 260;
            b.walk += dt * 6;
          }
        }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        const it = hitItem(e.x, e.y);
        if (!it) return;
        held = it;
        it.state = 'held';
        grab = { x: e.x - it.pos.x.value, y: e.y - it.pos.y.value };
        downAt = { x: e.x, y: e.y, t: ctx.time };
        it.lift.target = 1;
        it.lift.kick(6);
        items.splice(items.indexOf(it), 1);
        items.push(it);
        ctx.sfx('grab');
      } else if ((e.type === 'up' || e.type === 'cancel') && held) {
        const it = held;
        held = null;
        const moved = Math.hypot(e.x - downAt.x, e.y - downAt.y);
        if (moved < 24 && ctx.time - downAt.t < 0.4) {
          if (!autoPlace(it)) dropAt(it, -999, -999);
        } else dropAt(it, e.x, e.y);
      }
    },

    onKey(key: KeyName) {
      const live = items.filter((i) => i.state === 'tray');
      if (!live.length) return true;
      if (key === 'left' || key === 'right' || key === 'up' || key === 'down' || key === 'next' || key === 'prev') {
        const cur = selected >= 0 ? live.indexOf(items[selected]) : -1;
        const dir = key === 'left' || key === 'up' || key === 'prev' ? -1 : 1;
        selected = items.indexOf(live[(cur + dir + live.length) % live.length]);
        ctx.sfx('tick');
        return true;
      }
      if (key === 'primary') {
        const it = selected >= 0 ? items[selected] : null;
        if (!it || it.state !== 'tray') {
          selected = items.indexOf(live[0]);
          ctx.sfx('tick');
          return true;
        }
        it.lift.kick(6);
        autoPlace(it);
        const rest = items.filter((i) => i.state === 'tray');
        selected = rest.length ? items.indexOf(rest[0]) : -1;
        return true;
      }
      return key === 'primaryUp';
    },

    primaryTarget: () => null,

    onTimeout: () => {
      // an item still in the hand lands where the pointer is before the door is judged
      if (held) {
        const it = held;
        held = null;
        judging = true;
        dropAt(it, ctx.pointer.x, ctx.pointer.y);
        judging = false;
      }
      return doors.every(safe) ? 'win' : 'lose';
    },

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      // ---- night wash over the backdrop; lights come on when the town wakes
      g.save();
      g.fillStyle = `rgba(27,33,64,${0.42 * (1 - lightsOn)})`;
      g.fillRect(0, 0, 1280, 720);
      g.restore();
      drawMoon(g, T.doors.length === 1 ? 740 : 800, 150, 1 - lightsOn);
      // the house rules, in pictures: a lock and a bell = safe; only locks = not safe
      drawRules(g, TRAY_X, 222, T.doors.length === 1 ? 1 : 0);

      // ---- house front
      drawHouse(g, houseL, houseR, lightsOn);
      windowTabs.forEach((w, i) => drawWindow(g, w.x, 400, w.colour, winExpr[i], -winLift[i].value, t, lightsOn, i));

      // ---- burglars behind the doors' items but in front of the wall
      for (const d of doors) {
        drawDoor(g, d, t);
      }
      for (const d of doors) {
        if (d.burglar.from === 'rope' && d.burglar.state === 'approach' && d.burglar.y < GROUND) drawRope(g, d.burglar.x, d.burglar.y);
      }
      for (const d of doors) drawBurglar(g, d, t);

      // ---- slots
      if (ctx.phase === 'play') {
        doors.forEach((d, di) => d.slots.forEach((s, si) => {
          if (s) return;
          const p = slotPos(di, si);
          g.save();
          g.setLineDash([9, 8]);
          g.lineDashOffset = -t * 24;
          g.strokeStyle = 'rgba(255,255,255,0.9)';
          g.lineWidth = 4;
          g.beginPath();
          g.arc(p.x, p.y, SLOT_R, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }));
      }

      // ---- tray shelves, on a paper-white backing so the items pop off the night wash
      backing(g, TRAY_X - 190, rowY[0] - 76, 380, rowY[rowY.length - 1] - rowY[0] + 150, { alpha: 0.7, radius: 30, feather: 18 });
      drawTrays(g, TRAY_X, rowY, rows.map((r) => r.length));

      // ---- items
      items.forEach((it) => {
        if (it.state === 'placed') return;
        drawItem(g, it, t, items.indexOf(it) === selected && ctx.phase === 'play');
      });
      items.forEach((it) => {
        if (it.state !== 'placed') return;
        drawItem(g, it, t, false);
      });

      // ---- pick progress ring around the lock being picked
      for (const d of doors) {
        const b = d.burglar;
        if (ctx.phase === 'play' && b.state === 'pick' && b.picking) {
          const p = clamp(b.pickT / pickDur);
          const lp = { x: b.picking.pos.x.value, y: b.picking.pos.y.value };
          g.save();
          g.strokeStyle = C.red;
          g.lineWidth = 7;
          g.lineCap = 'round';
          g.beginPath();
          g.arc(lp.x, lp.y, SLOT_R + 4, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
          g.stroke();
          g.restore();
        }
        if (d.ringing >= 0) drawRingWaves(g, d, d.ringing);
      }
      // "z" from the sleeping town
      if (lightsOn < 0.2) {
        windowTabs.forEach((w, i) => {
          const p = (t * 0.6 + i * 0.5) % 1;
          text(g, 'z', w.x + 40 + p * 30, 340 - p * 60, { size: 30 + p * 10, alpha: Math.sin(p * Math.PI), colour: C.white, outline: C.navy, outlineWidth: 6 });
        });
      }
    },

    bot(outcome): BotScript {
      const next = (kind: Kind) => () => items.find((i) => i.state === 'tray' && i.kind === kind) ?? null;
      return (function* () {
        yield* wait(0.3);
        if (outcome === 'win') {
          for (let d = 0; d < doors.length; d++) {
            for (const kind of ['lock', 'bell'] as Kind[]) {
              const it = next(kind)();
              if (!it) break;
              yield* tap(it.pos.x.value, it.pos.y.value);
              yield* wait(0.08);
            }
          }
        } else {
          // the "more locks = more safe" player
          for (let i = 0; i < 3 && ctx.phase === 'play'; i++) {
            const it = next('lock')();
            if (!it) break;
            yield* tap(it.pos.x.value, it.pos.y.value);
            yield* wait(0.12);
          }
          yield* waitUntil(() => ctx.phase !== 'play');
        }
        yield* idle();
      })();
    },
  };

  // ---------------------------------------------------------------- drawing (closures over state)
  function drawDoor(g: G, d: Door, t: number) {
    const sh = Math.sin(t * 50) * d.shake.value * 0.6;
    const x = d.x + sh, y = GROUND;
    // dark doorway behind
    paperRect(g, x - DOOR_W / 2 + 8, y - DOOR_H + 8, DOOR_W - 16, DOOR_H - 8, { fill: '#141830', radius: 4, lineWidth: 0, outline: null, shadow: 0, grain: false, sheen: false });
    const open = d.open;
    g.save();
    // hinge on the left: squash toward it as it opens
    g.translate(x - DOOR_W / 2, y);
    g.scale(1 - open * 0.78, 1);
    g.translate(-(x - DOOR_W / 2), -y);
    if (!drawSprite(g, 'prop-front-door', x, y, { w: DOOR_W, anchor: [0.5, 1] })) {
      paperRect(g, x - DOOR_W / 2, y - DOOR_H, DOOR_W, DOOR_H, { fill: C.coral, radius: 6, lineWidth: 6, seed: 3 });
      g.fillStyle = C.coralDeep;
      g.beginPath();
      g.arc(x + DOOR_W * 0.25, y - DOOR_H * 0.45, 12, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    // step
    paperRect(g, x - DOOR_W / 2 - 18, y - 6, DOOR_W + 36, 16, { fill: C.greyLight, radius: 4, lineWidth: 3.5, lift: 3, seed: 9 });
  }

  function drawBurglar(g: G, d: Door, t: number) {
    const b = d.burglar;
    if (b.alpha <= 0.02 || b.x < -150 || b.x > 1450) return;
    const picking = b.state === 'pick' && b.picking;
    const lockP = picking ? { x: b.picking!.pos.x.value, y: b.picking!.pos.y.value } : null;
    const facing = d.x > b.x ? 1 : -1;
    const moving = b.state === 'approach' && b.from === 'left' && ctx.phase === 'play' ? true : b.state === 'away' || b.state === 'inside';
    const roping = b.from === 'rope' && b.y < GROUND - 1;
    const arms = b.armsUp || roping ? 'up' as const : picking ? (facing > 0 ? { l: 0.3, r: 1.7 + Math.sin(t * 30) * 0.12 } : { l: 1.7 + Math.sin(t * 30) * 0.12, r: 0.3 }) : 'down' as const;
    // a sack over the shoulder once there's loot
    g.save();
    g.globalAlpha *= b.alpha;
    if (b.sack > 0) drawSack(g, b.x - facing * 52, b.y - 120 - Math.max(0, -b.lift.value));
    const rig = drawTab(g, {
      x: b.x, y: b.y, size: 116, colour: 'navy', expression: b.expr, t, seed: 40 + d.x,
      accessory: 'mask', arms, lift: Math.max(0, -b.lift.value), squash: b.squash.value,
      walk: moving ? b.walk : undefined, lookAt: lockP ?? (b.state === 'caught' ? { x: b.x, y: 200 } : { x: d.x, y: GROUND - 200 }),
      tilt: b.state === 'approach' && b.from === 'left' ? 0.06 * Math.sin(b.walk) : 0,
    });
    // lockpick wiggling in the lock
    if (picking && lockP) {
      const hand = facing > 0 ? rig.handR : rig.handL;
      g.strokeStyle = C.grey;
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(hand.x, hand.y);
      g.lineTo(lockP.x + Math.sin(t * 40) * 3, lockP.y + 10);
      g.stroke();
    }
    g.restore();
    if (b.state === 'caught') exclaim(g, rig.top.x + 30, rig.top.y - 30, '!', ease.backOut(clamp(d.ringing / 0.2)));
  }

  function drawRope(g: G, x: number, y: number) {
    g.save();
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, y - 118);
    g.strokeStyle = C.navy;
    g.lineWidth = 11;
    g.stroke();
    g.strokeStyle = C.cardboard;
    g.lineWidth = 6;
    g.stroke();
    g.restore();
  }

  function drawItem(g: G, it: Item, t: number, focused: boolean) {
    const x = it.pos.x.value, y = it.pos.y.value - it.lift.value * 10;
    const s = 1 + it.lift.value * 0.12;
    if (focused) {
      g.save();
      g.strokeStyle = C.cyan;
      g.lineWidth = 6;
      g.beginPath();
      g.arc(x, y, 56, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    if (it.kind === 'lock') drawLock(g, it, t);
    else if (it.kind === 'bell') drawBell(g, it, t);
    else drawFakeBell(g, it, t);
    g.restore();
  }

  function drawLock(g: G, it: Item, t: number) {
    const sw = Math.sin(t * 18) * it.swing.value * 0.03;
    g.rotate(sw + (it.picked ? 0.35 : 0));
    if (it.picked) {
      // body only (clip off the sprite's closed shackle), then a sprung-open shackle
      g.save();
      g.beginPath();
      g.rect(-60, -8, 120, 80);
      g.clip();
      if (!drawSprite(g, 'prop-padlock', 0, 8, { w: ITEM * 0.78 })) lockInCode(g, false);
      g.restore();
      g.strokeStyle = C.grey;
      g.lineWidth = 9;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(-6, -24, 20, Math.PI * 0.95, Math.PI * 2.05);
      g.stroke();
      g.strokeStyle = C.navy;
      g.lineWidth = 3;
      g.stroke();
    } else if (!drawSprite(g, 'prop-padlock', 0, 0, { w: ITEM * 0.78 })) lockInCode(g, true);
  }

  function drawBell(g: G, it: Item, t: number) {
    const ring = Math.sin(t * 38) * it.swing.value * 0.03;
    g.translate(0, -ITEM * 0.42);
    g.rotate(ring);
    if (!drawSprite(g, 'prop-bell', 0, 0, { w: ITEM * 0.9, anchor: [0.5, 0] })) bellInCode(g, C.yellow, true);
  }

  function drawFakeBell(g: G, it: Item, t: number) {
    // a cardboard cut-out of a bell: flat, tan, taped on, and no clapper
    const wob = Math.sin(t * 20) * it.swing.value * 0.02;
    g.translate(0, -ITEM * 0.42);
    g.rotate(wob);
    bellInCode(g, C.cardboard, false);
    g.save();
    g.rotate(-0.3);
    g.fillStyle = 'rgba(243,233,184,0.85)';
    g.fillRect(-26, 14, 52, 14);
    g.restore();
    g.strokeStyle = 'rgba(27,33,64,0.35)';
    g.lineWidth = 2.5;
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(-16, 46);
    g.lineTo(16, 46);
    g.stroke();
    g.setLineDash([]);
  }
}

// ---------------------------------------------------------------- static drawing helpers

function lockInCode(g: G, closed: boolean) {
  if (closed) {
    g.strokeStyle = C.navy;
    g.lineWidth = 9;
    g.beginPath();
    g.arc(0, -10, 18, Math.PI, Math.PI * 2);
    g.stroke();
  }
  paperRect(g, -30, -12, 60, 48, { fill: C.yellow, radius: 8, lineWidth: 4, lift: 3, seed: 2 });
  g.fillStyle = C.navy;
  g.beginPath();
  g.arc(0, 8, 6, 0, Math.PI * 2);
  g.fill();
}

function bellInCode(g: G, fill: string, clapper: boolean) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 12; i++) {
    const a = i / 12;
    const y = 6 + a * 50;
    const w = 10 + Math.pow(a, 1.6) * 24;
    pts.push({ x: -w, y });
  }
  const right = pts.map((p) => ({ x: -p.x, y: p.y })).reverse();
  paperPoly(g, [{ x: 0, y: 0 }, ...pts, { x: -38, y: 60 }, { x: 38, y: 60 }, ...right], { fill, lineWidth: 4, lift: 3, seed: 6 });
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, -2, 6, 0, Math.PI * 2);
  g.stroke();
  if (clapper) {
    g.fillStyle = C.yellowDeep;
    g.beginPath();
    g.arc(0, 66, 8, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
}

function drawSack(g: G, x0: number, y0: number, sc = 1) {
  g.save();
  g.translate(x0, y0);
  g.scale(sc, sc);
  const x = 0, y = 0;
  paperPoly(g, [
    { x: x - 40, y: y + 10 }, { x: x - 30, y: y - 34 }, { x: x - 8, y: y - 44 }, { x: x + 12, y: y - 44 },
    { x: x + 34, y: y - 30 }, { x: x + 42, y: y + 12 }, { x: x + 22, y: y + 40 }, { x: x - 22, y: y + 40 },
  ], { fill: C.cardboard, lineWidth: 4, lift: 5, seed: 12 });
  // a gold star sticker: the town's prize
  g.save();
  g.fillStyle = C.yellow;
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 7 : 16;
    const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
    g.lineTo(x + 2 + Math.cos(a) * r, y + 4 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  g.restore();
}

function drawHouse(g: G, l: number, r: number, lights: number) {
  const top = 300;
  const fill = mixHex('#E9CFA8', '#FBE3BF', lights);
  // roof
  paperPoly(g, [{ x: l - 30, y: top + 4 }, { x: (l + r) / 2, y: top - 120 }, { x: r + 30, y: top + 4 }], { fill: C.coralDeep, lineWidth: 5, lift: 6, seed: 21 });
  paperRect(g, l, top, r - l, GROUND - top, { fill, radius: 6, lineWidth: 5, lift: 8, seed: 22 });
}

function drawWindow(g: G, x: number, y: number, colour: 'yellow' | 'mint' | 'coral', expr: TabExpression, lift: number, t: number, lights: number, seed: number) {
  const w = 120, h = 104;
  paperRect(g, x - w / 2, y - h / 2, w, h, { fill: mixHex('#2A3058', '#FFE7A3', lights), radius: 8, lineWidth: 5, lift: 2, seed: 30 + seed });
  g.save();
  g.beginPath();
  g.rect(x - w / 2 + 5, y - h / 2 + 5, w - 10, h - 10);
  g.clip();
  drawTab(g, { x, y: y + h / 2 + 34 - Math.max(0, lift) * 0.25, size: 68, colour, expression: expr, t, seed: 60 + seed, shadow: false, arms: expr === 'cheer' ? 'up' : 'none' });
  g.restore();
  // window cross
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x, y - h / 2);
  g.lineTo(x, y - h / 2 + 18);
  g.stroke();
}

function drawMoon(g: G, x: number, y: number, a: number) {
  if (a <= 0.02) return;
  g.save();
  g.globalAlpha *= a;
  g.fillStyle = '#FFF3C4';
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, 44, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(27,33,64,0.12)';
  g.beginPath();
  g.arc(x - 12, y - 8, 9, 0, Math.PI * 2);
  g.arc(x + 14, y + 12, 6, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawRules(g: G, cx: number, cy: number, seed: number) {
  const w = 330, h = 160;
  g.save();
  g.translate(cx, cy);
  g.rotate(seed ? -0.02 : 0.02);
  paperRect(g, -w / 2, -h / 2, w, h, { fill: C.paper, radius: 14, lineWidth: 4, lift: 6, seed: 77 + seed });
  // pins
  for (const px of [-w / 2 + 18, w / 2 - 18]) {
    g.fillStyle = C.red;
    g.beginPath();
    g.arc(px, -h / 2 + 16, 6, 0, Math.PI * 2);
    g.fill();
  }
  const icon = (kind: 'lock' | 'bell', x: number, y: number) => {
    if (kind === 'lock') {
      if (!drawSprite(g, 'prop-padlock', x, y, { w: 46 })) { g.save(); g.translate(x, y); g.scale(0.7, 0.7); lockInCode(g, true); g.restore(); }
    } else if (!drawSprite(g, 'prop-bell', x, y - 26, { w: 50, anchor: [0.5, 0] })) { g.save(); g.translate(x, y - 26); g.scale(0.7, 0.7); bellInCode(g, C.yellow, true); g.restore(); }
  };
  // row 1: lock + bell = tick
  icon('lock', -110, -36);
  text(g, '+', -62, -34, { size: 34, colour: C.navy });
  icon('bell', -14, -36);
  text(g, '=', 50, -34, { size: 34, colour: C.navy });
  tickBadge(g, 110, -36, 24);
  // row 2: lock lock lock = cross
  icon('lock', -122, 38);
  icon('lock', -70, 38);
  icon('lock', -18, 38);
  text(g, '=', 50, 40, { size: 34, colour: C.navy });
  crossBadge(g, 110, 38, 24);
  g.restore();
}

function drawTrays(g: G, cx: number, rowY: number[], counts: number[]) {
  rowY.forEach((y, i) => {
    const w = Math.max(250, counts[i] * 112 + 40);
    if (!drawSprite(g, 'prop-tray', cx, y + 50, { w, anchor: [0.5, 1] })) {
      paperRect(g, cx - w / 2, y + 14, w, 36, { fill: C.paper, radius: 8, lineWidth: 4, seed: 70 + i });
    }
  });
}

function drawRingWaves(g: G, d: Door, since: number) {
  const bell = d.slots.find((s) => s && s.kind === 'bell');
  if (!bell) return;
  const x = bell.pos.x.value, y = bell.pos.y.value;
  g.save();
  g.strokeStyle = C.yellow;
  g.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const p = (since * 1.8 + i / 3) % 1;
    g.globalAlpha = (1 - p) * clamp(2 - since);
    g.lineWidth = 7;
    for (const side of [-1, 1]) {
      g.beginPath();
      g.arc(x, y, 50 + p * 90, side > 0 ? -0.6 : Math.PI - 0.6, side > 0 ? 0.6 : Math.PI + 0.6);
      g.stroke();
    }
  }
  g.restore();
}

function mixHex(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) + ((((pb >> s) & 255) - ((pa >> s) & 255)) * clamp(k)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export const alarmlock: MicrogameDef = {
  meta: {
    id: 'alarmlock',
    number: '2.2',
    title: 'Alarm Beats Lock',
    verb: 'LOCK AND BELL!',
    act: 2,
    stamp: 'Notice, don’t just block',
    lesson: 'A lock only has to fail once. With an alarm, the intruder must stay unnoticed every single time. Blocking helps; catching matters even more.',
    sources: ['SIX-DETECT'],
    timeoutOutcome: 'lose',
    gagSeconds: 2,
    input: ['tap', 'drag'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const gy = box.y + box.h * 0.94;
    const dx = box.x + box.w * 0.36;
    const dw = 120 * s, dh = dw * (388 / 275);
    // night: a dark wash, the house wall, the door left wide open
    g.save();
    g.fillStyle = 'rgba(27,33,64,0.35)';
    g.fillRect(box.x, box.y, box.w, box.h);
    g.restore();
    paperRect(g, dx - dw * 1.2, gy - dh - 30 * s, dw * 2.4, dh + 30 * s, { fill: '#E9CFA8', radius: 4, lineWidth: 3, lift: 3, seed: 4 });
    paperRect(g, dx - dw / 2, gy - dh, dw, dh, { fill: '#141830', radius: 3, outline: null, shadow: 0 });
    g.save();
    g.translate(dx - dw / 2, gy);
    g.scale(0.25, 1);
    g.translate(-(dx - dw / 2), -gy);
    if (!drawSprite(g, 'prop-front-door', dx, gy, { w: dw, anchor: [0.5, 1] })) paperRect(g, dx - dw / 2, gy - dh, dw, dh, { fill: C.coral });
    g.restore();
    // picked locks on the step
    for (let i = 0; i < 3; i++) drawSprite(g, 'prop-padlock', dx - 26 * s + i * 28 * s, gy - 6 * s, { w: 26 * s, rotate: 0.4 + i * 0.5 });
    drawSack(g, box.x + box.w * 0.78 - 40 * s, gy - 92 * s, 0.75 * s);
    drawTab(g, { x: box.x + box.w * 0.8, y: gy, size: 78 * s, colour: 'navy', expression: 'smug', accessory: 'mask', t, seed: 3, walk: 1, arms: 'down' });
  },
};
