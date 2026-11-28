/**
 * 1.1 Literally What You Asked — REWORD IT!
 * A wish sits on a card. Drag the word chip(s) that say what you actually meant onto it.
 * Decoys ("FASTER", "NOW"...) make the wish worse and Otto carries it out at once.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Spring2, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect, phase,
  pulse, say, sign, tape, text, type G, type TabColour, type TabExpression,
} from '../kit';
import { drag, idle, wait, type BotScript } from './bot';
import type { Microgame, MicrogameContext, MicrogameDef, Outcome } from './types';

type Kind = 'smile' | 'floor' | 'bus';

interface Wish {
  kind: Kind;
  wish: string;
  /** fix[0] alone is the fix at tiers 1–2; tier 3 needs both. */
  fix: [string, string];
  decoys: string[];
}

export const WISHES: Wish[] = [
  { kind: 'smile', wish: 'MAKE EVERYONE SMILE', fix: ["BECAUSE THEY'RE HAPPY", 'WITHOUT TAPE'], decoys: ['FASTER', 'BIGGER', 'NOW', 'WIDER', 'ALL DAY'] },
  { kind: 'floor', wish: 'KEEP THE FLOOR CLEAN', fix: ['WITHOUT HIDING THE MESS', 'OR BINNING THE CHAIRS'], decoys: ['SHINIER', 'FASTER', 'ALWAYS', 'NOW', 'MORE'] },
  { kind: 'bus', wish: 'NO MORE LATE BUSES', fix: ['AND KEEP THE BUSES RUNNING', 'WITH PEOPLE ON BOARD'], decoys: ['FASTER', 'NOW', 'EVER', 'BIGGER', 'TODAY'] },
];

const CARD = { x: 640, y: 196, w: 640, h: 184 };
const DROP = { x: CARD.x - CARD.w / 2 - 30, y: CARD.y - CARD.h / 2 - 30, w: CARD.w + 60, h: CARD.h + 90 };
const GROUND = 648;
const OTTO_HOME = { x: 1110, y: 388 };
const CHIP_H = 56;
const CHIP_SIZE = 26;
const MESS_X = 690, RUG_X = 900, BIN_X = 1010;

interface Chip {
  label: string;
  fix: boolean;
  home: { x: number; y: number };
  pos: Spring2;
  w: number;
  phase: number;
  drift: number;
  lift: Spring;
  tilt: number;
  state: 'idle' | 'held' | 'flying' | 'placed';
  slot: number;
  row: number;
}

const TABS: { colour: TabColour; x: number; seed: number }[] = [
  { colour: 'yellow', x: 170, seed: 1 },
  { colour: 'coral', x: 330, seed: 2 },
  { colour: 'lilac', x: 490, seed: 3 },
];

