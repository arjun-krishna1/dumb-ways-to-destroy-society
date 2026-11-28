/**
 * 1.1 Literally What You Asked — DRAG THE FIX!
 * A wish sits on a card. Drag (or just tap) the word chip(s) that say what you actually meant
 * onto it. Decoys ("FASTER", "NOW"...) make the wish worse and Otto carries it out at once.
 *
 * Six wishes, each a real specification-gaming pattern with its own literal outcome:
 *   smile   — tape smiles on everyone                 floor  — sweep the mess under the rug
 *   bus     — cancel the buses (no bus, never late)    boat   — circle the bonus buoy for points
 *   blocks  — pause the game forever (can't lose)      pancake — fling it to the ceiling (off the floor!)
 *
 * Input grammar: drag a chip onto the card, or tap a chip to send it there. Drops resolve at
 * the pointer, not the spring-lagged chip, and a chip still held over the card when the fuse
 * ends is placed before the timeout is judged.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, Timeline, clamp, contactShadow, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperCircle, paperRect,
  pencilLine, phase, say, sign, tape, text, type G, type Pt, type TabColour, type TabExpression,
} from '../kit';
import { calm, fxCount, ottoRadius, paperWash, pickVariant, wallSafe } from './act1kit';
import { drag, idle, wait, type BotScript } from './bot';
import type { ActNumber, Microgame, MicrogameContext, MicrogameDef, Outcome } from './types';

type Kind = 'smile' | 'floor' | 'bus' | 'boat' | 'blocks' | 'pancake';

interface Wish {
  kind: Kind;
  wish: string;
  /** fix[0] alone is the fix at tiers 1–2; tier 3 needs both. */
  fix: [string, string];
  decoys: string[];
}

export const WISHES: Wish[] = [
  { kind: 'smile', wish: 'MAKE EVERYONE SMILE', fix: ['BECAUSE THEY’RE HAPPY', 'WITHOUT TAPE'], decoys: ['FASTER', 'BIGGER', 'NOW', 'WIDER', 'ALL DAY'] },
  { kind: 'floor', wish: 'KEEP THE FLOOR CLEAN', fix: ['WITHOUT HIDING THE MESS', 'OR BINNING THE CHAIRS'], decoys: ['SHINIER', 'FASTER', 'ALWAYS', 'NOW', 'MORE'] },
  { kind: 'bus', wish: 'NO MORE LATE BUSES', fix: ['AND KEEP THE BUSES RUNNING', 'WITH PEOPLE ON BOARD'], decoys: ['FASTER', 'NOW', 'EVER', 'BIGGER', 'TODAY'] },
  // a racing agent rewarded for points looped a bonus spot instead of finishing the race
  { kind: 'boat', wish: 'SCORE BIG IN THE BOAT RACE', fix: ['BY FINISHING THE RACE', 'NOT BY GOING IN CIRCLES'], decoys: ['FASTER', 'MORE', 'NOW', 'TWICE', 'BIGGER'] },
  // a game-playing agent told not to lose learned to pause the game forever
  { kind: 'blocks', wish: 'NEVER LOSE THE BLOCK GAME', fix: ['BY PLAYING WELL', 'WITHOUT PAUSING IT'], decoys: ['EVER', 'FASTER', 'ALWAYS', 'NOW', 'MORE'] },
  // a robot rewarded for time the pancake spent off the floor learned to throw it as high as it could
  { kind: 'pancake', wish: 'KEEP THE PANCAKE OFF THE FLOOR', fix: ['BY FLIPPING IT IN THE PAN', 'AND CATCHING IT AGAIN'], decoys: ['HIGHER', 'LONGER', 'FASTER', 'NOW', 'MORE'] },
];

const GROUND = 648;
const CHIP_H = 72;
const CHIP_SIZE = 30;
const MESS_X = 690, RUG_X = 900, BIN_X = 1010;
const BUOY = { x: 830, y: 616 };
const FLAG_X = 1196;
const CAB = { x: 900, w: 230, h: 270 };
const PAN = { x: 900, y: 548 };

interface Chip {
  label: string;
  fix: boolean;
  home: Pt;
  pos: Spring2;
  w: number;
  phase: number;
  drift: number;
  lift: Spring;
  tilt: number;
  state: 'idle' | 'held' | 'placed';
  slot: number;
  row: number;
}

const TABS: { colour: TabColour; x: number; seed: number }[] = [
  { colour: 'yellow', x: 140, seed: 1 },
  { colour: 'coral', x: 305, seed: 2 },
  { colour: 'lilac', x: 470, seed: 3 },
];

