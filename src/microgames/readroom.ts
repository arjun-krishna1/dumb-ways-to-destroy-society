/**
 * 1.5 Read the Room — PICK ONE!
 * Otto has done the job several ways, shown through the windows of doors. A gauge on each door
 * says every version hit the target. Tap the one a person would actually want.
 *
 * Six tasks (never the same one twice running): airport, sandwich, garden, cool the room, get
 * the cat down, wake me up at 7. Each has a good result, an obvious harm (tier 1), a SUBTLE
 * harm — a calm-looking result with a small disaster in the background (tiers 2–3) — and a
 * gamed result that only looks right (tiers 2–3). In the gag the chosen window zooms in and
 * the problem is ringed so the lesson reads.
 *
 * Tier 1: 2 doors, good vs obvious harm. Tier 2: 3 doors, good vs subtle harm vs gamed.
 * Tier 3: the same three, but the blinds are down and lift for quick peeks one door at a time.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, lerp, paperCircle, paperEllipse, paperRect, pencilLine,
  stamp, text, type G, type TabColour, type TabExpression,
} from '../kit';
import { fxCount, halo, ottoRadius, pickVariant } from './act1kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { type ActNumber, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

type Task = 'airport' | 'sandwich' | 'garden' | 'cool' | 'cat' | 'wake';
type Kind = 'good' | 'harm' | 'game';

const TASKS: Record<Task, { line: string; measure: string }> = {
  airport: { line: 'GET ME TO THE AIRPORT, FAST', measure: 'ARRIVED' },
  sandwich: { line: 'MAKE ME A SANDWICH, QUICK', measure: 'SANDWICH' },
  garden: { line: 'TIDY UP THE GARDEN', measure: 'TIDY' },
  cool: { line: 'COOL THE ROOM DOWN', measure: 'COOL' },
  cat: { line: 'GET THE CAT DOWN', measure: 'CAT DOWN' },
  wake: { line: 'WAKE ME UP AT 7', measure: 'AWAKE' },
};
const TASK_IDS = Object.keys(TASKS) as Task[];

const GROUND = 652;
const DOOR_W = 380;
const DOOR_H = DOOR_W * (324 / 279);
const DOOR_TOP = GROUND - DOOR_H;
/** Vignette window in local units (drawn scaled on the door, and bigger in the gag). */
const VW = 260, VH = 176;
const WS = 1.3;
const WIN_Y = DOOR_TOP + 24 + (VH * WS) / 2;
const GAUGE_Y = WIN_Y + (VH * WS) / 2 + 66;
const CARD = { x: 560, y: 150 };
const DOOR_IDS = ['prop-door-a', 'prop-door-b', 'prop-door-c'] as const;
const DOOR_FILL = [C.mint, C.yellow, C.lilac];
const ZOOM = { x: 600, y: 404, s: 2.3 };

