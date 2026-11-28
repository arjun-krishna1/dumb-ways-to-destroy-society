/**
 * 2.4 Rubber Stamp — STAMP THE GOOD ONES!
 * Otto fires result cards down a conveyor. Tap a tidy chart to stamp it OK and send it to the
 * approved stack. Nonsense cards (upside-down, doodled, pasted-together) must ride on into the
 * bin. Stamping a bad card, or letting too many good ones fall in the bin, loses.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect, phase, sign, stamp, text,
  type G, type TabExpression,
} from '../kit';
import { drawSpriteHSlice } from '../kit/slice';
import { backing, finger, ottoRadius, propHalo } from '../kit/act2';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

type Kind = 'good' | 'upside' | 'doodle' | 'messy';

const FLOOR = 650;
const BELT_Y = 392; // top surface of the belt
const BELT_X0 = 168, BELT_X1 = 1102;
const LAND_X = 262; // where a fired card first touches the belt
const STACK = { x: 600, y: FLOOR - 2 };
const STACK_W = 124;
const PIP_X = 818;
const BIN = { x: 1192, y: FLOOR + 4, w: 156 };
const STAMP_W = 118;
const CARD_ASPECT = 196 / 171;

interface Card {
  kind: Kind;
  spawnAt: number;
  state: 'wait' | 'fly' | 'belt' | 'stamped' | 'stack' | 'fall' | 'binned';
  x: number;
  y: number;
  rot: number;
  vx: number;
  vy: number;
  vr: number;
  landAt: number;
  /** 0..1 OK ink slam. */
  ink: number;
  inkRot: number;
  squash: Spring;
  /** stamped-card flight */
  fromX: number;
  fromY: number;
  flyT: number;
  seed: number;
}

interface Pile {
  kind: Kind;
  x: number;
  y: number;
  rot: number;
  vx: number;
  vy: number;
  vr: number;
  ok: boolean;
  resting: boolean;
  w: number;
  seed: number;
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const D = ctx.duration;
  const k = clamp(D / 6, 0.4, 1);
  const tierN = tierValue(tier, [4, 6, 8] as const);
  const tierBad = tierValue(tier, [1, 2, 3] as const);
  // on very short Overtime fuses the run gets fewer cards so it stays humanly checkable
  const n = clamp(Math.floor(D * 2), 4, tierN);
  const nBad = Math.max(1, Math.min(tierBad, Math.round((n * tierBad) / tierN)));
  const CW = tierValue(tier, [186, 178, 164] as const);
  // bad cards are unmistakable at tiers 1–2 (a red scribble right across them); only tier 3 is subtle
  const loud = tier <= 2;
  const rm = ctx.reducedMotion;
  // Otto's size is the capability meter: v1 desk toy, v2 person-sized, v3 too big for the frame
  // (a huge partial body leaning in from the left edge)
  const OTTO_R = ottoRadius(ctx.ottoVersion, [56, 80, 210]);
  const OTTO = ctx.ottoVersion === 3 ? { x: -48, y: 300 } : ctx.ottoVersion === 2 ? { x: 92, y: 270 } : { x: 100, y: 290 };
  const SPAWN = { x: OTTO.x + OTTO_R * 0.95 + 14, y: OTTO.y + (ctx.ottoVersion === 3 ? 60 : 0) };
  const CH = CW * CARD_ASPECT;
  const CARD_Y = BELT_Y - CH / 2 + 3;
  const travel = Math.max(tierValue(tier, [0.5, 0.45, 0.36] as const) * D, 1.0);
  const speed = (BELT_X1 - LAND_X) / travel;
  const FLY = 0.24;
  const first = 0.2 * k;
  const window = Math.max(0.3, 0.9 * D - first - travel - FLY);
  const interval = window / (n - 1);
  const allowance = 1; // good cards that may fall in the bin before it counts as "too many"

  const badPool: Kind[] = tierValue<Kind[]>(tier, [['doodle'], ['doodle', 'upside'], ['messy', 'upside', 'doodle']]);
  const badKinds = rng.shuffle(badPool.slice());
  const kinds: Kind[] = [];
  for (let i = 0; i < n; i++) kinds.push(i < nBad ? badKinds[i % badKinds.length] : 'good');
  // shuffle, but never open with a bad card at tier 1 (the first card teaches what "good" looks like)
  let order = rng.shuffle(kinds);
  if (tier === 1 && order[0] !== 'good') {
    const j = order.findIndex((q) => q === 'good');
    [order[0], order[j]] = [order[j], order[0]];
  }
  order = order.slice();