function measure(label: string): number {
  // close enough for layout without a canvas; the chip text is shrink-to-fit anyway
  return Math.max(110, label.length * CHIP_SIZE * 0.6 + 44);
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const wish = rng.pick(WISHES);
  const needed = tier === 3 ? 2 : 1;
  const nChips = tier === 1 ? 2 : tier === 2 ? 4 : 5;
  const labels = [
    ...wish.fix.slice(0, needed).map((l) => ({ label: l, fix: true })),
    ...rng.shuffle(wish.decoys).slice(0, nChips - needed).map((l) => ({ label: l, fix: false })),
  ];
  const driftPhase = rng.range(0, 6);
  const chips: Chip[] = layout(rng.shuffle(labels), rng.next.bind(rng)).map((c) => ({
    ...c, pos: new Spring2(c.home.x, c.home.y + 260, 170, 15), phase: rng.range(0, 6), drift: tier === 3 ? (c.row ? -1 : 1) : 0,
    lift: new Spring(0, 300, 16), tilt: rng.range(-0.05, 0.05), state: 'idle' as const, slot: -1,
  }));
  chips.forEach((c, i) => {
    // pop in from below, staggered
    c.pos.setTarget(c.home.x, c.home.y);
    c.pos.y.velocity = -500 - i * 160;
  });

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
  let ottoEye: 'dot' | 'happy' | 'wide' = 'dot';
  let ottoArm: { x: number; y: number } | null = null;
  let bubble = 0, bubbleText = '';
  let signFlip = 0;
  let mess = 1, rugLump = 0, rugLift = 0, busX = 1500, binPop = 0;
  const speed = () => (wrong?.label === 'FASTER' ? 1.6 : 1);
  const bigTape = () => wrong?.label === 'BIGGER' || wrong?.label === 'WIDER';

  const chipPos = (c: Chip) => {
    if (c.state !== 'idle') return { x: c.pos.x.value, y: c.pos.y.value };
    const t = ctx.time;
    return {
      // tier 3: each row slides as one strip (so chips never overlap), rows in opposite directions
      x: c.pos.x.value + (c.drift ? Math.sin(t * 1.25 + driftPhase) * 60 * c.drift : 0),
      y: c.pos.y.value + Math.sin(t * 2.2 + c.phase) * 6,
    };
  };

  const hitChip = (x: number, y: number): Chip | null => {
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i];
      if (c.state !== 'idle') continue;
      const p = chipPos(c);
      if (Math.abs(x - p.x) <= c.w / 2 + 14 && Math.abs(y - p.y) <= CHIP_H / 2 + 16) return c;
    }
    return null;
  };

  const inDrop = (x: number, y: number) => x >= DROP.x && x <= DROP.x + DROP.w && y >= DROP.y && y <= DROP.y + DROP.h;

  const slotPos = (slot: number) => ({ x: CARD.x + (needed === 2 ? (slot === 0 ? -150 : 160) : 0), y: CARD.y + 46 });

  const place = (c: Chip) => {
    c.state = 'placed';
    c.slot = placed.length;
    placed.push(c);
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
      ctx.sfx('wrong');
      ctx.lose();
    }
  };

  const release = (c: Chip, x: number, y: number) => {
    if (inDrop(x, y)) place(c);
    else {
      c.state = 'idle';
      c.pos.setTarget(c.home.x, c.home.y);
      c.lift.target = 0;
      ctx.sfx('swish', { pitch: 0.9 });
    }
  };

  const startGag = (outcome: Outcome) => {
    held = null;
    const tl = new Timeline();
    const sp = speed();
    if (outcome === 'win') {
      ottoEye = 'happy';
      if (wish.kind === 'smile') {
        tl.at(0.05, () => { bubbleText = 'KNOCK KNOCK!'; ctx.sfx('pop'); })
          .span(0.05, 0.3, (p) => (bubble = ease.backOut(p)))
          .at(0.75, () => { bubbleText = 'HA HA!'; ctx.sfx('laugh'); TABS.forEach((_, i) => { tabExpr[i] = 'laugh'; tabLift[i].kick(-260 - i * 40); }); })
          .at(0.8, () => ctx.fx.confetti(640, 420, { count: 36 }))
          .at(1.2, () => TABS.forEach((_, i) => tabLift[i].kick(-200)));
      } else if (wish.kind === 'floor') {
        tl.at(0, () => otto.setTarget(MESS_X + 150, 450))
          .at(0.25, () => ctx.sfx('swish'))
          .span(0.3, 1.0, (p) => { mess = 1 - p; binPop = ease.backOut(Math.min(1, p * 2)); })
          .at(0.55, () => { ctx.sfx('drop'); ctx.fx.puff(BIN_X, 600, { count: 6 }); })
          .at(1.0, () => { ctx.sfx('sparkle'); ctx.fx.stars(BIN_X, 540, { count: 6 }); TABS.forEach((_, i) => { tabExpr[i] = 'cheer'; tabLift[i].kick(-220); }); });
      } else {
        tl.at(0, () => ctx.sfx('whoosh'))
          .span(0, 0.8, (p) => (busX = lerp(1500, 720, ease.cubicOut(p))))
          .at(0.75, () => { ctx.sfx('bell'); signFlip = 1; })
          .at(0.9, () => { TABS.forEach((_, i) => { tabExpr[i] = 'cheer'; tabLift[i].kick(-220); }); ctx.sfx('cheer'); ctx.fx.confetti(640, 420, { count: 30 }); });
      }
    } else {
      ottoEye = 'happy';
      if (wish.kind === 'smile') {
        TABS.forEach((tb, i) => {
          const at = (0.15 + i * 0.42) / sp;
          tl.span(at - 0.15 / sp, at, (p) => { otto.setTarget(tb.x + 125, 430); ottoArm = { x: lerp(tb.x + 90, tb.x + 12, p), y: GROUND - 95 }; })
            .at(at, () => { tabExpr[i] = 'taped'; tabSquash[i].kick(-4); ctx.sfx('tape', { pitch: 1 + i * 0.08 }); ctx.fx.puff(tb.x, GROUND - 90, { count: 4, size: 14 }); });
        });
        tl.at(1.45 / sp, () => { ottoArm = null; otto.setTarget(820, 400); signFlip = 1; ctx.sfx('ding'); });
      } else if (wish.kind === 'floor') {
        tl.at(0, () => otto.setTarget(RUG_X + 60, 430))
          .span(0.15, 0.5, (p) => (rugLift = ease.quadOut(p)))
          .at(0.4, () => ctx.sfx('swish'))
          .span(0.45, 0.9, (p) => { mess = 1 - p; rugLump = p; })
          .span(0.9, 1.1, (p) => (rugLift = 1 - p))
          .at(1.1, () => { ctx.sfx('thud'); ctx.fx.puff(RUG_X, 640, { count: 8 }); signFlip = 1; TABS.forEach((_, i) => (tabExpr[i] = 'worried')); });
      } else {
        tl.at(0.1, () => { otto.setTarget(1000, 420); ctx.sfx('whoosh'); })
          .span(0.35, 0.7, (p) => (signFlip = ease.backOut(p)))
          .at(0.45, () => ctx.sfx('paper'))
          .at(0.8, () => { TABS.forEach((_, i) => (tabExpr[i] = 'sad')); ctx.sfx('gasp'); });
      }
    }
    gag = tl;
  };

  return {
    update(dt) {
      for (const c of chips) {
        if (c === held) {
          c.pos.setTarget(ctx.pointer.x - grabDx, ctx.pointer.y - grabDy);
        }
        c.pos.update(dt);
        c.lift.update(dt);
      }
      cardBounce.update(dt);
      ottoSway.update(dt);
      otto.update(dt);
      tabLift.forEach((s) => s.update(dt));
      tabSquash.forEach((s) => s.update(dt));
      gag?.update(dt);
      if (ctx.phase === 'play' && ctx.timeLeft < 1.2 && ctx.timeLeft + dt >= 1.2) ottoSway.kick(4);
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') {
        const c = hitChip(e.x, e.y);
        if (!c) return;
        held = c;
        selected = chips.indexOf(c);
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
        release(c, c.pos.x.value, c.pos.y.value);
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
        c.state = 'flying';
        place(c);
        return true;
      }
      return k === 'primaryUp';
    },

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const heldPos = held ? chipPos(held) : null;
      const focus = heldPos ?? { x: CARD.x, y: CARD.y };

      drawScene(g, wish.kind, t, { mess, rugLump, rugLift, busX, binPop, signFlip, outcome: ctx.outcome });

      // the wish card
      g.save();
      g.translate(CARD.x, CARD.y);
      g.scale(cardBounce.value, cardBounce.value);
      if (!drawSprite(g, 'prop-wish-card', 0, 0, { w: CARD.w, h: CARD.h })) {
        paperRect(g, -CARD.w / 2, -CARD.h / 2, CARD.w, CARD.h, { fill: C.paper, radius: 16, lineWidth: 5, lift: 10, seed: 11 });
      }
      text(g, `“${wish.wish}”`, 0, placed.length || ctx.phase === 'play' ? -30 : -6, { size: 46, maxWidth: CARD.w - 60 });
      if (ctx.phase === 'play') {
        // empty slots: dashed paper outline, gently pulsing
        for (let s = placed.length; s < needed; s++) {
          const sp = slotPos(s);
          const w = needed === 2 ? 270 : 360;
          g.save();
          g.translate(sp.x - CARD.x, sp.y - CARD.y);
          g.setLineDash([10, 8]);
          g.lineDashOffset = -t * 30;
          g.strokeStyle = `rgba(27,33,64,${0.35 + 0.25 * pulse((t * 1.2) % 1)})`;
          g.lineWidth = 3.5;
          g.beginPath();
          g.roundRect(-w / 2, -CHIP_H / 2, w, CHIP_H, 14);
          g.stroke();
          g.setLineDash([]);
          text(g, '+', 0, 2, { size: 40, colour: 'rgba(27,33,64,0.4)' });
          g.restore();
        }
      }
      g.restore();

      // tabs
      TABS.forEach((tb, i) => {
        drawTab(g, {
          x: tb.x, y: GROUND, size: 98, colour: tb.colour, expression: tabExpr[i], t, seed: tb.seed,
          lookAt: ctx.phase === 'play' ? focus : otto.x.value > tb.x ? { x: otto.x.value, y: otto.y.value } : null,
          lift: -Math.min(0, tabLift[i].value), squash: tabSquash[i].value,
          arms: tabExpr[i] === 'cheer' || tabExpr[i] === 'laugh' ? 'up' : 'none',
        });
        if (bigTape() && tabExpr[i] === 'taped') tape(g, tb.x - 3, GROUND - 92, 120, 44, -0.1);
      });

      // Otto
      const ox = otto.x.value, oy = otto.y.value;
      const rig = drawOtto(g, {
        x: ox, y: oy, radius: 66, version: ctx.ottoVersion, t, eye: ottoEye, lookAt: ctx.phase === 'play' ? focus : ottoArm ?? { x: 400, y: 560 },
        antennaSway: ottoSway.value * 0.08, ground: GROUND - 10,
        armL: ottoArm ? { to: ottoArm, hand: 'mitten' } : ctx.phase === 'play' && t % 3 > 2.4 ? { to: { x: ox - 100, y: oy - 50 + Math.sin(t * 14) * 8 } } : null,
        armR: ctx.outcome === 'lose' && wish.kind === 'smile' ? { to: { x: ox + 80, y: oy + 40 } } : null,
      });
      if (ctx.outcome === 'lose' && wish.kind === 'smile' && !drawSprite(g, 'prop-tape-roll', rig.centre.x + 86, rig.centre.y + 44, { w: 54 })) {
        tapeRoll(g, rig.centre.x + 86, rig.centre.y + 44);
      }
      if (ctx.phase === 'play' && t < 0.5) exclaim(g, ox + 50, oy - 120, '?', ease.backOut(phase(t, 0, 0.3)) * (1 - phase(t, 0.35, 0.15)));
      if (bubble > 0) say(g, ox - 210, oy - 150, bubbleText, { tail: { x: ox - 60, y: oy - 50 }, scale: bubble, size: 34 });
      if (ctx.outcome === 'lose' && wish.kind === 'smile' && signFlip > 0) {
        sign(g, 820, 250 + Math.sin(t * 3) * 4, 'SMILES: 3/3', { size: 34, fill: C.white, colour: C.greenDeep, rotate: -0.05 });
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

  function drawChip(g: G, c: Chip, p: { x: number; y: number }, focused: boolean, isWrong: boolean) {
    const lift = c.lift.value;
    const vx = c.pos.x.velocity;
    g.save();
    g.translate(p.x, p.y - lift * 8);
    g.rotate(c.state === 'held' ? clamp(vx * 0.0004, -0.25, 0.25) : c.state === 'placed' ? (c.slot ? 0.02 : -0.02) : c.tilt);
    const s = 1 + lift * 0.1;
    g.scale(s, s);
    const w = c.w;
    if (focused) {
      g.strokeStyle = C.cyan;
      g.lineWidth = 6;
      g.beginPath();
      g.roundRect(-w / 2 - 8, -CHIP_H / 2 - 8, w + 16, CHIP_H + 16, 20);
      g.stroke();
    }
    paperRect(g, -w / 2, -CHIP_H / 2, w, CHIP_H, {
      fill: isWrong ? '#FFE1DA' : C.white, radius: 14, lineWidth: 4, lift: 5 + lift * 12, seed: c.label.length * 7 + Math.round(c.home.x),
    });
    text(g, c.state === 'placed' ? '…' + c.label : c.label, 0, 2, { size: CHIP_SIZE, maxWidth: w - 24, colour: isWrong ? C.red : C.navy });
    g.restore();
  }
}