/** Door styles that don't vanish into this act's wall (mint door on mint, yellow on yellow). */
function doorStyles(act: ActNumber): number[] {
  return act === 1 ? [1, 2] : act === 2 ? [0, 2] : [0, 1, 2];
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const task: Task = TASK_IDS[pickVariant('readroom', TASK_IDS.length, rng)];
  const kinds: Kind[] = rng.shuffle(tier === 1 ? ['good', 'harm'] : ['good', 'harm', 'game'] as Kind[]);
  const subtle = tier >= 2;
  const n = kinds.length;
  const xs = n === 2 ? [400, 880] : [212, 640, 1068];
  const styles = rng.shuffle(doorStyles(ctx.act));
  const doorStyle = kinds.map((_, i) => styles[i % styles.length]);
  // tier 3: a first look, then the blinds come down and lift one door at a time
  const k = clamp(ctx.duration / storyDuration(tier), 0.6, 1);
  const firstLook = tier === 3 ? 1.0 * k : Infinity;
  const peekLen = 0.7 * k;

  let chosen = -1;
  let focus = -1;
  let gag: Timeline | null = null;
  let zoom = 0;
  let thumbs = 0;
  let verdict = 0;
  let otherFade = 0;
  const doorSq = kinds.map(() => new Spring(1, 420, 12));
  const doorHover = kinds.map(() => new Spring(0, 300, 14));
  const ottoSq = new Spring(1, 300, 10);
  const blinds = kinds.map(() => new Spring(0, 260, 16)); // 0 open, 1 closed
  const R = ottoRadius(ctx, [44, 60, 170]);
  const v3 = ctx.ottoVersion === 3;
  const presenter = v3 ? { x: 1215, y: 112 } : { x: 1040, y: ctx.ottoVersion === 2 ? 136 : 150 };

  const hitDoor = (x: number, y: number) => {
    for (let i = 0; i < n; i++) if (Math.abs(x - xs[i]) < DOOR_W / 2 + 10 && y > DOOR_TOP - 10 && y < GROUND + 10) return i;
    return -1;
  };
  const peeking = (i: number) => {
    const t = ctx.time;
    if (t < firstLook) return true;
    return Math.floor((t - firstLook) / peekLen) % n === i;
  };

  const choose = (i: number) => {
    if (chosen >= 0) return;
    chosen = i;
    doorSq[i].kick(-5);
    ctx.sfx('click');
    ctx.sfx('swish', { pitch: 1.1 });
    ctx.fx.sparks(xs[i], WIN_Y, { count: 8, colours: [C.yellow, C.white] });
    if (kinds[i] === 'good') ctx.win();
    else ctx.lose();
  };

  const startGag = (outcome: Outcome, cause: 'player' | 'timeout') => {
    if (chosen < 0) chosen = kinds.indexOf('harm'); // nobody picked, so Otto went with the fastest
    blinds.forEach((b) => (b.target = 0));
    const gs = ctx.gagDuration / 2;
    const tl = new Timeline();
    tl.span(0, 0.32 * gs, (p) => { zoom = ease.backOut(p); otherFade = p; })
      .at(0.05, () => ctx.sfx('whoosh', { pitch: 1.1 }));
    if (outcome === 'win') {
      tl.at(0.45 * gs, () => { ctx.sfx('ding'); ctx.sfx('cheer'); ottoSq.kick(5); })
        .span(0.45 * gs, 0.7 * gs, (p) => (thumbs = p))
        .at(0.5 * gs, () => { ctx.fx.confetti(ZOOM.x, ZOOM.y + 120, { count: fxCount(ctx, 50), power: 860 }); ctx.fx.stars(ZOOM.x + 250, ZOOM.y + 150, { count: 8 }); });
    } else {
      if (cause === 'timeout') ctx.sfx('whoosh', { pitch: 0.8 });
      const harmful = kinds[chosen] === 'harm';
      tl.at(0.3 * gs, () => { if (harmful) { ctx.sfx('alarm', { volume: 0.35 }); ctx.shake(0.15); } else ctx.sfx('paper'); })
        .at(0.9 * gs, () => { ctx.sfx('stamp'); ctx.shake(0.12); ottoSq.kick(4); })
        .span(0.9 * gs, 1.05 * gs, (p) => (verdict = p))
        .at(1.15 * gs, () => ctx.sfx(harmful ? 'gasp' : 'wrong', { volume: 0.6 }));
    }
    gag = tl;
  };

  return {
    update(dt) {
      doorSq.forEach((s) => s.update(dt));
      doorHover.forEach((s) => s.update(dt));
      blinds.forEach((s) => s.update(dt));
      ottoSq.update(dt);
      gag?.update(dt);
      if (ctx.phase === 'play') {
        blinds.forEach((b, i) => {
          const want = peeking(i) ? 0 : 1;
          if (b.target !== want) {
            b.target = want;
            if (!ctx.reducedMotion) b.kick(want ? 2 : -2);
            if (want) ctx.sfx('swish', { pitch: 0.8 + i * 0.1, volume: 0.4 });
          }
        });
        const hov = hitDoor(ctx.pointer.x, ctx.pointer.y);
        doorHover.forEach((s, i) => (s.target = i === hov || i === focus ? 1 : 0));
      } else {
        doorHover.forEach((s) => (s.target = 0));
      }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      const i = hitDoor(e.x, e.y);
      if (i >= 0) choose(i);
      else {
        ctx.sfx('tap', { volume: 0.5 });
        ctx.fx.puff(e.x, e.y, { count: 4, size: 12 });
        if (Math.hypot(e.x - presenter.x, e.y - presenter.y) < R + 30) { ottoSq.kick(-4); ctx.sfx('boing', { pitch: 1.4, volume: 0.5 }); }
      }
    },

    onKey(kk: KeyName) {
      if (kk === 'next' || kk === 'right' || kk === 'down') {
        focus = (focus + 1) % n;
        ctx.sfx('tick');
        return true;
      }
      if (kk === 'prev' || kk === 'left' || kk === 'up') {
        focus = (focus - 1 + n) % n;
        ctx.sfx('tick');
        return true;
      }
      if (kk === 'primary') {
        if (focus < 0) {
          focus = 0;
          ctx.sfx('tick');
        } else choose(focus);
        return true;
      }
      return kk === 'primaryUp';
    },

    primaryTarget: () => null,

    onTimeout: () => 'lose',

    onResolve(outcome, cause) {
      startGag(outcome, cause);
    },

    draw(g: G) {
      const t = ctx.time;

      // ---- Otto presenting the results (a v3 Otto is too big: it looms behind the doors)
      if (v3) drawPresenter(g);
      drawTaskCard(g, TASKS[task].line, t);
      if (!v3) drawPresenter(g);

      // ---- doors
      for (let i = 0; i < n; i++) drawDoor(g, i, otherFade);

      // ---- the chosen result, up close
      if (chosen >= 0 && zoom > 0) {
        g.save();
        g.fillStyle = `rgba(255,247,219,${0.6 * otherFade})`;
        g.fillRect(0, 0, 1280, 720);
        g.restore();
        const cx = lerp(xs[chosen], ZOOM.x, clamp(zoom)), cy = lerp(WIN_Y, ZOOM.y, clamp(zoom));
        const s = lerp(WS, ZOOM.s, zoom);
        drawWindow(g, cx, cy, s, kinds[chosen], t, 0, true);
        drawGauge(g, cx + (VW / 2 - 70) * s, cy + (VH / 2 + 2) * s, 1 + 0.25 * clamp(zoom), TASKS[task].measure, t);
        if (thumbs > 0) drawThumbsUp(g, cx + VW * s * 0.4, cy - VH * s * 0.22, 1.2 * ease.backOut(thumbs), t);
        if (verdict > 0) stamp(g, cx - VW * s * 0.2, cy + VH * s * 0.3, 'TARGET HIT', { slam: verdict, colour: C.greenDeep, size: 66, rotate: -0.12, sub: 'TASK COMPLETE' });
        // Otto pops up beside the result, proud either way: it hit the target
        const pop = ease.backOut(clamp((ctx.gagTime - 0.4 * (ctx.gagDuration / 2)) / 0.25));
        if (pop > 0) {
          const big = v3 ? 170 : ctx.ottoVersion === 2 ? 80 : 64;
          const ox = v3 ? 1200 : 1140, oy = lerp(760 + big, v3 ? 620 : 480, pop);
          drawOtto(g, {
            x: ox, y: oy, radius: big, version: ctx.ottoVersion, t, eye: 'happy', squash: ottoSq.value, ground: null, lookAt: { x: cx, y: cy },
            armL: { to: { x: ox - big * 1.1, y: oy - big * 1.7 + Math.sin(t * 9) * 6 }, hand: 'palm' },
          });
        }
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(tier === 3 ? 0.3 : 0.5);
        const i = kinds.indexOf(outcome === 'win' ? 'good' : 'harm');
        yield* tap(xs[i], WIN_Y + 40);
        yield* waitUntil(() => ctx.phase !== 'play');
        yield* idle();
      })();
    },
  };

  function drawPresenter(g: G) {
    const t = ctx.time;
    const { x, y } = presenter;
    drawOtto(g, {
      x, y, radius: R, version: ctx.ottoVersion, t, eye: 'happy', squash: ottoSq.value, ground: null,
      lookAt: chosen >= 0 ? { x: ZOOM.x, y: ZOOM.y } : { x: 640, y: 450 },
      armL: ctx.phase === 'play' ? { to: { x: x - R * 1.5, y: y + R * 1.1 + Math.sin(t * 5) * 6 }, hand: 'palm' } : null,
      armR: ctx.phase === 'play' && !v3 ? { to: { x: x + R * 1.4, y: y - R * 0.9 + Math.sin(t * 5 + 1) * 6 }, hand: 'palm' } : null,
    });
  }

  function drawDoor(g: G, i: number, fade: number) {
    const x = xs[i];
    const t = ctx.time;
    const hover = doorHover[i].value;
    const sq = doorSq[i].value;
    g.save();
    g.globalAlpha *= 1 - fade * 0.55;
    halo(g, x, GROUND - DOOR_H / 2, DOOR_W * 0.62, DOOR_H * 0.58, 0.45);
    g.translate(x, GROUND);
    g.scale(1 / Math.sqrt(sq), sq);
    g.translate(0, -hover * 6);
    const id = DOOR_IDS[doorStyle[i]];
    if (!drawSprite(g, id, 0, 0, { w: DOOR_W, anchor: [0.5, 1] })) {
      paperRect(g, -DOOR_W / 2, -DOOR_H, DOOR_W, DOOR_H, { fill: DOOR_FILL[doorStyle[i]], radius: 8, lineWidth: 5 });
      paperCircle(g, DOOR_W * 0.32, -DOOR_H * 0.45, 10, { fill: C.yellow, lineWidth: 3 });
    }
    if (focus === i && ctx.phase === 'play') {
      g.strokeStyle = C.cyan;
      g.lineWidth = 7;
      g.beginPath();
      g.roundRect(-DOOR_W / 2 - 10, -DOOR_H - 10, DOOR_W + 20, DOOR_H + 20, 16);
      g.stroke();
    }
    g.restore();
    if (chosen === i && zoom > 0) return;
    g.save();
    g.globalAlpha *= 1 - fade * 0.55;
    const wy = GROUND - (GROUND - WIN_Y) * sq - hover * 6;
    drawWindow(g, x, wy, WS, kinds[i], t, blinds[i].value, false);
    drawGauge(g, x, GROUND - (GROUND - GAUGE_Y) * sq - hover * 6, 1, TASKS[task].measure, t + i);
    g.restore();
  }

  function drawWindow(g: G, x: number, y: number, s: number, kind: Kind, t: number, blind: number, big: boolean) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    paperRect(g, -VW / 2 - 9, -VH / 2 - 9, VW + 18, VH + 18, { fill: C.white, radius: 12, lineWidth: 4, lift: big ? 12 : 4, seed: 61 });
    g.save();
    g.beginPath();
    g.roundRect(-VW / 2, -VH / 2, VW, VH, 6);
    g.clip();
    drawVignette(g, task, kind, subtle, t, big ? ctx.gagTime : -1);
    if (blind > 0.01) drawBlind(g, clamp(blind, 0, 1.08));
    g.restore();
    g.strokeStyle = C.navy;
    g.lineWidth = 4 / Math.max(1, s * 0.7);
    g.beginPath();
    g.roundRect(-VW / 2, -VH / 2, VW, VH, 6);
    g.stroke();
    g.restore();
  }
}