  const cards: Card[] = order.map((kind, i) => ({
    kind, spawnAt: first + i * interval, state: 'wait', x: SPAWN.x, y: SPAWN.y, rot: 0, vx: 0, vy: 0, vr: 0, landAt: 0,
    ink: 0, inkRot: rng.range(-0.25, -0.05), squash: new Spring(1, 520, 16), fromX: 0, fromY: 0, flyT: 0, seed: i * 17 + 3,
  }));
  const nGood = cards.filter((c) => c.kind === 'good').length;

  // the approved stack already holds a few earlier results
  const stack: Pile[] = [0, 1, 2].map((i) => ({
    kind: 'good' as Kind, x: STACK.x + rng.range(-5, 5), y: 0, rot: rng.range(-0.05, 0.05), vx: 0, vy: 0, vr: 0, ok: true, resting: true, w: STACK_W, seed: 50 + i,
  }));
  const stackTilt = new Spring(0, 160, 7);
  const stackSquash = new Spring(1, 420, 12);
  let collapsed = false;
  const flood: Pile[] = [];
  const heap = new Array(40).fill(0); // floor heap height per 32 px column (flood gag)

  let stamped = 0, binnedGood = 0;
  let badStamped: Card | null = null;
  let loseKind: 'bad' | 'flood' | null = null;
  // stamp head
  const head = { x: 640, fromX: 640, toX: 640, slamT: 9, impactY: BELT_Y, card: null as Card | null };
  const headBob = new Spring(0, 300, 14);
  let focus = -1; // keyboard focus index
  let keyboard = false;
  const ottoSquash = new Spring(1, 300, 10);
  const ottoSway = new Spring(0, 120, 6);
  let ottoArm = 0; // 0..1 throw extension
  let ottoEye: 'dot' | 'happy' | 'wide' | 'sad' = 'happy';
  let pipExpr: TabExpression = 'neutral';
  const pipLift = new Spring(0, 260, 12);
  const pipSquash = new Spring(1, 380, 12);
  let pipArms: 'none' | 'up' = 'none';
  let pipAlert = 0;
  let star = 0;
  const binSquash = new Spring(1, 420, 10);
  let gag: Timeline | null = null;
  let floodRate = 0, floodClock = 0, floodCount = 0;
  let ottoSquashArmed: Card | null = null;
  const heapAt = (x: number) => heap[clamp(Math.floor(x / 32), 0, 39)];
  const pipRide = new Spring(0, 200, 14);

  const stackTopY = () => STACK.y - 24 - stack.filter((p) => p.resting).length * 9;
  const cardAt = (x: number, y: number): Card | null => {
    let best: Card | null = null, bd = 1e9;
    for (const c of cards) {
      if (c.state !== 'belt' && c.state !== 'fly') continue;
      const dx = Math.abs(x - c.x), dy = Math.abs(y - c.y);
      if (dx <= CW / 2 + 14 && dy <= CH / 2 + 18 && dx < bd) {
        best = c;
        bd = dx;
      }
    }
    return best;
  };
  const live = () => cards.filter((c) => c.state === 'belt').sort((a, b) => b.x - a.x);

  const slam = (x: number, card: Card | null) => {
    head.fromX = head.x;
    head.toX = clamp(x, BELT_X0 + 40, BELT_X1 - 10);
    head.slamT = 0;
    head.card = card;
    head.impactY = card ? card.y - CH * 0.05 : BELT_Y + 6;
    headBob.kick(-6);
  };

  const stampCard = (c: Card) => {
    c.state = 'stamped';
    c.fromX = c.x;
    c.fromY = c.y;
    c.flyT = -0.1; // a beat pinned under the stamp before it flies
    c.squash.kick(-5);
    slam(c.x, c);
    ctx.sfx('stamp');
    ctx.fx.puff(c.x, c.y + CH * 0.2, { count: 5, size: 14, colours: [C.white, C.paper] });
    if (c.kind === 'good') {
      stamped++;
      ctx.sfx('ding', { pitch: 1 + stamped * 0.08, volume: 0.7 });
      checkWin();
    } else {
      badStamped = c;
      loseKind = 'bad';
      ctx.sfx('wrong');
      ctx.lose();
    }
  };

  const checkWin = () => {
    if (ctx.phase !== 'play') return;
    if (stamped + binnedGood >= nGood && binnedGood <= allowance) ctx.win();
  };

