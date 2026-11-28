/**
 * 2.3 Swiss Cheese — TURN A SLICE!
 * Round slices of cheese stand in a row between the Oops ball and a tower of teacups. Each slice
 * is a safeguard with holes in it. The ball's lane (a red dashed line) runs straight through
 * every slice. On each slice, the spot where the lane passes is marked: an open red ring means
 * that slice's hole is lined up with the lane, a solid green tick means the slice blocks it.
 * Dashed ghost holes show where the holes go if you tap that slice. Tap a slice to turn it.
 * When no lane gets through, the ball launches and bonks off the cheese. If a lane is still
 * open when the fuse ends, it rolls straight through into the teacups.
 *
 * Tier 1: one lane, three half-turn slices; any turn closes it.
 * Tier 2: two lanes, three half-turn slices, one of them holey on both lanes (turning it does
 *         nothing): find a slice that actually blocks.
 * Tier 3: two lanes, four slices that turn a third at a time; two turns (one on a short fuse).
 *
 * Geometry: each slice is a disc seen at an angle with hole spots on a ring every 60°. The
 * lanes pierce every slice at the top (spot 0) and bottom (spot 3) of that ring.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawSprite, drawTab, ease, exclaim, lerp, paperEllipse, paperRect, phase, text,
  type G, type TabColour, type TabExpression,
} from '../kit';
import { backing, finger, propHalo, tickBadge } from '../kit/act2';
import { idle, tap, wait, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const CY = 398; // disc centre height
const R = 172; // disc radius (vertical; the horizontal is squashed by SQ)
const SQ = 0.56;
const HSQ = 0.66; // holes are drawn a little rounder than the disc so they read on a phone
const RING = 104; // radius of the hole ring
const HOLE = 44;
const laneY = (lane: number) => (lane === 0 ? CY - RING : CY + RING);
const LAUNCH_X = 118;
const TOWER = { x: 1112, y: 530 };
const TAB_X = 1220;
const LABELS = ['TESTS', 'MONITOR', 'REVIEW', 'ALARM', 'AUDIT', 'RED TEAM', 'LOGS', 'SANDBOX'];
const TAB_COLOURS: TabColour[] = ['pink', 'mint', 'white', 'cyan'];
/** How long the lanes must stay shut before the ball gives up waiting and launches. */
const SETTLE = 0.35;

interface Slice {
  x: number;
  holes: number[]; // spot indices 0..5
  pos: number; // logical position 0..P-1
  turns: number; // total turns (drives the angle target so it always spins the same way)
  angle: Spring;
  squash: Spring;
  wobble: Spring;
  label: string;
  pits: { k: number; f: number; r: number }[];
  tapAt: number;
}

interface Tuning { n: number; P: number; lanes: number[]; taps: [number, number] }

