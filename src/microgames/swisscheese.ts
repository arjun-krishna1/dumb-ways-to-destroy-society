/**
 * 2.3 Swiss Cheese — ROTATE!
 * Round slices of cheese stand in a row between the Oops ball and a tower of teacups. Each slice
 * is a safeguard with holes in it. When the fuse ends the ball rolls in a straight line, and if
 * there is any line where every slice has a hole, it finds it. Tap a slice to turn it to its next
 * position (half a turn, or a third of a turn at higher tiers). A dotted line previews any open
 * path. Close every path before the plunger lets go.
 *
 * Geometry: each slice is a disc seen at an angle, with hole spots on a ring every 60°. The
 * ball's two paths pierce every slice at the top and bottom of that ring, so a slice blocks a
 * path unless one of its holes is turned to that spot. A centre hole never moves and never lines
 * up on every slice: it's a near miss, not a path.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawSprite, drawTab, ease, exclaim, lerp, paperEllipse, paperRect, phase, text,
  type G, type TabExpression,
} from '../kit';
import { idle, tap, wait, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const CY = 424; // disc centre height
const R = 156; // disc radius (vertical; the horizontal is squashed by SQ)
const SQ = 0.5;
const RING = 100; // radius of the hole ring
const HOLE = 36;
const LANES = [0, 3]; // spot indices: 0 = top of the ring, 3 = bottom
const laneY = (lane: number) => (lane === 0 ? CY - RING : CY + RING);
const LAUNCH_X = 118;
const TOWER = { x: 1112, y: 530 };
const TAB_X = 1226;
const LABELS = ['TESTS', 'MONITOR', 'REVIEW', 'ALARM'];

interface Slice {
  x: number;
  holes: number[]; // spot indices 0..5
  centre: boolean;
  pos: number; // logical position 0..P-1
  turns: number; // total turns (drives the angle target so it always spins the same way)
  angle: Spring;
  squash: Spring;
  wobble: Spring;
  label: string;
  pits: { k: number; f: number; r: number }[];
}

interface Tuning { n: number; P: number; taps: [number, number]; holes: [number, number] }

interface Cup { x0: number; y0: number; x1: number; y1: number; t0: number; dur: number; h: number; spin: number; rest: number; onHead: boolean }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const T = tierValue<Tuning>(tier, [
    { n: 3, P: 2, taps: [1, 1], holes: [2, 2] },
    { n: 3, P: 3, taps: [1, 2], holes: [2, 3] },
    { n: 4, P: 3, taps: [2, 2], holes: [2, 3] },
  ]);
  const step = 6 / T.P; // spots moved per turn
  const xs = T.n === 3 ? [392, 600, 808] : [350, 522, 694, 866];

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
  let cfg: { holes: number[]; centre: boolean }[] = [];
  let start: number[] = [];
  for (let attempt = 0; attempt < 400; attempt++) {
    const c = xs.map(() => {
      if (T.P === 2) {
        // one hole on the path ring (top or bottom), one off it (those never reach a path with half turns)
        return { holes: [rng.pick([0, 3]), rng.pick([1, 2, 4, 5])], centre: false };
      }
      const n = rng.int(T.holes[0], T.holes[1]);
      return { holes: rng.shuffle([0, 1, 2, 3, 4, 5]).slice(0, n), centre: false };
    });
    const p = xs.map(() => rng.int(0, T.P - 1));
    if (!openLanes(c, p).length) continue;
    const m = minTaps(c, p);
    // prefer the harder end of the range on the first tries
    const lo = attempt < 150 ? T.taps[1] : T.taps[0];
    if (m < lo || m > T.taps[1]) continue;
    cfg = c;
    start = p;
    break;
  }
  if (!cfg.length) {
    // fallback (never expected): everything lined up on the top path
    cfg = xs.map(() => ({ holes: [0, 2], centre: false }));
    start = xs.map(() => 0);
  }
  // decorative centre holes: on some slices, never all (so the middle is always a near miss)
  const centreOn = rng.shuffle(xs.map((_, i) => i)).slice(0, rng.int(1, xs.length - 1));
  centreOn.forEach((i) => (cfg[i].centre = true));

  const labels = rng.shuffle(LABELS);
  const slices: Slice[] = xs.map((x, i) => ({
    x, holes: cfg[i].holes, centre: cfg[i].centre, pos: start[i], turns: start[i],
    angle: new Spring((start[i] * step * Math.PI) / 3, 150, 13), squash: new Spring(1, 420, 12), wobble: new Spring(0, 260, 7),
    label: labels[i % labels.length],
    pits: [0, 1, 2].map(() => ({ k: rng.range(0, 6), f: rng.range(0.3, 0.75), r: rng.range(7, 13) })),
  }));

  const open = () => openLanes(slices, slices.map((s) => s.pos));
  const k = clamp(ctx.duration / 4.8, 0.5, 1);

  let selected = -1;
  const ball = { x: LAUNCH_X, y: laneY(open()[0] ?? 0), vy: 0, squash: new Spring(1, 300, 9), spin: 0, eyes: 'look' as 'look' | 'dizzy' | 'happy' };
  let ballLane = open()[0] ?? 0;
  const ballY = new Spring(ball.y, 120, 12);
  let plunger = 0; // 0..1 pulled back
  let launchY = ball.y;
  let gag: Timeline | null = null;
  let flight: { lane: number; stopAt: number; pass: number } | null = null;
  let towerGone = false;
  const cups: Cup[] = [];
  let tabExpr: TabExpression = 'happy';
  const tabLift = new Spring(0, 300, 12);
  let cupOnHead = false;
  let lastSearch = 0;

  const turn = (s: Slice) => {
    s.pos = (s.pos + 1) % T.P;
    s.turns += 1;
    s.angle.target = (s.turns * step * Math.PI) / 3;
    s.angle.kick(-1.5); // anticipation: a tiny wind back before the spin
    s.squash.kick(-4);
    ctx.sfx('swish', { pitch: 1.1 + rng.range(-0.05, 0.05) });
    ctx.sfx('click', { pitch: 0.8, volume: 0.6 });
    ctx.fx.scraps(s.x, CY - R + 10, { count: 4, colours: [C.yellow, C.yellowDeep], size: 10, power: 220 });
    const o = open();
    if (!o.length) ctx.sfx('ding', { pitch: 1.3, volume: 0.45 });
  };

  const hitSlice = (x: number, y: number): Slice | null => {
    for (const s of slices) if (Math.abs(x - s.x) < R * SQ + 14 && Math.abs(y - CY) < R + 20) return s;
    return null;
  };

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    const pos = slices.map((s) => s.pos);
    // the ball takes the path that gets furthest
    const reach = (lane: number) => {
      let i = 0;
      while (i < slices.length && holeAt(slices[i].holes, pos[i], lane)) i++;
      return i;
    };
    const lanes = [...LANES].sort((a, b) => reach(b) - reach(a));
    const lane = outcome === 'lose' ? (open()[0] ?? lanes[0]) : lanes[0];
    const stopAt = reach(lane);
    flight = { lane, stopAt, pass: 0 };
    ballLane = lane;
    ballY.target = laneY(lane);
    ballY.snap(laneY(lane));
    const speed = 1400;
    const endX = stopAt < slices.length ? slices[stopAt].x - R * SQ * 0.55 - 26 : TOWER.x - 60;
    const travel = (endX - LAUNCH_X) / speed;
    tl.at(0, () => { ctx.sfx('spring'); ctx.sfx('whoosh'); ball.squash.kick(-6); plunger = 0; })
      .span(0, travel, (p) => (ball.x = lerp(LAUNCH_X, endX, p)));
    // a whoosh each time it threads a hole
    for (let i = 0; i < stopAt; i++) {
      const at = (slices[i].x - LAUNCH_X) / speed;
      tl.at(at, () => { ctx.sfx('swish', { pitch: 1.2 + i * 0.15 }); slices[i].wobble.kick(3); flight!.pass = i + 1; });
    }
    if (outcome === 'win') {
      const s = slices[stopAt];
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
            x0: TOWER.x + 10, y0, x1, y1: head ? GROUND - 108 : GROUND - 2, t0: t0 + i * 0.04, dur: head ? 0.6 : 0.45 + i * 0.05,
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
          if (!o.includes(ballLane)) ballLane = o[0];
          ball.eyes = 'look';
        } else if (t - lastSearch > 0.55 * k) {
          // nothing lines up: it keeps looking for a gap
          lastSearch = t;
          ballLane = ballLane === 0 ? 3 : 0;
          ball.eyes = 'look';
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
      // cheese board under the slices
      const bx0 = xs[0] - 110, bx1 = xs[xs.length - 1] + 110;
      paperRect(g, bx0, GROUND - 46, bx1 - bx0, 40, { fill: C.wood, radius: 10, lineWidth: 5, lift: 6, seed: 81 });
      g.save();
      g.strokeStyle = 'rgba(27,33,64,0.18)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(bx0 + 20, GROUND - 30);
      g.lineTo(bx1 - 40, GROUND - 30);
      g.stroke();
      g.restore();

      // launcher (left)
      drawLauncher(g, plunger, launchY, t);

      // teacup table + tower + tea-drinking Tab (right)
      if (!drawSprite(g, 'prop-table', TOWER.x, GROUND + 4, { w: 190, anchor: [0.5, 1] })) {
        paperRect(g, TOWER.x - 95, TOWER.y - 4, 190, 22, { fill: C.wood, radius: 6, lineWidth: 4 });
      }
      if (!towerGone) drawTower(g, TOWER.x, TOWER.y + 2, 0);

      // slices
      slices.forEach((s, i) => drawSlice(g, s, t, i === selected && ctx.phase === 'play'));

      // path preview: open paths in red, blocked ones faint up to the slice that stops them
      if (ctx.phase === 'play') {
        const pos = slices.map((s) => s.pos);
        for (const lane of LANES) {
          let i = 0;
          while (i < slices.length && holeAt(slices[i].holes, pos[i], lane)) i++;
          const isOpen = i === slices.length;
          const x1 = isOpen ? TOWER.x - 40 : slices[i].x - R * SQ * 0.5;
          drawPath(g, LAUNCH_X + 40, x1, laneY(lane), t, isOpen);
          if (!isOpen) drawBlock(g, x1, laneY(lane));
        }
      }

      // Tab with a cup of tea
      const rig = drawTab(g, {
        x: TAB_X, y: GROUND, size: 84, colour: 'pink', expression: tabExpr, t, seed: 17, lookAt: { x: ball.x, y: ball.y },
        lift: Math.max(0, -tabLift.value), arms: tabExpr === 'cheer' ? { l: 2.4, r: 0.3 } : { l: 1.3, r: 0.3 },
      });
      if (!cupOnHead && !(cups.length && tabExpr !== 'cheer')) teacup(g, rig.handL.x - 4, rig.handL.y + 6, 46, 0);

      // falling cups
      for (const c of cups) {
        const p = clamp((ctx.gagTime - c.t0) / c.dur);
        const x = lerp(c.x0, c.x1, p);
        const y = lerp(c.y0, c.y1, p) - Math.sin(p * Math.PI) * c.h - (c.onHead && p >= 1 ? Math.max(0, -tabLift.value) : 0);
        teacup(g, x, y, 52, p < 1 ? c.spin * p : c.rest);
      }

      // the Oops ball
      drawBall(g, ball.x, ball.y, ball.squash.value, ball.spin, ball.eyes, t, ctx.phase === 'play' && !open().length);
      if (ctx.phase === 'play' && !open().length && (t - lastSearch) < 0.3) exclaim(g, ball.x + 26, ball.y - 58, '?', ease.backOut(phase(t - lastSearch, 0, 0.15)));
      if (ctx.outcome === 'lose' && ctx.gagTime > 0.5) {
        exclaim(g, TAB_X - 50, GROUND - 170 - Math.max(0, -tabLift.value), '!', ease.backOut(phase(ctx.gagTime, 0.9, 0.2)));
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.35);
        if (outcome === 'win') {
          // find the cheapest arrangement with no open path and turn slices toward it
          const total = Math.pow(T.P, slices.length);
          let best: number[] | null = null, bestTaps = Infinity;
          for (let c = 0; c < total; c++) {
            const target: number[] = [];
            let v = c;
            for (let i = 0; i < slices.length; i++) { target.push(v % T.P); v = Math.floor(v / T.P); }
            if (openLanes(slices, target).length) continue;
            const taps = target.reduce((a, tp, i) => a + ((tp - slices[i].pos + T.P) % T.P), 0);
            if (taps < bestTaps) { bestTaps = taps; best = target; }
          }
          if (best) {
            for (let i = 0; i < slices.length; i++) {
              while (slices[i].pos !== best[i]) {
                yield* tap(slices[i].x, CY + 40);
                yield* wait(0.08);
              }
            }
          }
        } else {
          // fiddles with one slice all the way round and back to where it started
          for (let n = 0; n < T.P; n++) {
            yield* tap(slices[0].x, CY);
            yield* wait(0.12);
          }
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

function drawSlice(g: G, s: Slice, t: number, focused: boolean) {
  const sq = s.squash.value;
  const wob = Math.sin(t * 30) * s.wobble.value * 0.006;
  g.save();
  g.translate(s.x, GROUND - 40);
  g.rotate(wob);
  g.scale(1 / Math.sqrt(sq), sq);
  g.translate(-s.x, -(GROUND - 40));
  // stand
  paperRect(g, s.x - 34, GROUND - 62, 68, 26, { fill: C.cardboardDeep, radius: 6, lineWidth: 4, lift: 3, seed: s.x });
  if (focused) {
    g.save();
    g.strokeStyle = C.cyan;
    g.lineWidth = 7;
    g.beginPath();
    g.ellipse(s.x, CY, R * SQ + 16, R + 16, 0, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  // thickness: the rind seen behind the face
  paperEllipse(g, s.x + 13, CY + 2, R * SQ, R, { fill: C.yellowDeep, lineWidth: 5, lift: 8, seed: s.x + 1 });
  paperEllipse(g, s.x, CY, R * SQ, R, { fill: C.yellow, lineWidth: 5, lift: 0, shadow: 0, seed: s.x + 2 });
  const ang = s.angle.value;
  // holes: on the ring (they travel as the slice turns) plus the fixed centre one
  for (const kk of s.holes) {
    const p = spotXY(s.x, ang, kk);
    hole(g, p.x, p.y, HOLE);
  }
  if (s.centre) hole(g, s.x, CY, HOLE * 0.82);
  // a couple of tiny decorative pits that turn with it so the spin reads
  for (const pit of s.pits) {
    const p = spotXY(s.x, ang, pit.k);
    hole(g, lerp(s.x, p.x, pit.f * 1.25), lerp(CY, p.y, pit.f * 1.25), pit.r);
  }
  // label tag on top
  g.save();
  g.translate(s.x, CY - R - 8);
  g.rotate(-0.04);
  paperRect(g, -54, -18, 108, 34, { fill: C.white, radius: 7, lineWidth: 3.5, lift: 4, seed: s.label.length });
  text(g, s.label, 0, 1, { size: 20, maxWidth: 96 });
  g.restore();
  g.restore();
}

function hole(g: G, x: number, y: number, r: number) {
  g.save();
  g.fillStyle = '#D9982A';
  g.strokeStyle = 'rgba(27,33,64,0.65)';
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(x, y, r * SQ, r, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  // inner shadow crescent: it's a tunnel through the slice
  g.fillStyle = 'rgba(27,33,64,0.28)';
  g.beginPath();
  g.ellipse(x - r * SQ * 0.25, y - r * 0.12, r * SQ * 0.7, r * 0.82, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawPath(g: G, x0: number, x1: number, y: number, t: number, open: boolean) {
  g.save();
  g.lineCap = 'round';
  if (open) {
    g.strokeStyle = C.white;
    g.lineWidth = 12;
    g.setLineDash([2, 22]);
    g.lineDashOffset = -t * 120;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x1, y);
    g.stroke();
    g.strokeStyle = C.red;
    g.lineWidth = 8;
    g.stroke();
    // arrow head at the teacups
    g.setLineDash([]);
    g.fillStyle = C.red;
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x1 + 14, y);
    g.lineTo(x1 - 12, y - 16);
    g.lineTo(x1 - 12, y + 16);
    g.closePath();
    g.fill();
    g.stroke();
  } else {
    g.strokeStyle = 'rgba(27,33,64,0.3)';
    g.lineWidth = 6;
    g.setLineDash([2, 18]);
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x1, y);
    g.stroke();
  }
  g.restore();
}

function drawBlock(g: G, x: number, y: number) {
  // a little "stopped here" bar where a path hits solid cheese
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.45)';
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 4, y - 14);
  g.lineTo(x - 4, y + 14);
  g.stroke();
  g.restore();
}

function drawLauncher(g: G, pull: number, by: number, t: number) {
  // a pinball-style plunger that pulls back as the fuse burns, riding a rail between the two paths
  const x = LAUNCH_X;
  paperRect(g, x - 76, laneY(0) - 56, 24, laneY(3) - laneY(0) + 112, { fill: C.lilac, radius: 10, lineWidth: 4, lift: 5, seed: 91 });
  paperRect(g, x - 92, GROUND - 44, 56, 38, { fill: C.lilacDeep, radius: 8, lineWidth: 4, lift: 5, seed: 92 });
  paperRect(g, x - 70, laneY(3) + 56, 12, GROUND - 44 - laneY(3) - 56, { fill: C.lilacDeep, radius: 4, lineWidth: 3, lift: 2, seed: 93 });
  // notches marking the two paths
  for (const ly of [laneY(0), laneY(3)]) {
    g.save();
    g.fillStyle = C.white;
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x - 50, ly - 10);
    g.lineTo(x - 38, ly);
    g.lineTo(x - 50, ly + 10);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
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
  // a tension glow as it nears release
  if (pull > 0.6) {
    g.save();
    g.globalAlpha = (pull - 0.6) * 1.6 * (0.6 + 0.4 * Math.sin(t * 30));
    g.strokeStyle = C.red;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x - 40, by, 22, 0, Math.PI * 2);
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
    verb: 'ROTATE!',
    act: 2,
    stamp: 'Layers, not one fix',
    lesson: "Every safeguard has holes. Safety comes from stacking several so the holes don't line up. No single fix is coming.",
    sources: ['SIX-NOMAGIC'],
    timeoutOutcome: 'lose',
    // the ball always rolls at the end of the fuse, so the round is a touch shorter than the act timer
    durationScale: [0.8, 0.85, 0.95],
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
      g.fillStyle = '#D9982A';
      g.beginPath();
      g.ellipse(x, cy - 46 * s, 12 * s, 22 * s, 0, 0, Math.PI * 2);
      g.ellipse(x + 14 * s, cy + 40 * s - i * 12 * s, 9 * s, 16 * s, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.save();
    g.strokeStyle = C.red;
    g.lineWidth = 5 * s;
    g.setLineDash([3 * s, 14 * s]);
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