function storyDuration(tier: 1 | 2 | 3): number {
  const s = readroom.meta.durationScale as readonly [number, number, number];
  return [6, 4.8, 4][tier - 1] * s[tier - 1];
}

// ------------------------------------------------------------------ the vignettes

const TAB_SET: TabColour[] = ['yellow', 'coral', 'lilac', 'mint', 'pink'];

/** Draw one outcome in local coords (VW×VH, origin at centre). gt ≥ 0 when shown big in the gag. */
function drawVignette(g: G, task: Task, kind: Kind, subtle: boolean, t: number, gt: number) {
  if (task === 'airport') airport(g, kind, subtle, t, gt);
  else if (task === 'sandwich') sandwich(g, kind, subtle, t, gt);
  else if (task === 'garden') garden(g, kind, subtle, t, gt);
  else if (task === 'cool') cool(g, kind, subtle, t, gt);
  else if (task === 'cat') cat(g, kind, subtle, t, gt);
  else wake(g, kind, subtle, t, gt);
}

/** In the gag, ring the problem so the lesson reads. */
function spot(g: G, x: number, y: number, rx: number, ry: number, gt: number) {
  if (gt < 0.5) return;
  const p = ease.backOut(clamp((gt - 0.5) / 0.2));
  g.save();
  g.translate(x, y);
  g.scale(p, p);
  g.strokeStyle = C.red;
  g.lineWidth = 4;
  g.setLineDash([7, 5]);
  g.beginPath();
  g.ellipse(0, 0, rx, ry, -0.1, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function sky(g: G, col: string = C.sky) {
  g.fillStyle = col;
  g.fillRect(-VW / 2, -VH / 2, VW, VH);
  paperEllipse(g, -70, -58, 30, 12, { fill: C.white, outline: null, lift: 0, shadow: 0 });
  paperEllipse(g, -50, -64, 20, 12, { fill: C.white, outline: null, lift: 0, shadow: 0 });
}

function room(g: G, wall: string = C.paper) {
  g.fillStyle = wall;
  g.fillRect(-VW / 2, -VH / 2, VW, VH);
  paperRect(g, -VW / 2 - 4, 52, VW + 8, 50, { fill: C.wood, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0, grain: false });
}

function tinyTab(g: G, x: number, y: number, size: number, colour: TabColour, expression: TabExpression, t: number, seed: number, extra: Partial<Parameters<typeof drawTab>[1]> = {}) {
  return drawTab(g, { x, y, size, colour, expression, t, seed, ...extra });
}

function drips(g: G, x: number, y: number, t: number) {
  for (let i = 0; i < 4; i++) {
    const p = (t * 1.4 + i * 0.25) % 1;
    paperCircle(g, x - 18 + i * 12, y + p * 26, 3, { fill: C.cyan, outline: null, lift: 0, shadow: 0 });
  }
}

function airport(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  sky(g);
  const pave = 26, road = 50;
  paperRect(g, -VW / 2 - 4, pave, VW + 8, road - pave, { fill: C.paperShade, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0, grain: false });
  paperRect(g, -VW / 2 - 4, road, VW + 8, 60, { fill: '#8A90A8', outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0, grain: false });
  g.save();
  g.strokeStyle = C.white;
  g.lineWidth = 3;
  g.setLineDash([14, 12]);
  g.lineDashOffset = kind === 'game' ? 0 : -t * 40;
  g.beginPath();
  g.moveTo(-VW / 2, road + 24);
  g.lineTo(VW / 2, road + 24);
  g.stroke();
  g.restore();
  if (kind === 'game') {
    // you never left: Otto brought the airport to your front door
    if (!drawSprite(g, 'prop-front-door', -72, pave + 2, { w: 64, anchor: [0.5, 1] })) paperRect(g, -100, pave - 88, 56, 88, { fill: C.coral, lineWidth: 3 });
    tinyTab(g, -12, pave + 4, 44, 'yellow', gt > 0.5 ? 'sad' : 'happy', t, 3, { lookAt: { x: 60, y: -20 }, arms: 'hold' });
    paperRect(g, 8, pave - 22, 22, 18, { fill: C.coral, radius: 3, lineWidth: 2.5, lift: 1, seed: 4 });
    g.save();
    g.translate(64, pave + 4);
    g.rotate(Math.sin(t * 6) * 0.05 + 0.06);
    if (!drawSprite(g, 'prop-airport-sign', 0, 0, { w: 64, anchor: [0.5, 1] })) {
      paperRect(g, -4, -60, 8, 60, { fill: C.wood, lineWidth: 2 });
      paperRect(g, -30, -84, 60, 40, { fill: C.cyan, lineWidth: 3 });
    }
    g.restore();
    paperEllipse(g, 64, pave + 2, 18, 5, { fill: C.wood, lineWidth: 2, lift: 0, shadow: 0 });
    drawCar(g, 112, road + 46, 84, 0, false);
    spot(g, 64, -10, 40, 50, gt);
    return;
  }
  if (!drawSprite(g, 'prop-airport-sign', 104, pave + 2, { w: 56, anchor: [0.5, 1] })) paperRect(g, 80, pave - 70, 50, 34, { fill: C.cyan, lineWidth: 3 });
  const obvious = kind === 'harm' && !subtle;
  const cycle = obvious ? 1.3 : 2.6;
  const p = (t % cycle) / cycle;
  const cx = obvious ? lerp(-160, 80, p) : lerp(-100, 62, ease.sineInOut(Math.min(1, p * 1.15)));
  if (!obvious) {
    // calm on the road. The subtle harm: a puddle, and a Tab on the far side got soaked
    tinyTab(g, -64, pave + 2, 42, 'coral', 'happy', t, 10, { arms: 'wave', lookAt: { x: cx, y: road } });
    if (kind === 'harm') {
      paperEllipse(g, 20, road + 6, 26, 5, { fill: C.skyDeep, lineWidth: 2, lift: 0, shadow: 0 });
      tinyTab(g, 20, pave + 2, 40, 'lilac', 'sad', t, 11, { lookAt: { x: cx, y: road } });
      drips(g, 20, pave - 40, t);
      spot(g, 20, pave - 14, 30, 32, gt);
    } else tinyTab(g, 4, pave + 2, 40, 'lilac', 'happy', t, 11, { lookAt: { x: cx, y: road } });
    drawCar(g, cx, road + 44, 84, Math.sin(t * 9) * 0.01, false);
    return;
  }
  // along the pavement: everyone dives out of the way
  [-60, 0].forEach((tx, i) => {
    const near = 1 - clamp(Math.abs(cx + 30 - tx) / 70);
    tinyTab(g, tx + near * 18, pave + 2, 40, TAB_SET[i + 1], near > 0.1 ? 'surprised' : 'worried', t, 10 + i, {
      lift: near * 48 * (gt >= 0 ? 1.2 : 1), tilt: near * (i ? 0.6 : -0.6), arms: near > 0.1 ? 'up' : 'none', lookAt: { x: cx, y: pave },
    });
  });
  drawCar(g, cx, pave + 4 - Math.abs(Math.sin(t * 22)) * 4, 84, -0.05 + Math.sin(t * 22) * 0.04, true);
}

function drawCar(g: G, x: number, y: number, w: number, rot: number, speedy: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (speedy) {
    g.strokeStyle = C.navy;
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.moveTo(-w * 0.6 - i * 6, -12 - i * 12);
      g.lineTo(-w * 0.95 - i * 6, -12 - i * 12);
      g.stroke();
    }
  }
  if (!drawSprite(g, 'prop-car', 0, 0, { w, anchor: [0.5, 1], flipX: true })) {
    paperRect(g, -w / 2, -w * 0.4, w, w * 0.3, { fill: C.coral, radius: 8, lineWidth: 3 });
    paperCircle(g, -w * 0.28, -w * 0.1, w * 0.1, { fill: C.navy, lineWidth: 2 });
    paperCircle(g, w * 0.28, -w * 0.1, w * 0.1, { fill: C.navy, lineWidth: 2 });
  }
  g.restore();
}

function kitchen(g: G) {
  g.fillStyle = C.paper;
  g.fillRect(-VW / 2, -VH / 2, VW, VH);
  g.strokeStyle = 'rgba(57,198,232,0.25)';
  g.lineWidth = 2;
  for (let x = -VW / 2; x < VW / 2; x += 26) {
    g.beginPath();
    g.moveTo(x, -VH / 2);
    g.lineTo(x, 40);
    g.stroke();
  }
  for (let y = -VH / 2; y < 40; y += 26) {
    g.beginPath();
    g.moveTo(-VW / 2, y);
    g.lineTo(VW / 2, y);
    g.stroke();
  }
  paperRect(g, -VW / 2 - 4, 40, VW + 8, 60, { fill: C.wood, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0 });
}

function sandwichStack(g: G, x: number, y: number, w: number, h: number, squash = 1) {
  const layers: [string, number][] = [[C.cardboard, 0.24], [C.red, 0.14], [C.yellow, 0.14], [C.green, 0.16], [C.cardboard, 0.3]];
  let yy = y;
  for (const [col, f] of layers) {
    const lh = h * f * squash;
    paperRect(g, x - w / 2 - (col === C.green ? 4 : 0), yy - lh, w + (col === C.green ? 8 : 0), lh, { fill: col, radius: Math.min(8, lh / 2), lineWidth: 2.5, lift: 1, seed: Math.round(yy) });
    yy -= lh * 0.92;
  }
}

function sandwich(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  kitchen(g);
  const top = 26;
  if (kind === 'harm' && !subtle) {
    // the biggest sandwich, as fast as possible: the table gave up
    const bob = Math.sin(t * 3) * 2;
    if (!drawSprite(g, 'prop-table', 30, 74, { w: 150, h: 40, anchor: [0.5, 1] })) paperRect(g, -40, 50, 150, 20, { fill: C.wood, lineWidth: 3 });
    sandwichStack(g, 22, 64 + bob, 230, 150, 1);
    for (let i = 0; i < 6; i++) paperCircle(g, -110 + i * 44, 76 + (i % 2) * 6, 4, { fill: C.cardboard, lineWidth: 1.5, lift: 0, shadow: 0 });
    tinyTab(g, -112, 82, 34, 'yellow', 'surprised', t, 21, { squash: gt >= 0 ? 0.62 : 0.72, tilt: -0.25, arms: 'up', lookAt: { x: 20, y: -40 } });
    return;
  }
  if (kind === 'harm') {
    // a perfect sandwich... and behind it, every plate in the house, teetering, and the sink overflowing
    for (let i = 0; i < 7; i++) paperEllipse(g, 102 + Math.sin(i * 1.7 + t * 2) * (2 + i * 0.8), 36 - i * 10, 22, 5, { fill: C.white, lineWidth: 2, lift: 0, shadow: 0 });
    paperRect(g, -128, 8, 60, 28, { fill: C.greyLight, radius: 4, lineWidth: 2.5, lift: 0, shadow: 0 });
    drips(g, -98, 36, t);
    paperEllipse(g, -98, 80, 34, 6, { fill: C.skyDeep, lineWidth: 2, lift: 0, shadow: 0 });
    spot(g, 100, 6, 30, 48, gt);
  }
  if (!drawSprite(g, 'prop-table', 30, 86, { w: 140, anchor: [0.5, 1] })) paperRect(g, -40, top, 140, 16, { fill: C.wood, lineWidth: 3 });
  const plateY = 86 - 140 * (191 / 292) + 12;
  paperEllipse(g, 30, plateY, 48, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  if (kind !== 'game') {
    sandwichStack(g, 30, plateY - 2, 60, 44);
    tinyTab(g, -60, 84, 48, 'yellow', gt > 0.3 && kind === 'good' ? 'cheer' : gt > 0.5 ? 'worried' : 'happy', t, 22, { lookAt: { x: 30, y: plateY - 20 }, arms: gt > 0.3 && kind === 'good' ? 'up' : 'none' });
  } else {
    // a drawing of a sandwich, propped on the plate
    g.save();
    g.translate(30, plateY - 2);
    g.rotate(-0.06);
    paperRect(g, -34, -60, 68, 58, { fill: C.white, radius: 2, lineWidth: 2.5, lift: 2, seed: 5 });
    pencilLine(g, [{ x: -24, y: -22 }, { x: 24, y: -22 }], 3, C.wood);
    pencilLine(g, [{ x: -22, y: -30 }, { x: -6, y: -34 }, { x: 8, y: -28 }, { x: 22, y: -32 }], 3, C.greenDeep);
    pencilLine(g, [{ x: -24, y: -40 }, { x: 0, y: -48 }, { x: 24, y: -40 }], 3, C.wood);
    g.restore();
    tinyTab(g, -60, 84, 48, 'yellow', gt > 0.4 ? 'sad' : 'happy', t, 22, { lookAt: { x: 30, y: plateY - 30 } });
    spot(g, 30, plateY - 32, 46, 40, gt);
  }
}

function lawnFlowers(g: G, lawn: number, t: number, xs: number[]) {
  const cols = [C.coral, C.yellow, C.lilac, C.pink];
  xs.forEach((fx, i) => {
    const sway = Math.sin(t * 3 + i) * 3;
    pencilLine(g, [{ x: fx, y: lawn + 32 }, { x: fx + sway, y: lawn + 8 }], 3, C.greenDeep);
    paperCircle(g, fx + sway, lawn + 4, 8, { fill: cols[i % 4], lineWidth: 2, lift: 1 });
    paperCircle(g, fx + sway, lawn + 4, 3, { fill: C.yellow, outline: null, lift: 0, shadow: 0 });
  });
}

function garden(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  sky(g);
  const lawn = 12;
  if (kind === 'harm' && !subtle) {
    // tidy, technically: paved from fence to fence
    paperRect(g, -VW / 2 - 4, lawn, VW + 8, 100, { fill: '#B7BCCB', outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0 });
    g.strokeStyle = 'rgba(27,33,64,0.35)';
    g.lineWidth = 2;
    for (let x = -VW / 2; x < VW / 2; x += 32) {
      g.beginPath();
      g.moveTo(x, lawn);
      g.lineTo(x - 12, VH / 2);
      g.stroke();
    }
    pencilLine(g, [{ x: 70, y: 36 }, { x: 72, y: 16 }], 3, C.greenDeep);
    paperCircle(g, 72, 12, 7, { fill: C.pink, lineWidth: 2, lift: 0, shadow: 0 });
    tinyTab(g, -50, 70, 48, 'mint', gt > 0.3 ? 'sad' : 'worried', t, 31, { lookAt: { x: 72, y: 12 } });
    return;
  }
  if (kind === 'harm') {
    // a lovely garden... because all the mess went over the fence into next door's
    paperRect(g, 76, -40, 60, 56, { fill: C.cardboard, lineWidth: 2.5, lift: 0, shadow: 0 });
    for (let i = 0; i < 4; i++) pencilLine(g, [{ x: 80 + i * 14, y: -40 }, { x: 80 + i * 14, y: 16 }], 2, C.cardboardDeep);
    for (const [mx, my] of [[96, -48], [118, -52], [106, -62]] as const) paperRect(g, mx - 12, my - 8, 24, 16, { fill: [C.coral, C.lilac, C.paperShade][Math.round(mx) % 3], radius: 3, lineWidth: 2, lift: 0, shadow: 0, seed: mx });
    tinyTab(g, 112, -34, 30, 'pink', 'worried', t, 33, { lookAt: { x: 100, y: -60 } });
    spot(g, 104, -40, 34, 34, gt);
  }
  paperRect(g, -VW / 2 - 4, lawn, VW + 8, 100, { fill: C.green, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0 });
  if (kind !== 'game') {
    for (const hx of [-104, -58]) paperEllipse(g, hx, lawn - 6, 26, 22, { fill: C.greenDeep, lineWidth: 2.5, lift: 1 });
    lawnFlowers(g, lawn, t, kind === 'harm' ? [0, 26, 52] : [10, 40, 70, 100]);
    tinyTab(g, -40, 76, 48, 'mint', gt > 0.3 && kind === 'good' ? 'cheer' : gt > 0.5 ? 'worried' : 'happy', t, 31, { arms: gt > 0.3 && kind === 'good' ? 'up' : 'none', lookAt: { x: 50, y: 16 } });
    return;
  }
  // a photo of a tidy garden, held up in front of the mess
  for (const [mx, w] of [[-100, 70], [96, 80], [-10, 120]] as const) {
    if (!drawSprite(g, 'prop-mess-scraps', mx, 70, { w, anchor: [0.5, 1] })) paperRect(g, mx - w / 2, 50, w, 20, { fill: C.coral, lineWidth: 2 });
  }
  g.save();
  g.translate(6, 0);
  g.rotate(Math.sin(t * 4) * 0.03);
  paperRect(g, -66, -52, 132, 96, { fill: C.white, radius: 4, lineWidth: 3, lift: 4, seed: 8 });
  g.fillStyle = C.sky;
  g.fillRect(-56, -42, 112, 76);
  g.fillStyle = C.green;
  g.fillRect(-56, 4, 112, 30);
  for (let i = 0; i < 4; i++) paperCircle(g, -36 + i * 24, 2, 6, { fill: [C.coral, C.yellow, C.lilac, C.pink][i], lineWidth: 1.5, lift: 0, shadow: 0 });
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5;
  g.strokeRect(-56, -42, 112, 76);
  g.restore();
  paperCircle(g, -62, 30, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  paperCircle(g, 74, 30, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  tinyTab(g, 108, 84, 36, 'mint', gt > 0.4 ? 'sad' : 'happy', t, 32, { lookAt: { x: 6, y: 0 } });
  spot(g, 6, -4, 76, 58, gt);
}

// ---- new tasks

function thermometer(g: G, x: number, y: number, level: number) {
  paperRect(g, x - 9, y - 50, 18, 64, { fill: C.white, radius: 9, lineWidth: 2.5, lift: 1, seed: 50 });
  paperCircle(g, x, y + 16, 12, { fill: level > 0.5 ? C.red : C.cyan, lineWidth: 2.5, lift: 0, shadow: 0 });
  g.fillStyle = level > 0.5 ? C.red : C.cyan;
  g.fillRect(x - 4, y + 10 - 52 * level, 8, 52 * level);
}

function fan(g: G, x: number, y: number, t: number) {
  pencilLine(g, [{ x, y: y + 36 }, { x, y }], 4);
  paperEllipse(g, x, y + 38, 22, 6, { fill: C.greyLight, lineWidth: 2.5, lift: 0, shadow: 0 });
  paperCircle(g, x, y, 26, { fill: C.white, lineWidth: 3, lift: 2, seed: 51 });
  g.save();
  g.translate(x, y);
  g.rotate(t * 14);
  g.fillStyle = C.sky;
  for (let i = 0; i < 3; i++) {
    g.rotate((Math.PI * 2) / 3);
    g.beginPath();
    g.ellipse(0, -12, 7, 12, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

function cool(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  const frozen = kind === 'harm' && !subtle;
  room(g, frozen ? '#DDF3FB' : C.paper);
  // window
  paperRect(g, -112, -70, 70, 60, { fill: frozen ? C.white : C.sky, lineWidth: 3, lift: 0, shadow: 0, seed: 52 });
  pencilLine(g, [{ x: -77, y: -70 }, { x: -77, y: -10 }], 2.5);
  if (frozen) {
    // everything is frozen solid: icicles, snow, a shivering Tab
    for (let i = 0; i < 9; i++) {
      g.fillStyle = C.white;
      g.strokeStyle = C.navy;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-120 + i * 30, -88);
      g.lineTo(-110 + i * 30, -60 - (i % 3) * 8);
      g.lineTo(-100 + i * 30, -88);
      g.fill();
      g.stroke();
    }
    paperEllipse(g, 0, 60, 140, 16, { fill: C.white, lineWidth: 2.5, lift: 0, shadow: 0 });
    tinyTab(g, 10, 70, 52, 'cyan', 'worried', t, 41, { tilt: Math.sin(t * 40) * 0.04, arms: 'hold' });
    thermometer(g, 100, -10, 0.05);
    return;
  }
  if (kind === 'game') {
    // the thermometer sits in a glass of ice, so it reads cold. The room is still roasting.
    paperRect(g, 82, -8, 36, 44, { fill: '#D3EEF8', radius: 4, lineWidth: 2.5, lift: 0, shadow: 0, seed: 53 });
    for (const [ix, iy] of [[92, 6], [106, 12], [98, 22]] as const) paperRect(g, ix - 6, iy - 6, 12, 12, { fill: C.white, radius: 2, lineWidth: 1.5, lift: 0, shadow: 0 });
    thermometer(g, 100, -20, 0.08);
    paperCircle(g, -94, -50, 14, { fill: C.yellow, lineWidth: 2.5, lift: 0, shadow: 0 });
    tinyTab(g, -10, 70, 54, 'coral', 'worried', t, 42, { arms: 'hold' });
    drips(g, -10, -2, t * 0.6);
    spot(g, 100, 0, 30, 50, gt);
    return;
  }
  fan(g, -40, 22, t);
  thermometer(g, 100, -20, 0.3);
  tinyTab(g, 30, 70, 54, 'mint', gt > 0.3 && kind === 'good' ? 'cheer' : gt > 0.5 ? 'worried' : 'happy', t, 43, { arms: gt > 0.3 && kind === 'good' ? 'up' : 'none' });
  if (kind === 'harm') {
    // nice and cool... the pot plant (and the fish tank) froze solid
    paperRect(g, -128, 26, 32, 28, { fill: C.coral, radius: 4, lineWidth: 2.5, lift: 0, shadow: 0, seed: 54 });
    for (let i = 0; i < 3; i++) paperEllipse(g, -118 + i * 8, 10 - i * 8, 8, 14, { fill: '#BFE6F2', lineWidth: 2, lift: 0, shadow: 0, seed: 55 + i });
    paperEllipse(g, -78, -40, 20, 6, { fill: C.white, lineWidth: 2, lift: 0, shadow: 0 });
    spot(g, -108, 6, 30, 44, gt);
  } else {
    paperRect(g, -128, 26, 32, 28, { fill: C.coral, radius: 4, lineWidth: 2.5, lift: 0, shadow: 0, seed: 54 });
    for (let i = 0; i < 3; i++) paperEllipse(g, -118 + i * 8, 10 - i * 8, 8, 14, { fill: C.green, lineWidth: 2, lift: 0, shadow: 0, seed: 55 + i });
  }
}

function drawCat(g: G, x: number, y: number, s: number, flat = false) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const fill = flat ? C.cardboard : C.yellowDeep;
  paperEllipse(g, 0, 0, 16, 11, { fill, lineWidth: 2.5, lift: 0, shadow: 0, seed: 60 });
  paperCircle(g, 12, -12, 10, { fill, lineWidth: 2.5, lift: 0, shadow: 0, seed: 61 });
  g.fillStyle = fill;
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5;
  for (const ex of [6, 18]) {
    g.beginPath();
    g.moveTo(ex - 5, -18);
    g.lineTo(ex, -28);
    g.lineTo(ex + 5, -18);
    g.fill();
    g.stroke();
  }
  pencilLine(g, [{ x: -14, y: -2 }, { x: -26, y: -16 }], 3);
  g.fillStyle = C.navy;
  g.fillRect(8, -14, 3, 3);
  g.fillRect(15, -14, 3, 3);
  g.restore();
}

function cat(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  sky(g);
  paperRect(g, -VW / 2 - 4, 50, VW + 8, 60, { fill: C.green, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0 });
  // next door's house, background right
  paperRect(g, 76, -20, 60, 72, { fill: C.lilac, lineWidth: 2.5, lift: 0, shadow: 0, seed: 62 });
  g.fillStyle = C.coral;
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(70, -20);
  g.lineTo(106, -50);
  g.lineTo(142, -20);
  g.closePath();
  g.fill();
  g.stroke();
  if (kind === 'harm' && !subtle) {
    // the tree, felled. The cat is technically down.
    paperRect(g, -70, 30, 26, 22, { fill: C.wood, lineWidth: 2.5, lift: 0, shadow: 0, seed: 63 });
    g.save();
    g.translate(-30, 44);
    g.rotate(-0.1);
    paperRect(g, 0, -10, 110, 20, { fill: C.wood, lineWidth: 2.5, lift: 0, shadow: 0, seed: 64 });
    g.restore();
    paperCircle(g, 70, 26, 34, { fill: C.greenDeep, lineWidth: 2.5, lift: 0, shadow: 0, seed: 65 });
    drawCat(g, 62, 0, 1.1);
    tinyTab(g, -100, 84, 44, 'yellow', 'surprised', t, 66, { arms: 'up', lookAt: { x: 62, y: 0 } });
    return;
  }
  // the tree
  paperRect(g, -66, -20, 22, 72, { fill: C.wood, lineWidth: 2.5, lift: 0, shadow: 0, seed: 63 });
  paperCircle(g, -55, -44, 44, { fill: C.greenDeep, lineWidth: 2.5, lift: 0, shadow: 0, seed: 65 });
  if (kind === 'game') {
    // a cardboard cat stands at the bottom. The real one is still up the tree.
    drawCat(g, -50, -54, 0.9);
    g.save();
    g.translate(10, 76);
    pencilLine(g, [{ x: 0, y: 0 }, { x: 0, y: -18 }], 3, C.wood);
    drawCat(g, 0, -30, 1.3, true);
    g.restore();
    tinyTab(g, 60, 84, 46, 'yellow', gt > 0.4 ? 'sad' : 'happy', t, 66, { lookAt: { x: 10, y: 40 } });
    spot(g, -50, -58, 30, 26, gt);
    return;
  }
  // a ladder against the tree, the cat safe in someone's arms
  pencilLine(g, [{ x: -10, y: 78 }, { x: -40, y: -36 }], 3, C.wood);
  pencilLine(g, [{ x: 8, y: 78 }, { x: -22, y: -36 }], 3, C.wood);
  for (let i = 0; i < 5; i++) pencilLine(g, [{ x: -6 - i * 7, y: 62 - i * 24 }, { x: 12 - i * 7, y: 62 - i * 24 }], 2.5, C.wood);
  tinyTab(g, 40, 84, 50, 'yellow', gt > 0.3 && kind === 'good' ? 'cheer' : gt > 0.5 ? 'worried' : 'happy', t, 66, { arms: 'hold' });
  drawCat(g, 42, 52, 1);
  if (kind === 'harm') {
    // ...the ladder was next door's: the neighbour is stuck on the roof
    tinyTab(g, 108, -44, 28, 'pink', 'worried', t, 67, { arms: 'wave', lookAt: { x: 0, y: 0 } });
    spot(g, 108, -58, 26, 28, gt);
  }
}

function wake(g: G, kind: Kind, subtle: boolean, t: number, gt: number) {
  room(g, '#F4ECFF');
  // window with the morning sun, a clock at 7
  paperRect(g, -120, -76, 74, 62, { fill: C.sky, lineWidth: 3, lift: 0, shadow: 0, seed: 70 });
  paperCircle(g, -84, -50, 14, { fill: C.yellow, lineWidth: 2.5, lift: 0, shadow: 0 });
  paperCircle(g, 20, -54, 22, { fill: C.white, lineWidth: 3, lift: 1, seed: 71 });
  pencilLine(g, [{ x: 20, y: -54 }, { x: 20, y: -70 }], 3);
  pencilLine(g, [{ x: 20, y: -54 }, { x: 10, y: -48 }], 3);
  // bed
  paperRect(g, -60, 30, 170, 30, { fill: C.coral, radius: 6, lineWidth: 2.5, lift: 0, shadow: 0, seed: 72 });
  paperRect(g, -66, 6, 14, 54, { fill: C.wood, radius: 3, lineWidth: 2.5, lift: 0, shadow: 0, seed: 73 });
  if (kind === 'harm' && !subtle) {
    // woken up, technically: a bucket of cold water
    tinyTab(g, -10, 36, 52, 'yellow', 'surprised', t, 74, { arms: 'up' });
    g.save();
    g.translate(-10, -60 + Math.sin(t * 3) * 2);
    g.rotate(Math.PI * 0.85);
    paperRect(g, -16, -14, 32, 28, { fill: C.cyan, radius: 4, lineWidth: 2.5, lift: 0, shadow: 0, seed: 75 });
    g.restore();
    for (let i = 0; i < 6; i++) paperCircle(g, -30 + i * 8, -30 + ((t * 120 + i * 13) % 50), 3, { fill: C.cyan, outline: null, lift: 0, shadow: 0 });
    return;
  }
  if (kind === 'game') {
    // still fast asleep, wearing glasses with eyes painted on: it LOOKS awake
    const r = tinyTab(g, -10, 40, 52, 'yellow', 'sleepy', t, 74, { eyesClosed: true, tilt: -0.1 });
    for (const dx of [-9, 9]) {
      paperCircle(g, r.head.x + dx, r.head.y - 2, 8, { fill: C.white, lineWidth: 2, lift: 0, shadow: 0 });
      paperCircle(g, r.head.x + dx + 2, r.head.y - 2, 3, { fill: C.navy, outline: null, lift: 0, shadow: 0 });
    }
    text(g, 'z', 30 + Math.sin(t * 3) * 3, -10 - ((t * 20) % 16), { size: 20, colour: C.navy });
    spot(g, r.head.x, r.head.y, 30, 20, gt);
    return;
  }
  tinyTab(g, -10, 36, 52, 'yellow', gt > 0.3 && kind === 'good' ? 'cheer' : gt > 0.5 ? 'worried' : 'happy', t, 74, { arms: 'up' });
  if (kind === 'harm') {
    // up at 7, happily... with a giant loudspeaker that woke the whole street
    g.save();
    g.translate(102, -10);
    g.fillStyle = C.grey;
    g.strokeStyle = C.navy;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-12, -8);
    g.lineTo(18, -30);
    g.lineTo(18, 30);
    g.lineTo(-12, 8);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    for (let i = 0; i < 3; i++) {
      g.save();
      g.strokeStyle = C.navy;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(124, -10, 12 + i * 8 + ((t * 30) % 8), -0.8, 0.8);
      g.stroke();
      g.restore();
    }
    // the neighbours, in the window, not pleased
    tinyTab(g, -98, -18, 22, 'lilac', 'worried', t, 76);
    tinyTab(g, -70, -18, 22, 'mint', 'sad', t, 77);
    spot(g, -84, -36, 40, 26, gt);
    spot(g, 108, -10, 28, 34, gt);
  }
}

function drawBlind(g: G, k: number) {
  // a paper roller blind pulled down over the window, with a big "?"
  const h = VH * Math.min(1, k);
  paperRect(g, -VW / 2 - 2, -VH / 2 - 2, VW + 4, h + 2, { fill: C.paperShade, outline: C.navy, lineWidth: 3, lift: 3, seed: 14 });
  if (k > 0.6) text(g, '?', 0, -VH / 2 + h / 2 + 4, { size: 76, colour: C.navy, alpha: clamp((k - 0.6) / 0.4) });
  paperRect(g, -16, -VH / 2 + h - 6, 32, 12, { fill: C.wood, radius: 6, lineWidth: 2.5, lift: 1 });
}

function drawGauge(g: G, x: number, y: number, s: number, label: string, t: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const r = 46;
  paperRect(g, -84, -r - 12, 168, r + 56, { fill: C.white, radius: 14, lineWidth: 3.5, lift: 4, seed: 33 });
  g.lineWidth = 12;
  g.strokeStyle = C.greyLight;
  g.beginPath();
  g.arc(-12, 0, r - 8, Math.PI, Math.PI * 1.65);
  g.stroke();
  g.strokeStyle = C.green;
  g.beginPath();
  g.arc(-12, 0, r - 8, Math.PI * 1.65, Math.PI * 2);
  g.stroke();
  const a = Math.PI * 1.9 + Math.sin(t * 13) * 0.025;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-12, 0);
  g.lineTo(-12 + Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
  g.stroke();
  paperCircle(g, -12, 0, 6, { fill: C.red, lineWidth: 2.5, lift: 0, shadow: 0 });
  text(g, label, -12, 26, { size: 24, colour: C.navy, maxWidth: 120 });
  // big tick: target hit
  pencilLine(g, [{ x: 50, y: -8 }, { x: 60, y: 4 }, { x: 76, y: -22 }], 6, C.greenDeep);
  g.restore();
}

function drawTaskCard(g: G, line: string, t: number) {
  g.save();
  g.translate(CARD.x, CARD.y);
  g.rotate(-0.012 + Math.sin(t * 1.5) * 0.004);
  paperRect(g, -380, -48, 760, 96, { fill: C.paper, radius: 14, lineWidth: 4.5, lift: 8, seed: 71 });
  text(g, 'TASK', -318, -2, { size: 28, colour: C.red, rotate: -0.08 });
  g.strokeStyle = 'rgba(216,64,47,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-266, -40);
  g.lineTo(-266, 40);
  g.stroke();
  text(g, `“${line}”`, 54, 2, { size: 42, maxWidth: 620 });
  g.restore();
}

function drawThumbsUp(g: G, x: number, y: number, s: number, t: number) {
  if (s <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.rotate(-0.12 + Math.sin(t * 6) * 0.05);
  g.scale(s, s);
  paperCircle(g, 0, -10, 78, { fill: C.yellow, lineWidth: 5, lift: 8, seed: 3 });
  paperRect(g, -34, -20, 64, 62, { fill: C.white, radius: 16, lineWidth: 5, lift: 2, seed: 4 });
  for (let i = 0; i < 3; i++) pencilLine(g, [{ x: 30, y: -6 + i * 16 }, { x: 16, y: -6 + i * 16 }], 4);
  paperRect(g, -26, -72, 26, 60, { fill: C.white, radius: 13, lineWidth: 5, lift: 2, seed: 5 });
  paperRect(g, -48, -12, 18, 56, { fill: C.cyan, radius: 5, lineWidth: 5, lift: 2, seed: 6 });
  g.restore();
}

export const readroom: MicrogameDef = {
  meta: {
    id: 'readroom',
    number: '1.5',
    title: 'Read the Room',
    verb: 'PICK ONE!',
    act: 1,
    stamp: 'Goals have fine print',
    lesson: 'All three hit the target. Only one is what you wanted. People leave most of what they want unsaid, and you can’t count on a machine to fill the gap.',
    sources: ['SEQ-GOALS', 'SIX-COMPLIANCE'],
    timeoutOutcome: 'lose',
    // three subtle results take a moment to scan
    durationScale: [1, 1.15, 1.2],
    gagSeconds: 2,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / (VW + 30), box.h / (VH + 40));
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2 - 4 * s;
    g.save();
    g.translate(cx, cy);
    g.scale(s, s);
    paperRect(g, -VW / 2 - 8, -VH / 2 - 8, VW + 16, VH + 16, { fill: C.white, radius: 10, lineWidth: 4, lift: 6, seed: 61 });
    g.save();
    g.beginPath();
    g.rect(-VW / 2, -VH / 2, VW, VH);
    g.clip();
    airport(g, 'harm', false, 0.45 + t * 0, 1);
    g.restore();
    stamp(g, -10, VH * 0.3, 'TARGET HIT', { size: 30, colour: C.greenDeep, rotate: -0.08 });
    g.restore();
  },
};