  const binCard = (c: Card) => {
    c.state = 'binned';
    binSquash.kick(-3);
    ctx.sfx('drop', { volume: 0.7 });
    ctx.fx.puff(BIN.x, BIN.y - 140, { count: 4, size: 12 });
    if (ctx.phase !== 'play') return;
    if (c.kind === 'good') {
      binnedGood++;
      pipExpr = 'worried';
      pipAlert = ctx.time;
      pipSquash.kick(-3);
      ctx.sfx('buzz', { volume: 0.5 });
      if (binnedGood > allowance) {
        loseKind = 'flood';
        ctx.lose();
      } else checkWin();
    }
  };

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    if (outcome === 'win') {
      ottoEye = 'happy';
      tl.at(0.1, () => { stackSquash.kick(-4); ctx.sfx('paper'); })
        .at(0.25, () => { stackSquash.kick(-3); ctx.sfx('tap'); stack.forEach((p) => (p.rot *= 0.2)); })
        .at(0.4, () => { stackSquash.kick(-3); ctx.sfx('tap', { pitch: 1.2 }); stack.forEach((p) => { p.rot = 0; p.x = STACK.x; }); })
        .span(0.55, 0.8, (p) => (star = ease.backOut(p)))
        .at(0.6, () => { ctx.sfx('pop'); ctx.fx.stars(STACK.x, stackTopY() - 70, { count: 8, power: 320 }); stackSquash.kick(-5); })
        .at(0.7, () => { pipExpr = 'cheer'; pipArms = 'up'; pipLift.kick(-260); ctx.sfx('cheer'); })
        .at(1.15, () => pipLift.kick(-200));
    } else if (loseKind === 'bad' && badStamped) {
      ottoEye = 'happy';
      tl.at(0.42, () => {
        // lands on the stack
        stack.push({ kind: badStamped!.kind, x: STACK.x + 6, y: 0, rot: 0.08, vx: 0, vy: 0, vr: 0, ok: true, resting: true, w: STACK_W, seed: 99 });
        badStamped!.state = 'stack';
        stackSquash.kick(-6);
        stackTilt.kick(2.2);
        ctx.sfx('thud');
        pipExpr = 'surprised';
      })
        .span(0.45, 0.85, (p) => { stackTilt.target = 0.16 * Math.sin(p * Math.PI * 3) * (0.4 + p); })
        .at(0.5, () => ctx.sfx('squeak'))
        .at(0.75, () => ctx.sfx('squeak', { pitch: 1.2 }))
        .at(0.9, () => {
          collapsed = true;
          ctx.sfx('paper');
          ctx.sfx('thud', { pitch: 0.8 });
          ctx.shake(0.35);
          stack.forEach((p, i) => {
            const side = i % 2 ? 1 : -1;
            p.resting = false;
            p.x = STACK.x + Math.sin(stackTilt.value) * i * 9;
            p.y = STACK.y - 24 - i * 9 - 60;
            p.vx = side * rng.range(160, 420) + 60;
            p.vy = -rng.range(260, 520);
            p.vr = side * rng.range(4, 9);
          });
          // the bad card ends up on top, face up, OK stamp showing
          const bad = stack[stack.length - 1];
          bad.vx = 150;
          bad.vy = -700;
          bad.vr = 6.28 / 0.9;
          ctx.fx.puff(STACK.x, STACK.y - 30, { count: 10, size: 22 });
          pipExpr = 'worried';
          ottoEye = 'sad';
        });
    } else {
      // flood: Otto just keeps producing — far faster than anyone can check
      ottoEye = 'happy';
      floodRate = rm ? 7 : 16;
      tl.at(0.05, () => { pipExpr = 'surprised'; ctx.sfx('alert'); })
        .at(0.7, () => (pipExpr = 'worried'))
        .at(1.3, () => { floodRate = 0; ctx.sfx('thud', { pitch: 0.7 }); ottoEye = 'sad'; });
    }
    gag = tl;
  };

  const updateCards = (dt: number) => {
    const t = ctx.time;
    const beltOn = ctx.phase === 'play' || ctx.gagTime < 1.4;
    for (const c of cards) {
      c.squash.update(dt);
      if (c.ink < 1 && c.state !== 'wait' && c.state !== 'fly' && c.state !== 'belt' && c.state !== 'fall') c.ink = Math.min(1, c.ink + dt * 9);
      if (c.state === 'wait') {
        if (ctx.phase !== 'play') continue;
        if (t >= c.spawnAt - 0.14 && ottoSquashArmed !== c) {
          ottoSquashArmed = c;
          ottoSquash.kick(-3); // anticipation
        }
        if (t >= c.spawnAt) {
          c.state = 'fly';
          c.landAt = c.spawnAt + FLY;
          ottoSquash.kick(6);
          ottoSway.kick(3);
          ottoArm = 1;
          ctx.sfx('whoosh', { pitch: 1.2 + rng.range(-0.1, 0.1), volume: 0.6 });
        }
      } else if (c.state === 'fly') {
        const p = clamp((t - c.spawnAt) / FLY);
        c.x = lerp(SPAWN.x, LAND_X, p);
        c.y = lerp(SPAWN.y + 10, CARD_Y, p) - Math.sin(p * Math.PI) * 50;
        c.rot = (1 - p) * -0.5;
        if (p >= 1) {
          c.state = 'belt';
          c.squash.kick(-4);
          ctx.sfx('paper', { volume: 0.5, pitch: 1.3 });
        }
      } else if (c.state === 'belt') {
        if (beltOn) c.x += speed * dt * (ctx.phase === 'play' ? 1 : 1.3);
        c.y = CARD_Y;
        c.rot = Math.sin(t * 9 + c.seed) * 0.012;
        if (c.x > BELT_X1) {
          c.state = 'fall';
          c.vx = speed * 0.5;
          c.vy = -120;
          c.vr = 2.4;
        }
      } else if (c.state === 'fall') {
        c.vy += 2600 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vr * dt;
        c.x = Math.min(c.x, BIN.x - 10);
        if (c.y > BIN.y - 110) binCard(c);
      } else if (c.state === 'stamped') {
        c.flyT += dt;
        const p = ease.quadInOut(clamp(c.flyT / 0.32));
        c.x = lerp(c.fromX, STACK.x, p);
        c.y = lerp(c.fromY, STACK.y - 20 - stack.length * 9 - CH / 2, p) - Math.sin(p * Math.PI) * 120;
        c.rot = Math.sin(p * Math.PI) * 0.5;
        if (c.flyT >= 0.32 && c.kind === 'good') {
          c.state = 'stack';
          stack.push({ kind: 'good', x: STACK.x + rng.range(-7, 7), y: 0, rot: rng.range(-0.07, 0.07), vx: 0, vy: 0, vr: 0, ok: true, resting: true, w: STACK_W, seed: c.seed });
          stackSquash.kick(-3);
          ctx.sfx('paper', { pitch: 0.9 + stamped * 0.05, volume: 0.6 });
          if (ctx.phase === 'play') { pipLift.kick(-120); pipExpr = 'happy'; }
        }
      }
    }
  };
  const updatePile = (p: Pile, dt: number, floorAt: (x: number) => number) => {
    if (p.resting) return;
    p.vy += 2200 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
    const fy = floorAt(p.x);
    if (p.y > fy) {
      p.y = fy;
      if (p.vy > 200) {
        p.vy *= -0.25;
        p.vx *= 0.5;
        p.vr *= 0.4;
      } else {
        p.vy = 0;
        p.vx *= 0.8;
        p.vr *= 0.7;
        if (Math.abs(p.vx) < 12) p.resting = true;
      }
    }
  };

  return {
    update(dt) {
      const t = ctx.time;
      updateCards(dt);
      ottoSquash.update(dt);
      ottoSway.update(dt);
      ottoArm = Math.max(0, ottoArm - dt * 5);
      headBob.update(dt);
      pipLift.update(dt);
      pipSquash.update(dt);
      pipRide.target = heapAt(PIP_X) * 0.9;
      pipRide.update(dt);
      stackTilt.update(dt);
      stackSquash.update(dt);
      binSquash.update(dt);
      gag?.update(dt);
      head.slamT += dt;
      if (head.slamT > 0.3) {
        // hover: follow the pointer (or the keyboard focus) over the belt
        const f = keyboard ? live()[focus] : null;
        const tx = f ? f.x : ctx.pointer.x;
        head.x = lerp(head.x, clamp(tx, BELT_X0 + 40, BELT_X1 - 10), 1 - Math.exp(-dt * 14));
      } else {
        head.x = lerp(head.fromX, head.card && head.card.state === 'stamped' && head.card.flyT < 0 ? head.card.x : head.toX, ease.quadOut(clamp(head.slamT / 0.06)));
      }
      if (ctx.phase === 'play' && pipExpr === 'worried' && t - pipAlert > 0.6) pipExpr = 'neutral';
      if (ctx.phase === 'play' && pipExpr === 'happy' && t - pipAlert > 0.6 && pipLift.settled) pipExpr = 'neutral';

      if (collapsed) for (const p of stack) updatePile(p, dt, () => FLOOR - 8);
      // flood gag: cards fly off the belt end and out of Otto faster than anyone could check them
      if (floodRate > 0) {
        floodClock += dt * floodRate;
        while (floodClock >= 1) {
          floodClock -= 1;
          floodCount++;
          // a fountain of unchecked results pours off the end of the belt onto Pip
          const tx = rng.chance(0.4) ? PIP_X + rng.range(-60, 60) : rng.range(660, 1250);
          const y0 = CARD_Y, vy = -rng.range(380, 560), gy = 2200;
          const land = FLOOR - 40 - heapAt(tx);
          const tt = (-vy + Math.sqrt(vy * vy + 2 * gy * Math.max(10, land - y0))) / gy;
          flood.push({
            kind: rng.chance(0.75) ? 'good' : rng.pick(['upside', 'messy', 'doodle'] as Kind[]),
            x: BELT_X1, y: y0, vx: (tx - BELT_X1) / tt, vy, vr: rng.range(-7, 7), rot: 0, ok: false, resting: false, w: CW * 0.72, seed: floodCount,
          });
          ottoSquash.kick(4);
          ottoArm = 1;
          ctx.sfx('paper', { pitch: 1 + floodCount * 0.04, volume: 0.5 });
        }
      }
      for (const p of flood) {
        if (p.resting) continue;
        p.vy += 2200 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        const fy = FLOOR - 40 - heapAt(p.x);
        if (p.vy > 0 && p.y >= fy) {
          // paper flops where it lands and the heap grows
          p.y = fy;
          p.resting = true;
          const col = clamp(Math.floor(p.x / 32), 0, 39);
          for (let d = -2; d <= 2; d++) {
            const j = col + d;
            if (j >= 0 && j < 40) heap[j] = Math.min(110, heap[j] + [8, 16, 24, 16, 8][d + 2]);
          }
          ctx.fx.puff(p.x, p.y + 20, { count: 2, size: 10 });
        }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'move') keyboard = false;
      if (e.type !== 'down') return;
      keyboard = false;
      const c = cardAt(e.x, e.y);
      if (c) {
        if (c.state === 'fly') {
          // still in the air: catch it onto the belt and stamp it there
          c.state = 'belt';
          c.y = CARD_Y;
        }
        stampCard(c);
      } else if (e.y > 120 && e.y < BELT_Y + 90 && e.x > BELT_X0 && e.x < BELT_X1 + 40) {
        // empty belt: the stamp still comes down, it just inks nothing
        slam(e.x, null);
        ctx.sfx('thud', { pitch: 1.5, volume: 0.6 });
        ctx.fx.puff(clamp(e.x, BELT_X0 + 40, BELT_X1), BELT_Y + 8, { count: 4, size: 12 });
      } else if (Math.hypot(e.x - OTTO.x, e.y - OTTO.y) < OTTO_R + 10) {
        ottoSquash.kick(-4);
        ctx.sfx('boing', { pitch: 1.4, volume: 0.6 });
      } else if (Math.abs(e.x - PIP_X) < 60 && e.y > FLOOR - 160) {
        pipSquash.kick(-4);
        ctx.sfx('squeak', { volume: 0.6 });
      }
    },

    onKey(kname: KeyName) {
      const l = live();
      keyboard = true;
      if (!l.length) return kname === 'primary' || kname === 'primaryUp';
      if (focus < 0 || focus >= l.length) focus = 0;
      if (kname === 'next' || kname === 'left' || kname === 'down') {
        focus = (focus + 1) % l.length;
        ctx.sfx('tick');
        return true;
      }
      if (kname === 'prev' || kname === 'right' || kname === 'up') {
        focus = (focus - 1 + l.length) % l.length;
        ctx.sfx('tick');
        return true;
      }
      if (kname === 'primary') {
        stampCard(l[focus]);
        focus = Math.max(0, Math.min(focus, l.length - 2));
        return true;
      }
      return kname === 'primaryUp';
    },

    onResolve(outcome) {
      startGag(outcome);
    },

    onTimeout: () => 'lose',

    draw(g: G) {
      const t = ctx.time;

      // a calm paper backing behind the line so the cards read against the town
      backing(g, 150, 150, 1100, 500, { alpha: 0.6, radius: 40 });
      propHalo(g, STACK.x, STACK.y - 90, 170, 130, 0.7);
      // conveyor: legs, belt, moving tread marks
      for (const lx of [300, 980]) paperRect(g, lx - 11, BELT_Y + 70, 22, FLOOR - BELT_Y - 72, { fill: C.grey, lineWidth: 4, radius: 4, lift: 3, seed: lx });
      if (!drawSpriteHSlice(g, 'prop-conveyor', BELT_X0 - 20, BELT_Y - 10, BELT_X1 - BELT_X0 + 60, 96, [0.265, 0.498])) {
        paperRect(g, BELT_X0 - 20, BELT_Y - 10, BELT_X1 - BELT_X0 + 60, 96, { fill: C.grey, radius: 44, lineWidth: 5, seed: 7 });
        for (let x = BELT_X0 + 30; x < BELT_X1; x += 120) {
          g.fillStyle = C.white;
          g.strokeStyle = C.navy;
          g.lineWidth = 4;
          g.beginPath();
          g.arc(x, BELT_Y + 38, 26, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
      }
      // tread ticks scroll with the belt so the motion reads even with no cards on it
      const beltOn = ctx.phase === 'play' || ctx.gagTime < 1.4;
      const scroll = beltOn ? (t * speed) % 70 : (Math.min(t, t - ctx.gagTime + 1.4) * speed) % 70;
      g.save();
      g.beginPath();
      g.rect(BELT_X0 + 10, BELT_Y - 8, BELT_X1 - BELT_X0, 12);
      g.clip();
      g.strokeStyle = 'rgba(27,33,64,0.45)';
      g.lineWidth = 4;
      for (let x = BELT_X0 - 70 + scroll; x < BELT_X1 + 30; x += 70) {
        g.beginPath();
        g.moveTo(x, BELT_Y - 6);
        g.lineTo(x + 14, BELT_Y + 4);
        g.stroke();
      }
      g.restore();

      // approved tray + stack
      if (!drawSprite(g, 'prop-tray', STACK.x, STACK.y + 4, { w: 210, anchor: [0.5, 1] })) {
        paperRect(g, STACK.x - 105, STACK.y - 30, 210, 34, { fill: C.paperShade, radius: 8, lineWidth: 4 });
      }
      g.save();
      g.translate(STACK.x, STACK.y - 20);
      g.rotate(collapsed ? 0 : stackTilt.value);
      g.scale(1 / Math.sqrt(stackSquash.value), stackSquash.value);
      if (!collapsed) {
        stack.forEach((p, i) => {
          drawCard(g, p.kind, p.x - STACK.x, -i * 9 - (STACK_W * CARD_ASPECT) / 2, STACK_W, p.rot, p.ok ? 1 : 0, p.seed, -0.2);
        });
      }
      g.restore();
      if (star > 0 && !collapsed) {
        const sy = STACK.y - 20 - (stack.length - 1) * 9 - STACK_W * CARD_ASPECT - 6;
        if (!drawSprite(g, 'prop-gold-star', STACK.x + 30, sy, { w: 74 * star, rotate: 0.2 })) {
          drawStarFallback(g, STACK.x + 30, sy, 34 * star);
        }
      }

      // Pip the inspector (rides up on the heap of unchecked work in the flood gag)
      const pipLook = head.slamT < 0.4 ? { x: head.x, y: BELT_Y } : live()[0] ? { x: live()[0].x, y: CARD_Y } : { x: STACK.x, y: STACK.y - 100 };
      const drawPip = () => {
        const flooding = loseKind === 'flood' && ctx.phase !== 'play';
        drawTab(g, {
          x: PIP_X, y: FLOOR, size: 118, colour: 'lilac', expression: pipExpr, t, seed: 5, accessory: 'clipboard', arms: flooding ? 'up' : pipArms,
          lookAt: flooding ? { x: BELT_X1, y: CARD_Y } : ctx.outcome === 'lose' ? { x: STACK.x, y: STACK.y - 60 } : pipLook,
          lift: -Math.min(0, pipLift.value) + pipRide.value, squash: pipSquash.value, tilt: flooding ? Math.sin(t * 7) * 0.08 * Math.min(1, pipRide.value / 40) : 0,
        });
        if (ctx.phase === 'play' && pipExpr === 'worried') exclaim(g, PIP_X + 40, FLOOR - 190, '!', ease.backOut(phase(t, pipAlert, 0.15)));
      };
      if (loseKind !== 'flood') drawPip();

      // collapsed stack (drawn over Pip's feet)
      if (collapsed) {
        // the nonsense card that brought it all down lands on top, bigger, its OK stamp on show
        for (const p of stack) {
          const bad = p.kind !== 'good';
          const w = bad ? STACK_W * 1.4 : STACK_W;
          drawCard(g, p.kind, p.x, p.y - w * CARD_ASPECT * 0.3, w, bad && p.resting ? 0.12 : p.rot, p.ok ? 1 : 0, p.seed, -0.2, loud);
        }
        if (ctx.gagTime > 1.05) exclaim(g, PIP_X + 46, FLOOR - 200, '?', ease.backOut(phase(ctx.gagTime, 1.05, 0.2)));
      }

      // cards in flight / on the belt / falling (behind the bin front)
      for (const c of cards) {
        if (c.state === 'wait' || c.state === 'binned' || c.state === 'stack') continue;
        const scale = c.state === 'fly' ? lerp(0.45, 1, clamp((t - c.spawnAt) / FLY)) : c.state === 'stamped' && c.flyT > 0 ? lerp(1, STACK_W / CW, clamp(c.flyT / 0.32)) : 1;
        const focused = keyboard && ctx.phase === 'play' && c.state === 'belt' && live()[focus] === c;
        if (focused) {
          g.save();
          g.strokeStyle = C.cyan;
          g.lineWidth = 7;
          g.beginPath();
          g.roundRect(c.x - CW / 2 - 10, c.y - CH / 2 - 10, CW + 20, CH + 20, 16);
          g.stroke();
          g.restore();
        }
        g.save();
        g.translate(c.x, c.y + CH / 2);
        g.scale((1 / Math.sqrt(c.squash.value)) * scale, c.squash.value * scale);
        drawCard(g, c.kind, 0, -CH / 2, CW, c.rot, c.state === 'stamped' ? c.ink : 0, c.seed, c.inkRot, loud);
        g.restore();
      }

      // flood gag: the belt runs flat out, far faster than anyone could check
      if (loseKind === 'flood' && ctx.phase !== 'play' && ctx.gagTime < 1.3) {
        for (let i = 0; i < 4; i++) {
          const x = LAND_X + ((ctx.gagTime * 1700 + i * 230) % (BELT_X1 - LAND_X));
          drawCard(g, i % 3 ? 'good' : 'messy', x, CARD_Y, CW, Math.sin(i * 3 + ctx.gagTime * 20) * 0.05, 0, i, 0);
        }
      }

      // bin
      g.save();
      g.translate(BIN.x, BIN.y);
      g.scale(1 / Math.sqrt(binSquash.value), binSquash.value);
      if (!drawSprite(g, 'prop-bin', 0, 0, { w: BIN.w, anchor: [0.5, 1] })) {
        paperRect(g, -BIN.w / 2, -130, BIN.w, 130, { fill: C.lilac, radius: 10, lineWidth: 5 });
      }
      g.restore();
      if (binnedGood > 0 && ctx.phase === 'play') {
        // the good result that went in the bin sticks out of it, a visible "strike"
        drawCard(g, 'good', BIN.x + 14, BIN.y - 150, 70, 0.35, 0, 7, 0);
      }

      // flood gag cards on top of everything on the floor
      for (const p of flood) drawCard(g, p.kind, p.x, p.y - p.w * 0.5, p.w, p.rot, 0, p.seed, 0);
      if (loseKind === 'flood') {
        drawPip();
        // the pile of unchecked work: far more than anyone could look at
        if (ctx.gagTime > 0.35) {
          const pop = ease.backOut(phase(ctx.gagTime, 0.35, 0.25));
          g.save();
          g.translate(PIP_X - 40, 210);
          g.scale(pop, pop);
          sign(g, 0, 0, 'SO MANY!', { size: 48, fill: C.white, rotate: -0.06 });
          g.restore();
        }
      }
      // tier-1 hint until the first stamp: a finger taps the first tidy chart on the belt
      if (tier === 1 && stamped === 0 && ctx.phase === 'play') {
        const gc = cards.find((q) => q.kind === 'good' && q.state === 'belt' && q.x > LAND_X + 20);
        if (gc) {
          const cyc = (t % 0.8) / 0.8;
          finger(g, gc.x + 30, gc.y + 30, cyc < 0.45 ? Math.sin((cyc / 0.45) * Math.PI) : 0);
        }
      }

      // Otto, firing cards from the left end of the belt
      const throwing = ottoArm > 0.05;
      drawOtto(g, {
        x: OTTO.x, y: OTTO.y, radius: OTTO_R, version: ctx.ottoVersion, t, eye: ottoEye, squash: ottoSquash.value, antennaSway: ottoSway.value * 0.08,
        lookAt: { x: 400, y: CARD_Y }, ground: BELT_Y + 92,
        armR: { to: { x: SPAWN.x - 10 + ottoArm * 40, y: SPAWN.y + 40 - ottoArm * 30 }, hand: throwing ? 'palm' : 'mitten', size: (throwing ? 22 : 16) * Math.max(1, OTTO_R / 80) },
      });

      // the player's stamp
      const st = head.slamT;
      const restBottom = BELT_Y - CH - 6 + Math.sin(t * 3) * 4;
      const down = st < 0.06 ? ease.quadIn(st / 0.06) : st < 0.12 ? 1 : 1 - ease.cubicOut(clamp((st - 0.12) / 0.18));
      const impactBottom = head.card ? head.card.y + CH * 0.08 : BELT_Y + 4;
      const by = lerp(restBottom - headBob.value, impactBottom, down);
      const sq = st >= 0.06 && st < 0.14 ? 0.82 : 1;
      if (!drawSprite(g, 'prop-stamp', head.x, by, { w: STAMP_W, anchor: [0.5, 1], squash: sq })) {
        paperRect(g, head.x - 55, by - 36, 110, 36, { fill: C.coral, radius: 6, lineWidth: 4 });
        paperRect(g, head.x - 18, by - 100, 36, 66, { fill: C.yellowDeep, radius: 14, lineWidth: 4 });
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.1);
        if (outcome === 'win') {
          while (ctx.phase === 'play') {
            const c = cards.find((q) => q.kind === 'good' && q.state === 'belt' && q.x > LAND_X + 40);
            if (c) {
              yield* tap(c.x + speed * 0.02, c.y);
              yield* wait(0.05);
            } else yield;
          }
        } else {
          yield* waitUntil(() => cards.some((q) => q.kind !== 'good' && q.state === 'belt' && q.x > LAND_X + 30));
          const c = cards.find((q) => q.kind !== 'good' && q.state === 'belt');
          if (c) yield* tap(c.x + speed * 0.02, c.y);
        }
        yield* idle();
      })();
    },
  };
}