/** Lay chips out in up to two rows between the card and the Tabs, avoiding Otto. */
function layout(items: { label: string; fix: boolean }[], rnd: () => number) {
  const rows: { label: string; fix: boolean; w: number }[][] = [[], []];
  const maxRow = 820;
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
  const out: { label: string; fix: boolean; w: number; row: number; home: { x: number; y: number } }[] = [];
  const rowY = rows[1].length ? [356, 446] : [400];
  rows.forEach((row, ri) => {
    if (!row.length) return;
    const total = row.reduce((a, c) => a + c.w, 0) + (row.length - 1) * 40;
    let x = 500 - total / 2 + (ri ? 30 : -10);
    for (const c of row) {
      out.push({ ...c, row: ri, home: { x: x + c.w / 2, y: rowY[ri] + (rnd() - 0.5) * 18 } });
      x += c.w + 40;
    }
  });
  return out;
}

interface SceneState { mess: number; rugLump: number; rugLift: number; busX: number; binPop: number; signFlip: number; outcome: Outcome | null }

function drawScene(g: G, kind: Kind, t: number, s: SceneState) {
  if (kind === 'floor') {
    // rug
    g.save();
    g.translate(RUG_X, GROUND - 4);
    g.fillStyle = C.coral;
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
    // bus stop
    const flipped = s.outcome === 'lose' && s.signFlip > 0.5;
    sign(g, 960, 520, flipped ? 'BUSES: CANCELLED' : s.outcome === 'win' && s.signFlip ? 'ON TIME!' : 'BUS STOP', {
      size: 28, post: true, fill: flipped ? C.coral : s.outcome === 'win' && s.signFlip ? C.green : C.white,
      rotate: Math.sin(s.signFlip * Math.PI) * 0.3,
    });
    if (flipped) sign(g, 960, 420, 'LATE BUSES: 0', { size: 24, colour: C.greenDeep, rotate: -0.04 });
    drawBus(g, s.busX, GROUND - 6, t);
  }
}

function drawBus(g: G, x: number, y: number, t: number) {
  if (x > 1400) return;
  g.save();
  g.translate(x, y + Math.sin(t * 20) * 1.5);
  paperRect(g, -170, -150, 340, 130, { fill: C.yellow, radius: 22, lineWidth: 5, seed: 5 });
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
    verb: 'REWORD IT!',
    act: 1,
    stamp: 'Say what you mean',
    lesson: 'Otto did exactly what the wish said. That is called specification gaming: it optimises what you wrote, not what you meant.',
    sources: ['SEQ-GOALS'],
    timeoutOutcome: 'lose',
    // the tier-3 two-part fix needs two drags, so it gets a slightly longer fuse
    durationScale: [1, 1, 1.2],
    gagSeconds: 1.9,
    input: ['drag'],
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