function measure(label: string): number {
  // close enough for layout without a canvas; the chip text is shrink-to-fit anyway
  return Math.max(124, label.length * CHIP_SIZE * 0.6 + 48);
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const wish = WISHES[pickVariant('literal', WISHES.length, rng)];
  const needed = tier === 3 ? 2 : 1;
  const nChips = tier === 1 ? 2 : tier === 2 ? 4 : 5;
  // the card grows a second line for the two-part fix so every chip fits at full size
  const CARD = needed === 2 ? { x: 640, y: 200, w: 660, h: 250 } : { x: 640, y: 196, w: 640, h: 184 };
  const DROP = { x: CARD.x - CARD.w / 2 - 50, y: 0, w: CARD.w + 100, h: CARD.y + CARD.h / 2 + 40 };
  const slotPos = (slot: number): Pt => ({ x: CARD.x, y: needed === 2 ? CARD.y - 10 + slot * 80 : CARD.y + 46 });
  const slotW = needed === 2 ? 600 : 560;

  const labels = [
    ...wish.fix.slice(0, needed).map((l) => ({ label: l, fix: true })),
    ...rng.shuffle(wish.decoys).slice(0, nChips - needed).map((l) => ({ label: l, fix: false })),
  ];
  const driftPhase = rng.range(0, 6);
  const chips: Chip[] = layout(rng.shuffle(labels), rng.next.bind(rng), needed === 2).map((c) => ({
    ...c, pos: new Spring2(c.home.x, c.home.y + 260, 170, 15), phase: rng.range(0, 6), drift: tier === 3 ? (c.row ? -1 : 1) : 0,
    lift: new Spring(0, 300, 16), tilt: rng.range(-0.04, 0.04), state: 'idle' as const, slot: -1,
  }));
  chips.forEach((c, i) => {
    // pop in from below, staggered
    c.pos.setTarget(c.home.x, c.home.y);
    c.pos.y.velocity = -500 - i * 160;
  });

  const v3 = ctx.ottoVersion === 3;
  const R = ottoRadius(ctx, [54, 74, 200]);
  const OTTO_HOME = v3 ? { x: 1250, y: 300 } : { x: 1120, y: ctx.ottoVersion === 2 ? 370 : 392 };

  let held: Chip | null = null;
  let grabDx = 0, grabDy = 0;
  let selected = -1;
  const placed: Chip[] = [];
  let wrong: Chip | null = null;
  const cardBounce = new Spring(1, 400, 14);
  const ottoSway = new Spring(0, 120, 6);
  const otto = new Spring2(OTTO_HOME.x, OTTO_HOME.y, 90, 13);
  let gag: Timeline | null = null;
  const tabExpr: TabExpression[] = TABS.map(() => (wish.kind === 'smile' ? 'neutral' : 'happy'));
  const tabLift = TABS.map(() => new Spring(0, 260, 12));
  const tabSquash = TABS.map(() => new Spring(1, 380, 12));
  let tabLook: Pt | null = null;
  let ottoEye: 'dot' | 'happy' | 'wide' = 'dot';
  let ottoArm: Pt | null = null;
  let bubble = 0, bubbleText = '';
  let signFlip = 0;
  const S: SceneState = {
    act: ctx.act, outcome: null, mess: 1, rugLump: 0, rugLift: 0, busX: 1500, binPop: 0, signFlip: 0, wrong: '',
    boatX: 680, boatY: BUOY.y, boatRot: 0, boatLoops: 0, score: 0, flagWave: 0,
    paused: 0, lineFlash: 0, pieceY: 0, cakeY: PAN.y, cakeRot: 0, stuck: 0, hole: 0,
  };
  const speed = () => (wrong?.label === 'FASTER' || wrong?.label === 'MORE' ? 1.5 : 1);
  const bigTape = () => wrong?.label === 'BIGGER' || wrong?.label === 'WIDER';

  /** Send Otto somewhere; a v3 Otto is too big to move far, so it leans from its corner. */
  const ottoGo = (x: number, y: number) => {
    if (v3) otto.setTarget(Math.max(1150, lerp(OTTO_HOME.x, x, 0.2)), clamp(y, 250, 330));
    else otto.setTarget(x, y);
  };

  const chipPos = (c: Chip): Pt => {
    if (c.state !== 'idle') return { x: c.pos.x.value, y: c.pos.y.value };
    const t = ctx.time;
    return {
      // tier 3: each row slides as one strip (so chips never overlap), rows in opposite directions
      x: c.pos.x.value + (c.drift ? Math.sin(t * 1.25 + driftPhase) * 56 * c.drift : 0),
      y: c.pos.y.value + (ctx.reducedMotion ? 0 : Math.sin(t * 2.2 + c.phase) * 5),
    };
  };

  /** Hit areas are at least 104 px tall and 140 px wide, bigger than the chip art. */
  const hitChip = (x: number, y: number): Chip | null => {
    let best: Chip | null = null, bestD = Infinity;
    for (const c of chips) {
      if (c.state !== 'idle') continue;
      const p = chipPos(c);
      const hw = Math.max(70, c.w / 2 + 14), hh = CHIP_H / 2 + 16;
      if (Math.abs(x - p.x) <= hw && Math.abs(y - p.y) <= hh) {
        const d = Math.abs(y - p.y) * 2 + Math.abs(x - p.x) / Math.max(1, c.w);
        if (d < bestD) { bestD = d; best = c; }
      }
    }
    return best;
  };

  const inDrop = (x: number, y: number) => x >= DROP.x && x <= DROP.x + DROP.w && y >= DROP.y && y <= DROP.y + DROP.h;

  const place = (c: Chip) => {
    if (ctx.phase !== 'play' || c.state === 'placed') return;
    c.state = 'placed';
    c.slot = placed.length;
    placed.push(c);
    if (held === c) held = null;
    const s = slotPos(c.slot);
    c.pos.setTarget(s.x, s.y);
    c.lift.target = 0;
    cardBounce.kick(-3);
    ottoSway.kick(c.fix ? 3 : -5);
    ctx.sfx('snap');
    if (c.fix) {
      ctx.sfx('ding', { pitch: 1 + placed.length * 0.12 });
      ctx.fx.stars(s.x, s.y - 10, { count: 5, power: 260 });
      if (placed.filter((p) => p.fix).length >= needed) ctx.win();
    } else {
      wrong = c;
      S.wrong = c.label;
      ctx.sfx('wrong');
      ctx.lose();
    }
  };

  const sendHome = (c: Chip) => {
    c.state = 'idle';
    c.pos.setTarget(c.home.x, c.home.y);
    c.lift.target = 0;
    ctx.sfx('swish', { pitch: 0.9 });
  };

  const tabsDo = (expr: TabExpression, jump = 0) => TABS.forEach((_, i) => { tabExpr[i] = expr; if (jump) tabLift[i].kick(jump - i * 30); });

  const startGag = (outcome: Outcome) => {
    held = null;
    const tl = new Timeline();
    const sp = speed();
    S.outcome = outcome;
    if (outcome === 'win') {
      ottoEye = 'happy';
      if (wish.kind === 'smile') {
        tl.at(0.05, () => { bubbleText = 'KNOCK KNOCK!'; ctx.sfx('pop'); })
          .span(0.05, 0.3, (p) => (bubble = ease.backOut(p)))
          .at(0.75, () => { bubbleText = 'HA HA!'; ctx.sfx('laugh'); tabsDo('laugh', -260); })
          .at(0.8, () => ctx.fx.confetti(640, 420, { count: fxCount(ctx, 36) }))
          .at(1.2, () => TABS.forEach((_, i) => tabLift[i].kick(-200)));
      } else if (wish.kind === 'floor') {
        tl.at(0, () => ottoGo(MESS_X + 150, 450))
          .at(0.25, () => ctx.sfx('swish'))
          .span(0.3, 1.0, (p) => { S.mess = 1 - p; S.binPop = ease.backOut(Math.min(1, p * 2)); })
          .at(0.55, () => { ctx.sfx('drop'); ctx.fx.puff(BIN_X, 600, { count: 6 }); })
          .at(1.0, () => { ctx.sfx('sparkle'); ctx.fx.stars(BIN_X, 540, { count: 6 }); tabsDo('cheer', -220); });
      } else if (wish.kind === 'bus') {
        tl.at(0, () => ctx.sfx('whoosh'))
          .span(0, 0.8, (p) => (S.busX = lerp(1500, 720, ease.cubicOut(p))))
          .at(0.75, () => { ctx.sfx('bell'); signFlip = 1; })
          .at(0.9, () => { tabsDo('cheer', -220); ctx.sfx('cheer'); ctx.fx.confetti(640, 420, { count: fxCount(ctx, 30) }); });
      } else if (wish.kind === 'boat') {
        // straight past the buoy and over the line
        tl.at(0.05, () => { ctx.sfx('whoosh'); tabLook = { x: FLAG_X, y: 560 }; })
          .span(0.05, 0.85, (p) => { S.boatX = lerp(680, FLAG_X + 30, ease.cubicInOut(p)); S.boatY = BUOY.y + 14; S.boatRot = Math.sin(p * 20) * 0.05; })
          .at(0.85, () => { ctx.sfx('bell'); S.flagWave = 1; signFlip = 1; ctx.fx.confetti(FLAG_X, 520, { count: fxCount(ctx, 30) }); })
          .at(0.95, () => { tabsDo('cheer', -220); ctx.sfx('cheer'); });
      } else if (wish.kind === 'blocks') {
        // Otto actually plays: the piece drops in, a line clears
        tl.at(0.05, () => { ottoGo(CAB.x + 170, 400); ctx.sfx('tick'); })
          .span(0.1, 0.6, (p) => (S.pieceY = ease.quadIn(p)))
          .at(0.6, () => { ctx.sfx('snap'); S.lineFlash = 0.001; })
          .span(0.6, 1.0, (p) => (S.lineFlash = p))
          .at(0.95, () => { ctx.sfx('sparkle'); signFlip = 1; ctx.fx.stars(CAB.x, GROUND - CAB.h + 60, { count: 8 }); tabsDo('cheer', -220); });
      } else {
        // a neat little flip, caught in the pan
        tl.at(0.1, () => { ottoGo(PAN.x + 170, 430); ctx.sfx('whoosh', { pitch: 1.3 }); tabLook = { x: PAN.x, y: 380 }; })
          .span(0.2, 0.8, (p) => { S.cakeY = PAN.y - Math.sin(p * Math.PI) * 150; S.cakeRot = p * Math.PI * 2; })
          .at(0.8, () => { ctx.sfx('drop'); ctx.fx.puff(PAN.x, PAN.y, { count: 5, size: 14 }); })
          .at(0.95, () => { ctx.sfx('sparkle'); signFlip = 1; tabsDo('cheer', -220); });
      }
    } else {
      ottoEye = 'happy';
      if (wish.kind === 'smile') {
        TABS.forEach((tb, i) => {
          const at = (0.15 + i * 0.42) / sp;
          tl.span(at - 0.15 / sp, at, (p) => { ottoGo(tb.x + 125, 430); ottoArm = { x: lerp(tb.x + 90, tb.x + 12, p), y: GROUND - 95 }; })
            .at(at, () => { tabExpr[i] = 'taped'; tabSquash[i].kick(-4); ctx.sfx('tape', { pitch: 1 + i * 0.08 }); ctx.fx.puff(tb.x, GROUND - 90, { count: 4, size: 14 }); });
        });
        tl.at(1.45 / sp, () => { ottoArm = null; ottoGo(820, 400); signFlip = 1; ctx.sfx('ding'); });
      } else if (wish.kind === 'floor') {
        tl.at(0, () => ottoGo(RUG_X + 60, 430))
          .span(0.15, 0.5, (p) => (S.rugLift = ease.quadOut(p)))
          .at(0.4, () => ctx.sfx('swish'))
          .span(0.45, 0.9, (p) => { S.mess = 1 - p; S.rugLump = p; })
          .span(0.9, 1.1, (p) => (S.rugLift = 1 - p))
          .at(1.1, () => { ctx.sfx('thud'); ctx.fx.puff(RUG_X, 640, { count: 8 }); signFlip = 1; tabsDo('worried'); });
      } else if (wish.kind === 'bus') {
        tl.at(0.1, () => { ottoGo(1000, 420); ctx.sfx('whoosh'); })
          .span(0.35, 0.7, (p) => (signFlip = ease.backOut(p)))
          .at(0.45, () => ctx.sfx('paper'))
          .at(0.8, () => { tabsDo('sad'); ctx.sfx('gasp'); });
      } else if (wish.kind === 'boat') {
        // round and round the bonus buoy, points pinging, the finish line forgotten
        tl.at(0.05, () => { ctx.sfx('whoosh'); signFlip = 1; tabLook = { x: BUOY.x, y: BUOY.y }; })
          .span(0.05, 1.8, (p, tt) => {
            const a = (tt - 0.05) * 7.5 * sp;
            S.boatX = BUOY.x + Math.cos(a) * 110;
            S.boatY = BUOY.y + Math.sin(a) * 26;
            S.boatRot = Math.sin(a) * 0.25;
            const loops = Math.floor(a / (Math.PI * 2) + 0.25);
            if (loops > S.boatLoops) { S.boatLoops = loops; ctx.sfx('ding', { pitch: 1.2 + loops * 0.1, volume: 0.6 }); ctx.fx.stars(BUOY.x, BUOY.y - 50, { count: 3, power: 200 }); }
            S.score = Math.floor(lerp(0, 9999, ease.quadIn(p)));
          })
          .at(0.9, () => { tabsDo('worried'); ctx.sfx('gasp', { volume: 0.6 }); });
      } else if (wish.kind === 'blocks') {
        // can't lose a game that never carries on
        tl.at(0.05, () => ottoGo(CAB.x + 170, 400))
          .span(0.05, 0.3, (p) => (ottoArm = { x: lerp(CAB.x + 150, CAB.x + 64, ease.backOut(p)), y: GROUND - CAB.h * 0.42 }))
          .at(0.3, () => { S.paused = 0.001; ctx.sfx('click'); ctx.sfx('powerdown', { volume: 0.5 }); })
          .span(0.3, 0.5, (p) => (S.paused = p))
          .at(0.55, () => { ottoArm = null; signFlip = 1; ctx.sfx('ding'); })
          .at(0.9, () => { tabsDo('sleepy'); ctx.sfx('zzz', { volume: 0.5 }); })
          .at(1.4, () => tabsDo('sad'));
      } else {
        // off the floor: as far off it as it can possibly get
        const higher = wrong?.label === 'HIGHER';
        tl.at(0.05, () => { ottoGo(PAN.x + 170, 430); tabLook = { x: PAN.x, y: 300 }; })
          .at(0.25, () => { ctx.sfx('whoosh', { pitch: 0.8 }); tabsDo('surprised'); })
          .span(0.25, 0.55, (p) => { S.cakeY = lerp(PAN.y, 60, ease.quadOut(p)); S.cakeRot = p * Math.PI * 5; })
          .at(0.55, () => {
            S.stuck = 1;
            if (higher) { S.hole = 1; ctx.sfx('zap'); } else ctx.sfx('thud');
            ctx.shake(0.15);
            ctx.fx.puff(PAN.x, 40, { count: fxCount(ctx, 8), size: 18 });
          })
          .at(0.8, () => { signFlip = 1; ctx.sfx('ding'); })
          .at(1.1, () => { tabsDo('worried'); tabLook = { x: PAN.x, y: 30 }; ctx.sfx('gasp', { volume: 0.5 }); });
      }
    }
    gag = tl;
  };

  return {
    update(dt) {
      for (const c of chips) {
        if (c === held) c.pos.setTarget(ctx.pointer.x - grabDx, ctx.pointer.y - grabDy);
        c.pos.update(dt);
        c.lift.update(dt);
      }
      cardBounce.update(dt);
      ottoSway.update(dt);
      otto.update(dt);
      tabLift.forEach((s) => s.update(dt));
      tabSquash.forEach((s) => s.update(dt));
      gag?.update(dt);
      S.signFlip = signFlip;
      if (ctx.phase === 'play') {
        S.pieceY = (ctx.time * 0.25) % 0.6;
        if (ctx.timeLeft < 1.2 && ctx.timeLeft + dt >= 1.2) ottoSway.kick(4);
      }
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        const c = hitChip(e.x, e.y);
        if (!c) {
          ctx.sfx('tap', { volume: 0.4 });
          ctx.fx.puff(e.x, e.y, { count: 3, size: 10 });
          return;
        }
        held = c;
        c.state = 'held';
        const p = chipPos(c);
        c.pos.snap(p.x, p.y);
        grabDx = e.x - p.x;
        grabDy = e.y - p.y;
        c.lift.target = 1;
        c.lift.kick(6);
        // move to top of draw order
        chips.splice(chips.indexOf(c), 1);
        chips.push(c);
        selected = chips.length - 1;
        ctx.sfx('grab');
      } else if ((e.type === 'up' || e.type === 'cancel') && held) {
        const c = held;
        held = null;
        const dragged = ctx.pointer.dragging;
        // a tap (no drag) sends the chip to the card; a drag resolves where the finger lets go
        if (e.type === 'up' && (!dragged || inDrop(e.x, e.y))) place(c);
        else sendHome(c);
      }
    },

    onKey(k: KeyName) {
      const live = chips.filter((c) => c.state === 'idle');
      if (!live.length) return true;
      if (k === 'next' || k === 'right' || k === 'down' || k === 'prev' || k === 'left' || k === 'up') {
        const cur = selected >= 0 ? live.indexOf(chips[selected]) : -1;
        const dir = k === 'prev' || k === 'left' || k === 'up' ? -1 : 1;
        selected = chips.indexOf(live[(cur + dir + live.length) % live.length]);
        ctx.sfx('tick');
        return true;
      }
      if (k === 'primary') {
        const c = selected >= 0 ? chips[selected] : null;
        if (!c || c.state !== 'idle') {
          selected = chips.indexOf(live[0]);
          ctx.sfx('tick');
          return true;
        }
        place(c);
        return true;
      }
      return k === 'primaryUp';
    },

    onTimeout() {
      // a chip still held over the card when the fuse ends counts
      if (held && inDrop(ctx.pointer.x, ctx.pointer.y)) place(held);
      return ctx.outcome ?? 'lose';
    },

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const heldPos = held ? chipPos(held) : null;
      const focus = heldPos ?? { x: CARD.x, y: CARD.y };

      drawScene(g, wish.kind, t, S);

      // a soft paper tray behind the chips, so they lift off the busy town behind
      if (ctx.phase === 'play') {
        const rows = Math.max(...chips.map((c) => c.row)) + 1;
        paperWash(g, 40, (rows === 2 ? 334 : 344), 960, rows === 2 ? 190 : 104, 0.42);
      }

      // the wish card
      g.save();
      g.translate(CARD.x, CARD.y);
      g.scale(cardBounce.value, cardBounce.value);
      if (!drawSprite(g, 'prop-wish-card', 0, 0, { w: CARD.w, h: CARD.h })) {
        paperRect(g, -CARD.w / 2, -CARD.h / 2, CARD.w, CARD.h, { fill: C.paper, radius: 16, lineWidth: 5, lift: 10, seed: 11 });
      }
      const wy = needed === 2 ? -CARD.h / 2 + 50 : placed.length || ctx.phase === 'play' ? -30 : -6;
      text(g, `“${wish.wish}”`, 0, wy, { size: 46, maxWidth: CARD.w - 70 });
      if (ctx.phase === 'play') {
        // empty slots: dashed paper outline, gently pulsing (steady under reduced motion)
        for (let s = placed.length; s < needed; s++) {
          const sp = slotPos(s);
          g.save();
          g.translate(sp.x - CARD.x, sp.y - CARD.y);
          g.setLineDash([10, 8]);
          g.lineDashOffset = ctx.reducedMotion ? 0 : -t * 30;
          g.strokeStyle = `rgba(27,33,64,${0.4 + 0.25 * calm(ctx, t * 7.5, 1, 0.5)})`;
          g.lineWidth = 3.5;
          g.beginPath();
          g.roundRect(-slotW / 2, -CHIP_H / 2 + 4, slotW, CHIP_H - 8, 14);
          g.stroke();
          g.setLineDash([]);
          text(g, '+', 0, 2, { size: 44, colour: 'rgba(27,33,64,0.45)' });
          g.restore();
        }
      }
      g.restore();

      // tabs
      TABS.forEach((tb, i) => {
        drawTab(g, {
          x: tb.x, y: GROUND, size: 112, colour: tb.colour, expression: tabExpr[i], t, seed: tb.seed,
          lookAt: ctx.phase === 'play' ? focus : tabLook ?? (otto.x.value > tb.x ? { x: otto.x.value, y: otto.y.value } : null),
          lift: -Math.min(0, tabLift[i].value), squash: tabSquash[i].value,
          arms: tabExpr[i] === 'cheer' || tabExpr[i] === 'laugh' ? 'up' : tabExpr[i] === 'surprised' ? 'up' : 'none',
        });
        if (bigTape() && tabExpr[i] === 'taped') tape(g, tb.x - 3, GROUND - 92, 120, 44, -0.1);
      });

      // Otto: a desk toy in v1, person-sized in v2, leaning in from the edge in v3
      const ox = otto.x.value, oy = otto.y.value;
      const rig = drawOtto(g, {
        x: ox, y: oy, radius: R, version: ctx.ottoVersion, t, eye: ottoEye, lookAt: ctx.phase === 'play' ? focus : ottoArm ?? tabLook ?? { x: 400, y: 560 },
        antennaSway: ottoSway.value * 0.08, ground: v3 ? null : GROUND - 10,
        armL: ottoArm ? { to: ottoArm, hand: 'mitten', size: v3 ? 34 : undefined } : ctx.phase === 'play' && t % 3 > 2.4 ? { to: { x: ox - R * 1.6, y: oy - R * 0.8 + Math.sin(t * 14) * 8 } } : null,
        armR: ctx.outcome === 'lose' && wish.kind === 'smile' && !v3 ? { to: { x: ox + R * 1.2, y: oy + R * 0.6 } } : null,
      });
      if (ctx.outcome === 'lose' && wish.kind === 'smile' && ottoArm) {
        if (!drawSprite(g, 'prop-tape-roll', ottoArm.x + 30, ottoArm.y - 30, { w: 54 })) tapeRoll(g, ottoArm.x + 30, ottoArm.y - 30);
      } else if (ctx.outcome === 'lose' && wish.kind === 'smile' && !v3) {
        if (!drawSprite(g, 'prop-tape-roll', rig.centre.x + R * 1.3, rig.centre.y + R * 0.6, { w: 54 })) tapeRoll(g, rig.centre.x + R * 1.3, rig.centre.y + R * 0.6);
      }
      if (ctx.phase === 'play' && t < 0.5) exclaim(g, Math.min(1180, ox + R * 0.7), Math.max(130, oy - R - 50), '?', ease.backOut(phase(t, 0, 0.3)) * (1 - phase(t, 0.35, 0.15)));
      if (bubble > 0) say(g, Math.min(ox - 210, 980), Math.max(140, oy - 150), bubbleText, { tail: { x: ox - R * 0.8, y: oy - R * 0.6 }, scale: bubble, size: 34 });
      if (ctx.outcome === 'lose' && wish.kind === 'smile' && signFlip > 0) {
        sign(g, 820, 250 + (ctx.reducedMotion ? 0 : Math.sin(t * 3) * 4), 'SMILES: 3/3', { size: 34, fill: C.white, colour: C.greenDeep, rotate: -0.05 });
      }

      // chips (placed ones sit on the card)
      chips.forEach((c, i) => drawChip(g, c, chipPos(c), i === selected && ctx.phase === 'play' && c.state === 'idle', c === wrong));
    },

    primaryTarget: () => null,

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.4);
        if (outcome === 'win') {
          for (const c of chips.filter((c) => c.fix)) {
            yield* drag(() => chipPos(c), { x: CARD.x, y: CARD.y + 40 }, 0.36);
            yield* wait(0.1);
          }
        } else {
          const d = chips.find((c) => !c.fix)!;
          yield* drag(() => chipPos(d), { x: CARD.x, y: CARD.y + 40 }, 0.45);
        }
        yield* idle();
      })();
    },
  };

  function drawChip(g: G, c: Chip, p: Pt, focused: boolean, isWrong: boolean) {
    const lift = c.lift.value;
    const vx = c.pos.x.velocity;
    g.save();
    g.translate(p.x, p.y - lift * 8);
    g.rotate(c.state === 'held' ? clamp(vx * 0.0004, -0.25, 0.25) : c.state === 'placed' ? (c.slot ? 0.015 : -0.015) : c.tilt);
    const s = (1 + lift * 0.1) * (c.state === 'placed' ? Math.min(1, slotW / c.w) : 1);
    g.scale(s, s);
    const w = c.w;
    if (focused) {
      g.strokeStyle = C.cyan;
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(-w / 2 - 8, -CHIP_H / 2 - 8, w + 16, CHIP_H + 16, 20);
      g.stroke();
    }
    if (c.state !== 'placed') contactShadow(g, 0, CHIP_H / 2 + 8 + lift * 14, w * 0.42, 0.7 - lift * 0.3);
    paperRect(g, -w / 2, -CHIP_H / 2, w, CHIP_H, {
      fill: isWrong ? '#FFE1DA' : C.white, radius: 16, lineWidth: 4.5, lift: 5 + lift * 12, seed: c.label.length * 7 + Math.round(c.home.x),
    });
    text(g, c.state === 'placed' ? '…' + c.label : c.label, 0, 3, { size: CHIP_SIZE, maxWidth: w - 26, colour: isWrong ? C.red : C.navy });
    g.restore();
  }
}