function drawStarFallback(g: G, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = C.yellow;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

/** A loud red scribble right across a nonsense card (tiers 1–2): a shape cue, not just colour. */
function nonsense(g: G, w: number, h: number, seed: number) {
  g.save();
  g.strokeStyle = C.red;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(5, w * 0.045);
  g.beginPath();
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const x = -w * 0.38 + (i / n) * w * 0.76;
    const y = -h * 0.22 + (i % 2 ? h * 0.36 : 0) + Math.sin(seed + i) * h * 0.04;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke();
  // a big "?" so it reads as nonsense, not as a chart that dipped
  g.restore();
  text(g, '?', w * 0.28, -h * 0.3, { size: w * 0.34, colour: C.red, outline: C.white, outlineWidth: 6 });
}

/** One result card centred on (x, y), `w` wide. `ink` 0..1 is the green OK stamp on it. */
export function drawCard(g: G, kind: Kind, x: number, y: number, w: number, rot: number, ink: number, seed: number, inkRot: number, loud = false): void {
  const h = w * CARD_ASPECT;
  g.save();
  g.translate(x, y);
  if (rot) g.rotate(rot);
  const id = kind === 'doodle' ? 'prop-chart-doodle' : kind === 'messy' ? 'prop-chart-messy' : 'prop-chart-good';
  const flip = kind === 'upside' ? Math.PI : 0;
  if (!drawSprite(g, id, 0, 0, { w, h, anchor: [0.5, 0.5], rotate: flip })) {
    g.save();
    g.rotate(flip);
    paperRect(g, -w / 2, -h / 2, w, h, { fill: C.offWhite, radius: 6, lineWidth: Math.max(2.5, w * 0.03), lift: 4, seed: seed + 1 });
    g.strokeStyle = C.navy;
    g.lineWidth = Math.max(2, w * 0.02);
    if (kind === 'doodle') {
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = i * 0.7;
        g.lineTo(Math.cos(a) * w * (0.18 + 0.1 * Math.sin(i)), Math.sin(a * 1.3) * h * 0.18);
      }
      g.stroke();
    } else {
      g.beginPath();
      g.moveTo(-w * 0.35, -h * 0.3);
      g.lineTo(-w * 0.35, h * 0.35);
      g.lineTo(w * 0.38, h * 0.35);
      g.stroke();
      for (let i = 0; i < 4; i++) {
        const bh = kind === 'messy' ? [0.3, 0.12, 0.42, 0.2][i] : 0.12 + i * 0.12;
        const bx = -w * 0.27 + i * w * 0.16 + (kind === 'messy' ? (i % 2 ? 6 : -4) : 0);
        paperRect(g, bx, h * 0.35 - bh * h - (kind === 'messy' ? i * 8 : 0), w * 0.11, bh * h, { fill: C.mintDeep, radius: 2, lineWidth: 2, lift: 0, shadow: 0, seed: seed + i });
      }
    }
    g.restore();
  }
  if (loud && kind !== 'good') nonsense(g, w, h, seed);
  if (ink > 0) stamp(g, w * 0.08, h * 0.12, 'OK', { slam: ink, size: w * 0.34, colour: C.greenDeep, rotate: inkRot, seed: seed + 3 });
  g.restore();
}