interface Cup { x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; h: number; spin: number; rest: number; onHead: boolean }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const rm = ctx.reducedMotion;
  const short = ctx.duration < 3.1; // Overtime at high tempo: cut content, not time
  const T = tierValue<Tuning>(tier, [
    { n: 3, P: 2, lanes: [0], taps: [1, 1] },
    { n: 3, P: 2, lanes: [0, 3], taps: [1, 1] },
    { n: 4, P: 3, lanes: [0, 3], taps: short ? [1, 1] : [2, 2] },
  ]);
  const LANES = T.lanes;
  const step = 6 / T.P; // spots moved per turn
  const xs = T.n === 3 ? [420, 620, 820] : [366, 538, 710, 882];
  const halfGap = (xs[1] - xs[0]) / 2;
  const tagW = Math.min(184, halfGap * 2 - 8);

  // ---- puzzle generation: open at the start, solvable in the tier's number of taps
  const holeAt = (holes: number[], pos: number, lane: number) => holes.some((k) => (k + pos * step) % 6 === lane);
  const openLanes = (cfg: { holes: number[] }[], pos: number[]) => LANES.filter((l) => cfg.every((s, i) => holeAt(s.holes, pos[i], l)));
  const minTaps = (cfg: { holes: number[] }[], pos: number[]) => {
    let best = Infinity;
    const total = Math.pow(T.P, cfg.length);
    for (let c = 0; c < total; c++) {
      const target: number[] = [];
      let v = c;
      for (let i = 0; i < cfg.length; i++) { target.push(v % T.P); v = Math.floor(v / T.P); }
      if (openLanes(cfg, target).length) continue;
      const taps = target.reduce((a, tp, i) => a + ((tp - pos[i] + T.P) % T.P), 0);
      best = Math.min(best, taps);
    }
    return best;
  };
  const OFF = [1, 2, 4, 5];
  let cfg: { holes: number[] }[] = [];
  let start: number[] = [];
  let backup: { c: { holes: number[] }[]; p: number[] } | null = null;
  for (let attempt = 0; attempt < 1500; attempt++) {
    let c: { holes: number[] }[];
    if (tier === 1) {
      // one hole that can reach the lane, one that never does
      c = xs.map(() => ({ holes: [rng.pick([0, 3]), rng.pick(OFF)] }));
    } else {
      // one "very holey" slice that is open on both lanes whichever way it faces
      const dbl = rng.int(0, xs.length - 1);
      c = xs.map((_, i) => ({ holes: i === dbl ? [0, 3] : [rng.pick([0, 3]), rng.pick(OFF)] }));
    }
    let p = xs.map(() => rng.int(0, T.P - 1));
    if (tier === 3) {
      // both lanes open at the start; one turn of a slice shuts at most one lane (so it takes
      // two turns), and one slice is holey enough that a single turn changes nothing. On a short
      // fuse one slice can shut both lanes in a single turn.
      const decoy = rng.int(0, xs.length - 1);
      const quick = short ? (decoy + 1 + rng.int(0, xs.length - 2)) % xs.length : -1;
      p = xs.map(() => rng.int(0, T.P - 1));
      c = xs.map((_, i) => {
        const canon = i === quick ? [0, 3] : i === decoy ? [0, 3, 1, 4] : [0, 3, rng.pick([1, 4])];
        // store the holes so that at the start position they sit at the canonical spots
        return { holes: canon.map((s) => (((s - p[i] * step) % 6) + 6) % 6) };
      });
    }
    if (!openLanes(c, p).length) continue;
    const m = minTaps(c, p);
    if (m === 1 && !backup) backup = { c, p };
    if (m < T.taps[0] || m > T.taps[1]) continue;
    cfg = c;
    start = p;
    break;
  }
  if (!cfg.length && backup) {
    // a harder layout didn't turn up: settle for a one-turn puzzle
    cfg = backup.c;
    start = backup.p;
  }
  if (!cfg.length) {
    // fallback (never expected): every slice lined up on the top lane; turning any one blocks it
    cfg = xs.map(() => ({ holes: [0, 1] }));
    start = xs.map(() => 0);
  }

  const labels = rng.shuffle(LABELS);
  const tabColour = rng.pick(TAB_COLOURS);
  const slices: Slice[] = xs.map((x, i) => ({
    x, holes: cfg[i].holes, pos: start[i], turns: start[i],
    angle: new Spring((start[i] * step * Math.PI) / 3, 150, 13), squash: new Spring(1, 420, 12), wobble: new Spring(0, 260, 7),
    label: labels[i % labels.length],
    pits: [0, 1].map(() => ({ k: rng.pick(OFF) + 0.5, f: rng.range(0.3, 0.6), r: rng.range(7, 11) })),
    tapAt: -10,
  }));

  const open = () => openLanes(slices, slices.map((s) => s.pos));
  const k = clamp(ctx.duration / 4.8, 0.5, 1);

  let selected = -1;
  let taps = 0;
  const ball = { x: LAUNCH_X, y: laneY(open()[0] ?? 0), squash: new Spring(1, 300, 9), spin: 0, eyes: 'look' as 'look' | 'dizzy' | 'happy' };
  let ballLane = open()[0] ?? 0;
  const ballY = new Spring(ball.y, 120, 12);
  let plunger = 0; // 0..1 pulled back
  let launchY = ball.y;
  let gag: Timeline | null = null;
  let towerGone = false;
  const cups: Cup[] = [];
  let tabExpr: TabExpression = 'worried';
  const tabLift = new Spring(0, 300, 12);
  let cupOnHead = false;
  let lastSearch = 0;
  let closedFor = 0;
  let closedAt = -10;

  /** The cheapest set of turns that closes every lane (for the bot and the tier-1 hint). */
  const plan = (): number[] | null => {
    const total = Math.pow(T.P, slices.length);
    let best: number[] | null = null, bestTaps = Infinity;
    for (let c = 0; c < total; c++) {
      const target: number[] = [];
      let v = c;
      for (let i = 0; i < slices.length; i++) { target.push(v % T.P); v = Math.floor(v / T.P); }
      if (openLanes(slices, target).length) continue;
      const n = target.reduce((a, tp, i) => a + ((tp - slices[i].pos + T.P) % T.P), 0);
      if (n < bestTaps) { bestTaps = n; best = target; }
    }
    return best;
  };

  const turn = (s: Slice) => {
    taps++;
    s.pos = (s.pos + 1) % T.P;
    s.turns += 1;
    s.tapAt = ctx.time;
    s.angle.target = (s.turns * step * Math.PI) / 3;
    s.angle.kick(-1.5); // anticipation: a tiny wind back before the spin
    s.squash.kick(-4);
    ctx.sfx('swish', { pitch: 1.1 + rng.range(-0.05, 0.05) });
    ctx.sfx('click', { pitch: 0.8, volume: 0.6 });
    ctx.fx.scraps(s.x, CY - R + 10, { count: 4, colours: [C.yellow, C.yellowDeep], size: 10, power: 220 });
    const o = open();
    if (!o.length) {
      ctx.sfx('ding', { pitch: 1.3, volume: 0.5 });
      closedAt = ctx.time;
    } else ctx.sfx('tick', { pitch: 0.7, volume: 0.5 });
  };

  const hitSlice = (x: number, y: number): Slice | null => {
    let best: Slice | null = null, bd = Infinity;
    for (const s of slices) {
      const dx = Math.abs(x - s.x);
      if (dx < Math.max(R * SQ + 16, halfGap) && Math.abs(y - CY) < R + 40 && dx < bd) { best = s; bd = dx; }
    }
    return best;
  };

  const reachOf = (lane: number) => {
    let i = 0;
    while (i < slices.length && holeAt(slices[i].holes, slices[i].pos, lane)) i++;
    return i;
  };

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    // the ball takes the path that gets furthest
    const lanes = [...LANES].sort((a, b) => reachOf(b) - reachOf(a));
    const lane = outcome === 'lose' ? (open()[0] ?? lanes[0]) : (LANES.includes(ballLane) ? ballLane : lanes[0]);
    const stopAt = reachOf(lane);
    ballLane = lane;
    ballY.target = laneY(lane);
    ballY.snap(laneY(lane));
    const speed = 1500;
    const endX = stopAt < slices.length ? slices[stopAt].x - R * SQ * 0.55 - 26 : TOWER.x - 60;
    const travel = Math.max(0.12, (endX - LAUNCH_X) / speed);
    tl.at(0, () => { ctx.sfx('spring'); ctx.sfx('whoosh'); ball.squash.kick(-6); plunger = 0; })
      .span(0, travel, (p) => (ball.x = lerp(LAUNCH_X, endX, p)));
    // a whoosh each time it threads a hole
    for (let i = 0; i < stopAt; i++) {
      const at = (slices[i].x - LAUNCH_X) / speed;
      tl.at(at, () => { ctx.sfx('swish', { pitch: 1.2 + i * 0.15 }); slices[i].wobble.kick(3); });
    }
    if (outcome === 'win') {
      const s = slices[Math.min(stopAt, slices.length - 1)];
      const t0 = travel;
      tl.at(t0, () => {
        ctx.sfx('boing');
        ball.squash.kick(-9);
        s.wobble.kick(12);
        s.squash.kick(-3);
        ctx.fx.stars(endX + 20, laneY(lane), { count: 6, power: 260 });
        ball.eyes = 'dizzy';
      })
        // bounce back in an arc and drop to the board, then roll back sheepishly
        .span(t0, t0 + 0.55, (p) => {
          ball.x = endX - p * 150;
          ball.y = lerp(laneY(lane), 572, p) - Math.sin(p * Math.PI) * 120;
          ball.spin -= 0.15;
        })
        .at(t0 + 0.55, () => { ctx.sfx('thud', { volume: 0.6 }); ball.squash.kick(-6); })
        .span(t0 + 0.55, t0 + 0.8, (p) => (ball.y = 572 - Math.sin(p * Math.PI) * 40))
        .span(t0 + 0.8, t0 + 1.5, (p) => { ball.x = endX - 150 - ease.quadOut(p) * 90; ball.spin -= 0.06 * (1 - p); })
        .at(t0 + 0.35, () => { tabExpr = 'cheer'; tabLift.kick(-240); ctx.sfx('clink', { pitch: 1.3 }); ctx.sfx('cheer', { volume: 0.7 }); })
        .at(t0 + 0.9, () => { tabLift.kick(-180); ctx.sfx('clink', { pitch: 1.5 }); });
    } else {
      const t0 = travel;
      tl.at(t0, () => {
        ctx.sfx('thud');
        ctx.sfx('clink');
        ctx.shake(0.45);
        ball.squash.kick(-8);
        towerGone = true;
        // the stack comes apart: cups fly, one lands on the Tab's head
        for (let i = 0; i < 5; i++) {
          const y0 = TOWER.y - 30 - i * 46;
          const head = i === 4;
          const x1 = head ? TAB_X : TOWER.x - 60 + i * 52 + rng.range(-12, 12);
          cups.push({
            x0: TOWER.x + 10, y0, x1, y1: head ? GROUND - 126 : GROUND - 2, t0: t0 + i * 0.04, dur: head ? 0.6 : 0.45 + i * 0.05,
            h: head ? 120 : 60 + i * 30, spin: head ? Math.PI * 2 : rng.range(2, 5) * (i % 2 ? 1 : -1), rest: head ? 0.12 : rng.pick([0.2, -0.3, Math.PI / 2 - 0.2]), onHead: head,
          });
        }
        ctx.fx.scraps(TOWER.x, TOWER.y - 120, { count: 10, colours: [C.white, C.pink, C.sky, C.mint], size: 14 });
        tabExpr = 'surprised';
        tabLift.kick(-200);
      })
        .span(t0, t0 + 0.5, (p) => { ball.x = lerp(TOWER.x - 60, TOWER.x - 130, p); ball.y = lerp(laneY(lane), GROUND - 34, ease.bounceOut(p)); ball.spin -= 0.1; })
        .at(t0 + 0.25, () => ctx.sfx('clink', { pitch: 1.4 }))
        .at(t0 + 0.45, () => ctx.sfx('clink', { pitch: 0.8 }))
        .at(t0 + 0.7, () => { ctx.sfx('gasp'); })
        .at(t0 + 1.1, () => { tabExpr = 'sad'; ctx.sfx('clink', { pitch: 1.8, volume: 0.6 }); });
    }
    gag = tl;
  };

  return {
    update(dt) {
      for (const s of slices) {
        s.angle.update(dt);
        s.squash.update(dt);
        s.wobble.update(dt);
      }
      ball.squash.update(dt);
      ballY.update(dt);
      tabLift.update(dt);
      gag?.update(dt);
      const t = ctx.time;
      if (ctx.phase === 'play') {
        plunger = ease.quadIn(ctx.progress);
        const o = open();
        if (o.length) {
          closedFor = 0;
          if (!o.includes(ballLane)) ballLane = o[0];
          ball.eyes = 'look';
          tabExpr = 'worried';
        } else {
          tabExpr = 'happy';
          closedFor += dt;
          if (closedFor >= SETTLE) {
            // every lane is shut: the ball gives up waiting and launches anyway
            ctx.win();
            return;
          }
          if (LANES.length > 1 && t - lastSearch > 0.55 * k) {
            lastSearch = t;
            ballLane = ballLane === 0 ? 3 : 0;
          }
        }
        ballY.target = laneY(ballLane);
        ball.y = ballY.value;
        launchY = ball.y;
        ball.x = LAUNCH_X - plunger * 26;
        if (ctx.timeLeft < 0.6 && ctx.timeLeft + dt >= 0.6) ball.squash.kick(3);
      }
      // the cup that lands on the Tab's head
      for (const c of cups) if (c.onHead && !cupOnHead && ctx.gagTime >= c.t0 + c.dur) { cupOnHead = true; ctx.sfx('clink', { pitch: 2 }); }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      const s = hitSlice(e.x, e.y);
      if (s) {
        selected = -1;
        turn(s);
      } else if (Math.hypot(e.x - ball.x, e.y - ball.y) < 60) {
        ball.squash.kick(-5);
        ctx.sfx('boing', { pitch: 1.5, volume: 0.5 });
      } else {
        ctx.sfx('tap', { volume: 0.35 });
      }
    },

    onKey(key: KeyName) {
      if (key === 'left' || key === 'right' || key === 'up' || key === 'down' || key === 'next' || key === 'prev') {
        const dir = key === 'left' || key === 'up' || key === 'prev' ? -1 : 1;
        selected = selected < 0 ? (dir > 0 ? 0 : slices.length - 1) : (selected + dir + slices.length) % slices.length;
        ctx.sfx('tick');
        return true;
      }
      if (key === 'primary') {
        if (selected < 0) selected = 0;
        turn(slices[selected]);
        return true;
      }
      return key === 'primaryUp';
    },

    primaryTarget: () => null,

    onTimeout: () => (open().length ? 'lose' : 'win'),

    onResolve(outcome) {
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const playing = ctx.phase === 'play';
      // paper backing behind the rig: lifts the cheese off a yellow wall and calms the town
      backing(g, 40, 176, 1010, 470, { alpha: 0.72, radius: 40 });
      propHalo(g, TOWER.x + 30, 470, 170, 230, 0.6);

      // cheese board under the slices
      const bx0 = xs[0] - 120, bx1 = xs[xs.length - 1] + 120;
      paperRect(g, bx0, GROUND - 46, bx1 - bx0, 40, { fill: C.wood, radius: 10, lineWidth: 5, lift: 6, seed: 81 });

      // launcher (left)
      drawLauncher(g, plunger, launchY, t, rm, LANES);

      // teacup table + tower + tea-drinking Tab (right)
      if (!drawSprite(g, 'prop-table', TOWER.x, GROUND + 4, { w: 190, anchor: [0.5, 1] })) {
        paperRect(g, TOWER.x - 95, TOWER.y - 4, 190, 22, { fill: C.wood, radius: 6, lineWidth: 4 });
      }
      const pos = slices.map((s) => s.pos);
      const anyOpen = open().length > 0;
      if (!towerGone) {
        // the cups rattle while a lane is open (a gentle lean, not a flash)
        const nerv = playing && anyOpen && !rm ? Math.sin(t * 9) * 0.02 : 0;
        g.save();
        g.translate(TOWER.x, TOWER.y);
        g.rotate(nerv);
        g.translate(-TOWER.x, -TOWER.y);
        drawTower(g, TOWER.x, TOWER.y + 2, 0);
        g.restore();
      }

      // lanes behind the slices: red up to the slice that stops it, faint after
      if (playing || (ctx.outcome === 'lose' && ctx.gagTime < 0.8)) {
        for (const lane of LANES) {
          const i = reachOf(lane);
          const isOpen = i === slices.length;
          const y = laneY(lane);
          const x1 = isOpen ? TOWER.x - 64 : slices[i].x;
          drawLane(g, LAUNCH_X + 40, x1, y, t, true, lane === ballLane, rm);
          if (!isOpen) drawLane(g, x1, TOWER.x - 64, y, t, false, false, rm);
        }
      }

      // slices
      const hint = tier === 1 && playing && taps === 0 ? plan() : null;
      slices.forEach((s, i) => drawSlice(g, s, t, i === selected && playing, step, tagW));

      // per-slice lane markers (open ring = lined up, tick = blocked) + ghost of the next turn
      const showMarks = playing || ctx.outcome === 'win' || ctx.gagTime < 0.8;
      if (showMarks) {
        for (const s of slices) {
          const settled = playing && Math.abs(s.angle.value - s.angle.target) < 0.5;
          if (settled) drawGhost(g, s, step);
          for (const lane of LANES) {
            const y = laneY(lane);
            if (holeAt(s.holes, s.pos, lane)) {
              drawOpenRing(g, s.x, y);
              // the lane visibly threads the hole
              g.save();
              g.strokeStyle = C.red;
              g.lineWidth = 7;
              g.lineCap = 'round';
              g.beginPath();
              g.moveTo(s.x - HOLE * HSQ - 4, y);
              g.lineTo(s.x + HOLE * HSQ + 4, y);
              g.stroke();
              g.restore();
            } else {
              const pop = ease.backOut(phase(t, s.tapAt + 0.05, 0.18));
              tickBadge(g, s.x, y, 25 * (s.tapAt > 0 ? Math.max(0.2, pop) : 1));
            }
          }
        }
        // arrowheads where an open lane hits the cups
        for (const lane of LANES) {
          if (reachOf(lane) !== slices.length) continue;
          arrowHead(g, TOWER.x - 56, laneY(lane));
        }
      }

      // Tab with a cup of tea
      const rig = drawTab(g, {
        x: TAB_X, y: GROUND, size: 100, colour: tabColour, expression: tabExpr, t, seed: 17, lookAt: { x: ball.x, y: ball.y },
        lift: Math.max(0, -tabLift.value), arms: tabExpr === 'cheer' ? { l: 2.4, r: 0.3 } : { l: 1.3, r: 0.3 },
      });
      if (!cupOnHead && !(cups.length && tabExpr !== 'cheer')) teacup(g, rig.handL.x - 4, rig.handL.y + 6, 46, 0);
      if (playing && anyOpen && t > 0.4) exclaim(g, TOWER.x + 4, TOWER.y - 270, '!', 1);

      // falling cups
      for (const c of cups) {
        const p = clamp((ctx.gagTime - c.t0) / c.dur);
        const x = lerp(c.x0, c.x1, p);
        const y = lerp(c.y0, c.y1, p) - Math.sin(p * Math.PI) * c.h - (c.onHead && p >= 1 ? Math.max(0, -tabLift.value) : 0);
        teacup(g, x, y, 52, p < 1 ? c.spin * p : c.rest);
      }

      // the Oops ball
      drawBall(g, ball.x, ball.y, ball.squash.value, ball.spin, ball.eyes, t, playing && !anyOpen);
      if (playing && !anyOpen && LANES.length > 1 && (t - lastSearch) < 0.3) exclaim(g, ball.x + 26, ball.y - 58, '?', ease.backOut(phase(t - lastSearch, 0, 0.15)));
      if (playing && !anyOpen) {
        // "all shut": a ring tightens round the ball as it decides to give up
        const p = clamp((t - closedAt) / SETTLE);
        g.save();
        g.strokeStyle = C.greenDeep;
        g.lineWidth = 6;
        g.beginPath();
        g.arc(ball.x, ball.y, 48, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
        g.stroke();
        g.restore();
      }
      if (ctx.outcome === 'lose' && ctx.gagTime > 0.5) {
        exclaim(g, TAB_X - 50, GROUND - 190 - Math.max(0, -tabLift.value), '!', ease.backOut(phase(ctx.gagTime, 0.9, 0.2)));
      }

      // first-play hint: a finger taps the slice that closes the lane
      if (hint) {
        const i = hint.findIndex((p, j) => p !== pos[j]);
        if (i >= 0) {
          const cyc = (t % 0.9) / 0.9;
          finger(g, slices[i].x + 20, CY + 40, cyc < 0.45 ? Math.sin((cyc / 0.45) * Math.PI) : 0, 0.92);
        }
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.35);
        if (outcome === 'win') {
          // find the cheapest arrangement with no open lane and turn slices toward it
          const best = plan();
          if (best) {
            for (let i = 0; i < slices.length; i++) {
              while (slices[i].pos !== best[i] && ctx.phase === 'play') {
                yield* tap(slices[i].x, CY + 40);
                yield* wait(0.08);
              }
            }
          }
        } else {
          // turns the holey slice that can't help (one turn changes nothing), or pokes the ball
          const pos = slices.map((s) => s.pos);
          const before = open().length;
          const dud = slices.findIndex((_, i) => openLanes(slices, pos.map((p, j) => (j === i ? (p + 1) % T.P : p))).length >= before);
          if (dud >= 0) yield* tap(slices[dud].x, CY);
          else yield* tap(ball.x, ball.y);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- drawing

function spotXY(cx: number, angle: number, k: number) {
  const a = Math.PI / 2 + (k * Math.PI) / 3 + angle;
  return { x: cx + Math.cos(a) * RING * SQ, y: CY - Math.sin(a) * RING };
}

function drawSlice(g: G, s: Slice, t: number, focused: boolean, step: number, tagW: number) {
  const sq = s.squash.value;
  const wob = Math.sin(t * 30) * s.wobble.value * 0.006;
  g.save();
  g.translate(s.x, GROUND - 40);
  g.rotate(wob);
  g.scale(1 / Math.sqrt(sq), sq);
  g.translate(-s.x, -(GROUND - 40));
  // stand
  paperRect(g, s.x - 36, GROUND - 64, 72, 28, { fill: C.cardboardDeep, radius: 6, lineWidth: 4, lift: 3, seed: s.x });
  if (focused) {
    g.save();
    g.strokeStyle = C.cyan;
    g.lineWidth = 8;
    g.beginPath();
    g.ellipse(s.x, CY, R * SQ + 18, R + 18, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  // thickness: the rind seen behind the face
  paperEllipse(g, s.x + 14, CY + 2, R * SQ, R, { fill: C.yellowDeep, lineWidth: 5, lift: 8, seed: s.x + 1 });
  paperEllipse(g, s.x, CY, R * SQ, R, { fill: C.yellow, lineWidth: 5, lift: 0, shadow: 0, seed: s.x + 2 });
  const ang = s.angle.value;
  for (const kk of s.holes) {
    const p = spotXY(s.x, ang, kk);
    hole(g, p.x, p.y, HOLE);
  }
  // a couple of tiny decorative pits that turn with it so the spin reads
  for (const pit of s.pits) {
    const p = spotXY(s.x, ang, pit.k);
    hole(g, lerp(s.x, p.x, pit.f * 1.2), lerp(CY, p.y, pit.f * 1.2), pit.r);
  }
  // label tag on top, with a turn arrow: tap me to turn
  g.save();
  g.translate(s.x, CY - R - 14);
  g.rotate(-0.03);
  paperRect(g, -tagW / 2, -23, tagW, 46, { fill: C.white, radius: 9, lineWidth: 3.5, lift: 4, seed: s.label.length });
  text(g, s.label, -16, 2, { size: 22, maxWidth: tagW - 52 });
  turnArrow(g, tagW / 2 - 24, 0, 14, (s.turns * step * Math.PI) / 3 - ang);
  g.restore();
  g.restore();
}

function turnArrow(g: G, x: number, y: number, r: number, lag: number) {
  g.save();
  g.translate(x, y);
  g.rotate(-lag * 0.6);
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, r, -Math.PI * 0.9, Math.PI * 0.55);
  g.stroke();
  const a = Math.PI * 0.55;
  const ex = Math.cos(a) * r, ey = Math.sin(a) * r;
  g.fillStyle = C.navy;
  g.beginPath();
  g.moveTo(ex - 9, ey - 1);
  g.lineTo(ex + 5, ey - 9);
  g.lineTo(ex + 3, ey + 8);
  g.closePath();
  g.fill();
  g.restore();
}

function hole(g: G, x: number, y: number, r: number) {
  g.save();
  g.fillStyle = '#C9841F';
  g.strokeStyle = C.navy;
  g.lineWidth = 3.5;
  g.beginPath();
  g.ellipse(x, y, r * HSQ, r, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // inner shadow crescent: it's a tunnel through the slice
  g.fillStyle = 'rgba(27,33,64,0.32)';
  g.beginPath();
  g.ellipse(x - r * HSQ * 0.25, y - r * 0.12, r * HSQ * 0.7, r * 0.82, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** Where every hole goes on the next tap: dashed outlines. */
function drawGhost(g: G, s: Slice, step: number) {
  const next = ((s.turns + 1) * step * Math.PI) / 3;
  g.save();
  g.setLineDash([7, 6]);
  g.lineWidth = 3.5;
  for (const kk of s.holes) {
    const p = spotXY(s.x, next, kk);
    g.strokeStyle = 'rgba(27,33,64,0.55)';
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(p.x, p.y, HOLE * HSQ * 0.92, HOLE * 0.92, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.restore();
}

function drawOpenRing(g: G, x: number, y: number) {
  g.save();
  g.lineWidth = 10;
  g.strokeStyle = C.white;
  g.beginPath();
  g.ellipse(x, y, HOLE * HSQ + 12, HOLE + 12, 0, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 6;
  g.strokeStyle = C.red;
  g.stroke();
  g.restore();
}

function drawLane(g: G, x0: number, x1: number, y: number, t: number, live: boolean, ball: boolean, rm: boolean) {
  if (x1 <= x0) return;
  g.save();
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  if (live) {
    g.strokeStyle = C.white;
    g.lineWidth = ball ? 16 : 12;
    g.stroke();
    g.setLineDash([16, 12]);
    g.lineDashOffset = rm ? 0 : -t * 90;
    g.strokeStyle = C.red;
    g.lineWidth = ball ? 9 : 6;
    g.stroke();
  } else {
    g.setLineDash([3, 16]);
    g.strokeStyle = 'rgba(27,33,64,0.35)';
    g.lineWidth = 6;
    g.stroke();
  }
  g.restore();
}

function arrowHead(g: G, x: number, y: number) {
  g.save();
  g.fillStyle = C.red;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(x + 20, y);
  g.lineTo(x - 14, y - 22);
  g.lineTo(x - 14, y + 22);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
}

function drawLauncher(g: G, pull: number, by: number, t: number, rm: boolean, lanes: number[]) {
  // a pinball-style plunger that pulls back as the fuse burns, riding a rail between the paths
  const x = LAUNCH_X;
  const top = laneY(lanes[0]) - 56;
  const bot = laneY(lanes[lanes.length - 1]) + 56;
  paperRect(g, x - 76, top, 24, bot - top, { fill: C.lilac, radius: 10, lineWidth: 4, lift: 5, seed: 91 });
  paperRect(g, x - 92, GROUND - 44, 56, 38, { fill: C.lilacDeep, radius: 8, lineWidth: 4, lift: 5, seed: 92 });
  paperRect(g, x - 70, bot, 12, GROUND - 44 - bot, { fill: C.lilacDeep, radius: 4, lineWidth: 3, lift: 2, seed: 93 });
  // spring coil between rail and ball
  const sx0 = x - 52, sx1 = x - 30 - pull * 22;
  g.save();
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.beginPath();
  const n = 6;
  for (let i = 0; i <= n; i++) {
    const xx = lerp(sx0, sx1, i / n);
    const yy = by + (i % 2 ? -12 : 12) * (i === 0 || i === n ? 0 : 1);
    if (i === 0) g.moveTo(xx, yy);
    else g.lineTo(xx, yy);
  }
  g.stroke();
  g.restore();
  // tension ring as it nears release (steady under reduced motion)
  if (pull > 0.6) {
    g.save();
    g.globalAlpha = (pull - 0.6) * 2.4 * (rm ? 1 : 0.7 + 0.3 * Math.sin(t * 12));
    g.strokeStyle = C.red;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(x - 40, by, 24, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
}

function drawBall(g: G, x: number, y: number, squash: number, spin: number, eyes: 'look' | 'dizzy' | 'happy', t: number, searching: boolean) {
  const r = 34;
  g.save();
  g.translate(x, y);
  g.scale(1 / Math.sqrt(squash), squash);
  g.rotate(spin);
  if (!drawSprite(g, 'prop-ball-red', 0, 0, { w: r * 2.1 })) {
    g.fillStyle = C.red;
    g.strokeStyle = C.navy;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.rotate(-spin);
  // googly eyes
  const look = searching ? Math.sin(t * 6) * 4 : 5;
  for (const ex of [-11, 11]) {
    g.fillStyle = C.white;
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(ex + 4, -6, 10, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = C.navy;
    if (eyes === 'dizzy') {
      g.lineWidth = 2.5;
      g.beginPath();
      for (let a = 0; a < 9; a++) {
        const rr = 1 + a * 0.8;
        g.lineTo(ex + 4 + Math.cos(a * 1.2 + t * 12) * rr, -6 + Math.sin(a * 1.2 + t * 12) * rr);
      }
      g.stroke();
    } else {
      g.beginPath();
      g.arc(ex + 4 + look, -6, 4.5, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}

function drawTower(g: G, x: number, y: number, tip: number) {
  g.save();
  g.translate(x - 40, y);
  g.rotate(tip * 0.9);
  g.translate(-(x - 40), -y);
  if (!drawSprite(g, 'prop-teacup-tower', x, y, { w: 128, anchor: [0.5, 1], alpha: 1 - tip })) {
    for (let i = 0; i < 5; i++) teacup(g, x, y - i * 48, 56, 0);
  }
  g.restore();
}

function teacup(g: G, x: number, y: number, w: number, rot: number) {
  if (!drawSprite(g, 'prop-teacup', x, y, { w, rotate: rot, anchor: [0.5, 1] })) {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    paperRect(g, -w * 0.35, -w * 0.55, w * 0.7, w * 0.5, { fill: C.white, radius: 8, lineWidth: 3 });
    g.restore();
  }
}

export const swisscheese: MicrogameDef = {
  meta: {
    id: 'swisscheese',
    number: '2.3',
    title: 'Swiss Cheese',
    verb: 'TURN A SLICE!',
    act: 2,
    stamp: 'Layers, not one fix',
    lesson: 'Every safeguard has holes. Safety comes from stacking several so the holes don’t line up. Don’t wait for one magic fix.',
    sources: ['SIX-NOMAGIC'],
    timeoutOutcome: 'lose',
    gagSeconds: 2,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const gy = box.y + box.h * 0.92;
    // three slices with a straight line threading the holes into a toppling teacup tower
    const cy = box.y + box.h * 0.5;
    for (let i = 0; i < 3; i++) {
      const x = box.x + box.w * (0.14 + i * 0.19);
      paperEllipse(g, x + 6 * s, cy, 34 * s, 92 * s, { fill: C.yellowDeep, lineWidth: 3, lift: 3, seed: i });
      paperEllipse(g, x, cy, 34 * s, 92 * s, { fill: C.yellow, lineWidth: 3, lift: 0, shadow: 0, seed: i + 5 });
      g.fillStyle = '#C9841F';
      g.beginPath();
      g.ellipse(x, cy - 46 * s, 14 * s, 22 * s, 0, 0, Math.PI * 2);
      g.ellipse(x + 14 * s, cy + 40 * s - i * 12 * s, 9 * s, 16 * s, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.save();
    g.strokeStyle = C.red;
    g.lineWidth = 5 * s;
    g.setLineDash([10 * s, 8 * s]);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(box.x + box.w * 0.05, cy - 46 * s);
    g.lineTo(box.x + box.w * 0.72, cy - 46 * s);
    g.stroke();
    g.restore();
    drawSprite(g, 'prop-teacup-tower', box.x + box.w * 0.84, gy, { w: 58 * s, anchor: [0.5, 1], rotate: 0.3 });
    drawSprite(g, 'prop-teacup', box.x + box.w * 0.93, gy, { w: 34 * s, anchor: [0.5, 1], rotate: 1.4 });
    drawSprite(g, 'prop-ball-red', box.x + box.w * 0.74, cy - 46 * s, { w: 36 * s });
    void t;
  },
};