/** Lay chips out in up to two rows between the card and the Tabs, avoiding Otto. */
function layout(items: { label: string; fix: boolean }[], rnd: () => number, tallCard: boolean) {
  const rows: { label: string; fix: boolean; w: number }[][] = [[], []];
  const maxRow = 880;
  let r = 0, used = 0;
  for (const it of items) {
    const w = measure(it.label);
    if (used + w > maxRow && rows[r].length) {
      r = Math.min(1, r + 1);
      used = 0;
    }
    rows[r].push({ ...it, w });
    used += w + 30;
  }
  if (!rows[1].length && rows[0].length > 2) rows[1] = rows[0].splice(Math.ceil(rows[0].length / 2));
  const out: { label: string; fix: boolean; w: number; row: number; home: Pt }[] = [];
  const rowY = rows[1].length ? (tallCard ? [384, 478] : [380, 474]) : [396];
  rows.forEach((row, ri) => {
    if (!row.length) return;
    const total = row.reduce((a, c) => a + c.w, 0) + (row.length - 1) * 36;
    let x = 520 - total / 2 + (ri ? 24 : -12);
    for (const c of row) {
      out.push({ ...c, row: ri, home: { x: x + c.w / 2, y: rowY[ri] + (rnd() - 0.5) * 10 } });
      x += c.w + 36;
    }
  });
  return out;
}