export const rubberstamp: MicrogameDef = {
  meta: {
    id: 'rubberstamp',
    number: '2.4',
    title: 'Rubber Stamp',
    verb: 'STAMP THE GOOD ONES!',
    act: 2,
    stamp: 'Fast isn’t checked',
    lesson: 'Otto ran a mountain of experiments. You can still only check one at a time. AI can speed up doing the work more than judging it.',
    sources: ['UPLIFT', 'A4A-EVAL'],
    timeoutOutcome: 'lose',
    gagSeconds: 1.9,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    // the loss: an "OK"-stamped nonsense card lying on top of a collapsed approved stack
    const s = Math.min(box.w / 360, box.h / 300) * 1.15;
    const cx = box.x + box.w * 0.42, gy = box.y + box.h * 0.9;
    const w = 92 * s;
    const pts = [[-1.25, 1.3], [-0.6, 1.45], [0.1, 1.6], [0.8, 1.35], [1.3, 1.2]];
    pts.forEach(([dx, r], i) => drawCard(g, 'good', cx + dx * w * 0.9, gy - w * 0.45, w, r * (i % 2 ? 1 : -1), 1, 40 + i, -0.2));
    drawCard(g, 'doodle', cx + w * 0.1, gy - w * 0.95, w * 1.05, 0.18, 1, 9, -0.15);
    drawOtto(g, { x: box.x + box.w * 0.84, y: box.y + box.h * 0.32, radius: 40 * s, eye: 'happy', t, ground: null });
  },
};