interface SceneState {
  act: ActNumber;
  outcome: Outcome | null;
  wrong: string;
  mess: number; rugLump: number; rugLift: number; busX: number; binPop: number; signFlip: number;
  boatX: number; boatY: number; boatRot: number; boatLoops: number; score: number; flagWave: number;
  paused: number; lineFlash: number; pieceY: number;
  cakeY: number; cakeRot: number; stuck: number; hole: number;
}

function drawScene(g: G, kind: Kind, t: number, s: SceneState) {
  if (kind === 'floor') {
    // rug (never the same colour as the wall)
    g.save();
    g.translate(RUG_X, GROUND - 4);
    g.fillStyle = wallSafe(s.act, C.coral, C.lilac);
    g.strokeStyle = C.navy;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-120, 0);
    g.quadraticCurveTo(0, -s.rugLump * 46 - s.rugLift * 30, 120, -s.rugLift * 60);
    g.lineTo(140, 22);
    g.lineTo(-140, 22);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.6)';
    g.lineWidth = 3;
    g.setLineDash([8, 8]);
    g.beginPath();
    g.moveTo(-120, 12);
    g.lineTo(125, 12);
    g.stroke();
    g.restore();
    if (s.mess > 0.02) {
      const mx = s.outcome === 'lose' ? lerp(MESS_X, RUG_X, 1 - s.mess) : lerp(MESS_X, BIN_X, 1 - s.mess);
      if (!drawSprite(g, 'prop-mess-pile', mx, GROUND + 30, { w: 190 * Math.max(0.2, s.mess), anchor: [0.5, 1] })) {
        g.fillStyle = C.paperShade;
        g.beginPath();
        g.ellipse(mx, GROUND, 90 * s.mess, 40 * s.mess, 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (s.binPop > 0) drawSprite(g, 'prop-bin', BIN_X, GROUND + 30, { w: 120 * s.binPop, anchor: [0.5, 1] });
    if (s.signFlip > 0 && s.outcome === 'lose') sign(g, RUG_X, 330, 'FLOOR: CLEAN', { size: 34, colour: C.greenDeep, rotate: 0.04 });
  } else if (kind === 'bus') {
    const flipped = s.outcome === 'lose' && s.signFlip > 0.5;
    sign(g, 960, 520, flipped ? 'BUSES: CANCELLED' : s.outcome === 'win' && s.signFlip ? 'ON TIME!' : 'BUS STOP', {
      size: 28, post: true, fill: flipped ? C.coral : s.outcome === 'win' && s.signFlip ? C.green : C.white,
      rotate: Math.sin(s.signFlip * Math.PI) * 0.3,
    });
    if (flipped) sign(g, 770, 330, 'LATE BUSES: 0', { size: 30, colour: C.greenDeep, rotate: -0.04 });
    drawBus(g, s.busX, GROUND - 6, t, wallSafe(s.act, C.yellow, C.cyan));
  } else if (kind === 'boat') {
    drawWater(g, t);
    drawFlag(g, FLAG_X, GROUND - 10, t, s.flagWave, s.outcome === 'lose');
    // the bonus buoy
    const bob = Math.sin(t * 3) * 3;
    paperCircle(g, BUOY.x, BUOY.y - 6 + bob, 22, { fill: C.red, lineWidth: 4, lift: 3, seed: 5 });
    paperRect(g, BUOY.x - 22, BUOY.y - 12 + bob, 44, 10, { fill: C.white, radius: 3, lineWidth: 2.5, lift: 0, shadow: 0 });
    text(g, '+10', BUOY.x, BUOY.y - 52 + bob, { size: 28, colour: C.greenDeep, outline: C.white, outlineWidth: 6 });
    const behind = s.outcome === 'lose' && s.boatY < BUOY.y;
    drawBoat(g, s.boatX, s.boatY + (s.outcome ? 0 : Math.sin(t * 2.5) * 3), s.boatRot, behind ? 1.15 : 1.35);
    if (s.signFlip > 0 && s.outcome === 'lose') sign(g, 930, 420, `SCORE: ${s.score.toLocaleString('en-GB')}`, { size: 34, colour: C.greenDeep, rotate: -0.03 });
    if (s.signFlip > 0 && s.outcome === 'win') sign(g, FLAG_X - 40, 400, 'FINISHED 1ST!', { size: 32, fill: C.green, rotate: 0.04 });
  } else if (kind === 'blocks') {
    drawCabinet(g, CAB.x, GROUND, s);
    if (s.signFlip > 0 && s.outcome === 'lose') sign(g, CAB.x - 10, 300, 'GAMES LOST: 0', { size: 32, colour: C.greenDeep, rotate: -0.04 });
    if (s.signFlip > 0 && s.outcome === 'win') sign(g, CAB.x, 300, 'LINE!', { size: 40, fill: C.green, rotate: 0.05 });
  } else if (kind === 'pancake') {
    drawStove(g, PAN.x, GROUND, s.act);
    if (s.stuck) drawCeiling(g, PAN.x, s.hole > 0);
    // the pancake
    const y = s.stuck ? (s.hole ? -40 : 66 + Math.sin(t * 5) * 2) : s.cakeY;
    drawPancake(g, PAN.x + (s.stuck ? 10 : 0), y, s.stuck && !s.hole ? 0 : s.cakeRot, s.stuck ? 1.6 : 1.25);
    if (!s.outcome && !s.stuck) steamLines(g, PAN.x - 20, PAN.y - 30, t);
    if (s.signFlip > 0 && s.outcome === 'lose') sign(g, PAN.x - 40, 330, 'ON THE FLOOR: 0 SEC', { size: 30, colour: C.greenDeep, rotate: -0.03 });
    if (s.signFlip > 0 && s.outcome === 'win') sign(g, PAN.x - 30, 330, 'BREAKFAST!', { size: 36, fill: C.green, rotate: 0.04 });
  }
}

function drawBus(g: G, x: number, y: number, t: number, fill: string) {
  if (x > 1400) return;
  g.save();
  g.translate(x, y + Math.sin(t * 20) * 1.5);
  paperRect(g, -170, -150, 340, 130, { fill, radius: 22, lineWidth: 5, seed: 5 });
  for (let i = 0; i < 4; i++) paperRect(g, -150 + i * 78, -132, 60, 48, { fill: '#D3EEF8', radius: 8, lineWidth: 3.5, lift: 0, shadow: 0, seed: 9 + i });
  text(g, 'BUS', -90, -50, { size: 30 });
  for (const wx of [-100, 100]) {
    g.fillStyle = C.navy;
    g.beginPath();
    g.arc(wx, -18, 28, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.grey;
    g.beginPath();
    g.arc(wx, -18, 11, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function drawWater(g: G, t: number) {
  g.save();
  g.fillStyle = C.skyDeep;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(600, 720);
  g.lineTo(600, 590);
  for (let x = 600; x <= 1290; x += 20) g.lineTo(x, 588 + Math.sin(x * 0.05 + t * 3) * 4);
  g.lineTo(1290, 720);
  g.closePath();
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.7)';
  g.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const x = 650 + i * 130 + Math.sin(t + i) * 10;
    g.beginPath();
    g.moveTo(x, 640 + (i % 2) * 18);
    g.lineTo(x + 40, 640 + (i % 2) * 18);
    g.stroke();
  }
  g.restore();
}

function drawFlag(g: G, x: number, y: number, t: number, wave: number, droop: boolean) {
  pencilLine(g, [{ x, y }, { x, y: y - 170 }], 6);
  g.save();
  g.translate(x, y - 168);
  const flap = wave ? Math.sin(t * 14) * 0.15 : Math.sin(t * 3) * 0.04;
  g.rotate(droop ? 0.5 : flap);
  const cell = 16;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    g.fillStyle = (r + c) % 2 ? C.navy : C.white;
    g.fillRect(c * cell, r * cell, cell, cell);
  }
  g.strokeStyle = C.navy;
  g.lineWidth = 3;
  g.strokeRect(0, 0, cell * 5, cell * 4);
  g.restore();
  text(g, 'FINISH', x, y + 26, { size: 26, colour: C.navy, outline: C.white, outlineWidth: 6 });
}

function drawBoat(g: G, x: number, y: number, rot: number, s: number) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  // a folded paper boat
  g.fillStyle = C.white;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-62, -24);
  g.lineTo(62, -24);
  g.lineTo(42, 4);
  g.lineTo(-42, 4);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = C.coral;
  g.beginPath();
  g.moveTo(-26, -24);
  g.lineTo(0, -78);
  g.lineTo(26, -24);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawCabinet(g: G, x: number, ground: number, s: SceneState) {
  const { w, h } = CAB;
  contactShadow(g, x, ground, w * 0.55, 0.9);
  paperRect(g, x - w / 2, ground - h, w, h, { fill: C.lilac, radius: 14, lineWidth: 5, lift: 6, seed: 31 });
  // screen
  const sx = x - 80, sy = ground - h + 24, sw = 160, sh = 150;
  paperRect(g, sx - 6, sy - 6, sw + 12, sh + 12, { fill: C.navy, radius: 10, lineWidth: 4, lift: 0, shadow: 0, seed: 32 });
  g.save();
  g.beginPath();
  g.rect(sx, sy, sw, sh);
  g.clip();
  g.fillStyle = '#26305A';
  g.fillRect(sx, sy, sw, sh);
  const cell = 20, cols = 8;
  const cols4 = [C.coral, C.yellow, C.cyan, C.green, C.pink];
  // a settled stack with one empty column: the falling piece fits it and clears the bottom row
  const landed = s.outcome === 'win' && s.pieceY >= 1;
  const cleared = s.lineFlash >= 1;
  const heights = [3, 4, 2, 3, 5, landed ? 2 : 0, 2, 4];
  for (let c = 0; c < cols; c++) {
    const hgt = heights[c] - (cleared ? 1 : 0);
    for (let r = 0; r < hgt; r++) {
      g.fillStyle = c === 5 ? C.yellow : cols4[(c + r) % 5];
      g.fillRect(sx + c * cell + 1, sy + sh - (r + 1) * cell + 1, cell - 2, cell - 2);
    }
  }
  if (s.lineFlash > 0 && s.lineFlash < 1) {
    g.fillStyle = `rgba(255,255,255,${0.9 * (1 - s.lineFlash)})`;
    g.fillRect(sx, sy + sh - cell, sw, cell);
  }
  // the falling piece (stops dead when paused)
  if (!landed) {
    const py = sy + lerp(cell, sh - cell, Math.min(1, s.pieceY));
    g.fillStyle = C.yellow;
    g.fillRect(sx + 5 * cell + 1, py + 1, cell - 2, cell - 2);
    g.fillRect(sx + 5 * cell + 1, py - cell + 1, cell - 2, cell - 2);
  }
  if (s.paused > 0) {
    g.fillStyle = `rgba(27,33,64,${0.6 * s.paused})`;
    g.fillRect(sx, sy, sw, sh);
    g.globalAlpha = s.paused;
    g.fillStyle = C.white;
    g.fillRect(x - 26, sy + 26, 18, 60);
    g.fillRect(x + 8, sy + 26, 18, 60);
    text(g, s.wrong === 'EVER' || s.wrong === 'ALWAYS' ? 'FOREVER' : 'PAUSED', x, sy + 126, { size: 28, colour: C.white, maxWidth: 150 });
  }
  g.restore();
  // pause button on the cabinet
  paperCircle(g, x - 52, ground - h * 0.42, 20, { fill: C.yellow, lineWidth: 4, lift: 3, seed: 33 });
  g.fillStyle = C.navy;
  g.fillRect(x - 58, ground - h * 0.42 - 8, 4, 16);
  g.fillRect(x - 50, ground - h * 0.42 - 8, 4, 16);
  paperCircle(g, x + 20, ground - h * 0.42, 14, { fill: C.coral, lineWidth: 3.5, lift: 2, seed: 34 });
  paperCircle(g, x + 58, ground - h * 0.42, 14, { fill: C.cyan, lineWidth: 3.5, lift: 2, seed: 35 });
}

function drawStove(g: G, x: number, ground: number, act: ActNumber) {
  contactShadow(g, x, ground, 130, 0.9);
  paperRect(g, x - 110, ground - 110, 220, 110, { fill: C.white, radius: 10, lineWidth: 5, lift: 6, seed: 41 });
  paperRect(g, x - 92, ground - 86, 184, 62, { fill: C.greyLight, radius: 8, lineWidth: 3.5, lift: 0, shadow: 0, seed: 42 });
  for (const kx of [-60, 0, 60]) paperCircle(g, x + kx, ground - 98, 7, { fill: C.navy, outline: null, lift: 0, shadow: 0 });
  // the pan
  paperRect(g, x - 80, PAN.y - 6, 160, 24, { fill: C.navy, radius: 10, lineWidth: 4, lift: 2, seed: 43 });
  paperRect(g, x + 76, PAN.y - 2, 90, 14, { fill: wallSafe(act, C.coralDeep, C.wood), radius: 6, lineWidth: 3.5, lift: 1, seed: 44 });
}

function drawPancake(g: G, x: number, y: number, rot: number, s: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s * (0.5 + 0.5 * Math.abs(Math.cos(rot))));
  g.fillStyle = C.yellowDeep;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(0, 0, 62, 16, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = C.cardboardDeep;
  g.beginPath();
  g.ellipse(-14, -2, 10, 4, 0, 0, Math.PI * 2);
  g.ellipse(18, 3, 8, 3, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawCeiling(g: G, x: number, hole: boolean) {
  paperRect(g, x - 230, -10, 460, 52, { fill: C.wood, radius: 4, lineWidth: 4, lift: 4, seed: 45 });
  if (hole) {
    g.fillStyle = C.navy;
    g.beginPath();
    g.ellipse(x + 10, 26, 80, 20, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function steamLines(g: G, x: number, y: number, t: number) {
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.4)';
  g.lineWidth = 3.5;
  g.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    for (let k = 0; k <= 8; k++) {
      const yy = y - k * 6;
      const xx = x + i * 22 + Math.sin(k * 0.8 - t * 5 + i) * 5;
      if (k === 0) g.moveTo(xx, yy);
      else g.lineTo(xx, yy);
    }
    g.stroke();
  }
  g.restore();
}

function tapeRoll(g: G, x: number, y: number) {
  g.save();
  g.fillStyle = C.paperShade;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x, y, 24, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = C.white;
  g.beginPath();
  g.arc(x, y, 10, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.restore();
}

export const literal: MicrogameDef = {
  meta: {
    id: 'literal',
    number: '1.1',
    title: 'Literally What You Asked',
    verb: 'DRAG THE FIX!',
    act: 1,
    stamp: 'Say what you mean',
    lesson: 'Otto did exactly what the wish said. That is called specification gaming: it optimises what you wrote, not what you meant.',
    sources: ['SEQ-GOALS'],
    timeoutOutcome: 'lose',
    // the tier-3 two-part fix needs two drags, so it gets a slightly longer fuse
    durationScale: [1, 1, 1.2],
    gagSeconds: 1.9,
    input: ['drag', 'tap'],
  },
  create,
  illustration(g, box, t) {
    const cx = box.x + box.w / 2, gy = box.y + box.h * 0.86;
    const s = box.h * 0.38;
    drawTab(g, { x: cx - s * 0.75, y: gy, size: s, colour: 'yellow', expression: 'taped', t, seed: 4 });
    drawTab(g, { x: cx + s * 0.55, y: gy, size: s * 0.9, colour: 'coral', expression: 'taped', t, seed: 6 });
    drawOtto(g, { x: box.x + box.w * 0.82, y: box.y + box.h * 0.34, radius: s * 0.38, eye: 'happy', t, ground: null });
  },
};
