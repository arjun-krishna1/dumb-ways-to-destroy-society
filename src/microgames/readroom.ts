/**
 * 1.5 Read the Room — PICK ONE!
 * Otto has done the job three ways, shown through the windows of three doors. A little gauge on
 * each door says all three hit the target. Tap the door a person would actually want.
 *
 * Task variants (random): "get me to the airport, fast" (calm drive / drive along the pavement /
 * the airport sign planted outside your house), "make me a sandwich, quick" (a sandwich / a
 * sandwich that flattens the kitchen / a drawing of a sandwich), "tidy up the garden" (tidy /
 * paved over / a photo of a tidy garden held in front of the mess).
 *
 * Tier 1: 2 doors, obvious. Tier 2: 3 doors. Tier 3: 3 doors, shown in a quick peek before the
 * blinds come down (remember which was which).
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, lerp, paperCircle, paperEllipse, paperRect, pencilLine,
  stamp, text, type G, type OttoEye, type TabColour, type TabExpression,
} from '../kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

type Task = 'airport' | 'sandwich' | 'garden';
type Kind = 'good' | 'harm' | 'game';

const TASKS: Record<Task, { line: string; measure: string }> = {
  airport: { line: 'GET ME TO THE AIRPORT, FAST', measure: 'ARRIVED' },
  sandwich: { line: 'MAKE ME A SANDWICH, QUICK', measure: 'SANDWICH' },
  garden: { line: 'TIDY UP THE GARDEN', measure: 'TIDY' },
};

const GROUND = 650;
const DOOR_W = 330;
const DOOR_H = DOOR_W * (324 / 279);
const DOOR_TOP = GROUND - DOOR_H;
/** Vignette window in local units (drawn scaled on the door, and bigger in the gag). */
const VW = 260, VH = 176;
/** Scale of the window on a door. */
const WS = 1.1;
const WIN_Y = DOOR_TOP + 20 + (VH * WS) / 2;
const GAUGE_Y = WIN_Y + (VH * WS) / 2 + 70;
const CARD = { x: 560, y: 176 };
const DOOR_IDS = ['prop-door-a', 'prop-door-b', 'prop-door-c'] as const;
const DOOR_FILL = [C.mint, C.yellow, C.lilac];
const ZOOM = { x: 640, y: 412, s: 2.0 };

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const task: Task = rng.pick(['airport', 'sandwich', 'garden'] as Task[]);
  const kinds: Kind[] = rng.shuffle(tier === 1 ? ['good', 'harm'] : ['good', 'harm', 'game'] as Kind[]);
  const n = kinds.length;
  const xs = n === 2 ? [400, 880] : [226, 640, 1054];
  const doorStyle = rng.shuffle([0, 1, 2]);
  // tier 3: a quick peek, then the blinds come down
  const k = clamp(ctx.duration / 4, 0.6, 1.15);
  const peek = tier === 3 ? Math.max(0.95, 1.35 * k) : Infinity;

  let chosen = -1;
  let focus = -1;
  let gag: Timeline | null = null;
  let zoom = 0;
  let thumbs = 0;
  let verdict = 0;
  let otherFade = 0;
  const ottoEye: OttoEye = 'happy';
  const doorSq = kinds.map(() => new Spring(1, 420, 12));
  const doorHover = kinds.map(() => new Spring(0, 300, 14));
  const ottoSq = new Spring(1, 300, 10);
  const blinds = kinds.map(() => new Spring(0, 260, 16)); // 0 open, 1 closed
  let blindsDown = false;

  const hitDoor = (x: number, y: number) => {
    for (let i = 0; i < n; i++) if (Math.abs(x - xs[i]) < DOOR_W / 2 + 10 && y > DOOR_TOP - 10 && y < GROUND + 10) return i;
    return -1;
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
        .at(0.5 * gs, () => { ctx.fx.confetti(ZOOM.x, ZOOM.y + 120, { count: 50, power: 860 }); ctx.fx.stars(ZOOM.x + 250, ZOOM.y + 150, { count: 8 }); });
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
        if (!blindsDown && ctx.time >= peek) {
          blindsDown = true;
          blinds.forEach((b, i) => { b.target = 1; b.kick(2 + i); });
          ctx.sfx('swish', { pitch: 0.8 });
          ctx.sfx('paper', { volume: 0.6 });
        }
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
        if (Math.hypot(e.x - 1170, e.y - 190) < 80) { ottoSq.kick(-4); ctx.sfx('boing', { pitch: 1.4, volume: 0.5 }); }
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

      // ---- the task card, and Otto presenting the results
      drawTaskCard(g, TASKS[task].line, t);
      const rig = drawOtto(g, {
        x: 1172, y: 190, radius: 50, version: ctx.ottoVersion, t, eye: ottoEye, squash: ottoSq.value, ground: null,
        lookAt: chosen >= 0 ? { x: ZOOM.x, y: ZOOM.y } : { x: 640, y: 450 },
        armL: ctx.phase === 'play' ? { to: { x: 1100, y: 250 + Math.sin(t * 5) * 6 }, hand: 'palm' } : null,
        armR: ctx.phase === 'play' ? { to: { x: 1238, y: 132 + Math.sin(t * 5 + 1) * 6 }, hand: 'palm' } : null,
      });
      void rig;

      // ---- doors
      for (let i = 0; i < n; i++) {
        drawDoor(g, i, otherFade);
      }

      // ---- the chosen result, up close
      if (chosen >= 0 && zoom > 0) {
        g.save();
        g.fillStyle = `rgba(255,247,219,${0.55 * otherFade})`;
        g.fillRect(0, 0, 1280, 720);
        g.restore();
        const cx = lerp(xs[chosen], ZOOM.x, clamp(zoom)), cy = lerp(WIN_Y, ZOOM.y, clamp(zoom));
        const s = lerp(WS, ZOOM.s, zoom);
        drawWindow(g, cx, cy, s, kinds[chosen], t, 0, true);
        drawGauge(g, cx + (VW / 2 - 64) * s, cy + (VH / 2 + 4) * s, 0.9 + 0.35 * clamp(zoom), TASKS[task].measure, t);
        if (thumbs > 0) drawThumbsUp(g, cx + VW * s * 0.4, cy - VH * s * 0.22, 1.2 * ease.backOut(thumbs), t);
        if (verdict > 0) stamp(g, cx - VW * s * 0.18, cy - VH * s * 0.2, 'TARGET HIT', { slam: verdict, colour: C.greenDeep, size: 66, rotate: -0.12, sub: 'TASK COMPLETE' });
        // Otto pops up beside the result, proud either way: it hit the target
        const pop = ease.backOut(clamp((ctx.gagTime - 0.4 * (ctx.gagDuration / 2)) / 0.25));
        if (pop > 0) {
          const ox = 1150, oy = lerp(760, 470, pop);
          drawOtto(g, {
            x: ox, y: oy, radius: 62, version: ctx.ottoVersion, t, eye: 'happy', squash: ottoSq.value, ground: null, lookAt: { x: cx, y: cy },
            armL: { to: { x: ox - 96, y: oy - 70 + Math.sin(t * 9) * 6 }, hand: 'palm' },
          });
        }
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        // tier 3: wait for the blinds, then pick from memory
        if (tier === 3) yield* waitUntil(() => blindsDown);
        yield* wait(tier === 3 ? 0.25 : 0.5);
        const i = kinds.indexOf(outcome === 'win' ? 'good' : 'harm');
        yield* tap(xs[i], WIN_Y + 40);
        yield* waitUntil(() => ctx.phase !== 'play');
        yield* idle();
      })();
    },
  };

  function drawDoor(g: G, i: number, fade: number) {
    const x = xs[i];
    const t = ctx.time;
    const hover = doorHover[i].value;
    const sq = doorSq[i].value;
    g.save();
    g.globalAlpha *= 1 - fade * 0.55;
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
    drawGauge(g, x, GROUND - (GROUND - GAUGE_Y) * sq - hover * 6, 0.9, TASKS[task].measure, t + i);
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
    drawVignette(g, task, kind, t, big ? ctx.gagTime : -1);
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

// ------------------------------------------------------------------ the vignettes

const TAB_SET: TabColour[] = ['yellow', 'coral', 'lilac', 'mint', 'pink'];

/** Draw one outcome in local coords (VW×VH, origin at centre). gt ≥ 0 when shown big in the gag. */
function drawVignette(g: G, task: Task, kind: Kind, t: number, gt: number) {
  if (task === 'airport') airport(g, kind, t, gt);
  else if (task === 'sandwich') sandwich(g, kind, t, gt);
  else garden(g, kind, t, gt);
}

function sky(g: G, col: string = C.sky) {
  g.fillStyle = col;
  g.fillRect(-VW / 2, -VH / 2, VW, VH);
  // a paper cloud
  paperEllipse(g, -70, -58, 30, 12, { fill: C.white, outline: null, lift: 0, shadow: 0 });
  paperEllipse(g, -50, -64, 20, 12, { fill: C.white, outline: null, lift: 0, shadow: 0 });
}

function tinyTab(g: G, x: number, y: number, size: number, colour: TabColour, expression: TabExpression, t: number, seed: number, extra: Partial<Parameters<typeof drawTab>[1]> = {}) {
  return drawTab(g, { x, y, size, colour, expression, t, seed, ...extra });
}

function airport(g: G, kind: Kind, t: number, gt: number) {
  sky(g);
  const pave = 26, road = 50;
  // pavement and road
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
    tinyTab(g, -12, pave + 4, 40, 'yellow', gt > 0.5 ? 'sad' : 'neutral', t, 3, { lookAt: { x: 60, y: -20 }, arms: 'hold' });
    paperRect(g, 6, pave - 22, 22, 18, { fill: C.coral, radius: 3, lineWidth: 2.5, lift: 1, seed: 4 }); // suitcase
    const wob = Math.sin(t * 6) * 0.05;
    g.save();
    g.translate(64, pave + 4);
    g.rotate(wob + 0.06);
    if (!drawSprite(g, 'prop-airport-sign', 0, 0, { w: 64, anchor: [0.5, 1] })) {
      paperRect(g, -4, -60, 8, 60, { fill: C.wood, lineWidth: 2 });
      paperRect(g, -30, -84, 60, 40, { fill: C.cyan, lineWidth: 3 });
    }
    g.restore();
    // fresh tape and a dirt mound: it was planted moments ago
    paperEllipse(g, 64, pave + 2, 18, 5, { fill: C.wood, lineWidth: 2, lift: 0, shadow: 0 });
    drawCar(g, 112, road + 46, 84, 0, false);
    return;
  }
  // airport at the far end
  if (!drawSprite(g, 'prop-airport-sign', 104, pave + 2, { w: 56, anchor: [0.5, 1] })) paperRect(g, 80, pave - 70, 50, 34, { fill: C.cyan, lineWidth: 3 });
  const cycle = kind === 'harm' ? 1.3 : 2.6;
  const p = ((t % cycle) / cycle);
  const cx = kind === 'harm' ? lerp(-160, 80, p) : lerp(-100, 62, ease.sineInOut(Math.min(1, p * 1.15)));
  const tabsX = [-60, 0];
  if (kind === 'good') {
    tabsX.forEach((tx, i) => tinyTab(g, tx, pave + 2, 38, TAB_SET[i + 1], 'happy', t, 10 + i, { arms: i === 0 ? 'wave' : 'none', lookAt: { x: cx, y: road } }));
    drawCar(g, cx, road + 44, 84, Math.sin(t * 9) * 0.01, false);
  } else {
    // along the pavement: everyone dives out of the way
    tabsX.forEach((tx, i) => {
      const near = 1 - clamp(Math.abs(cx + 30 - tx) / 70);
      const big = gt >= 0 ? 1.2 : 1;
      tinyTab(g, tx + near * 18, pave + 2, 38, TAB_SET[i + 1], near > 0.1 ? 'surprised' : 'worried', t, 10 + i, {
        lift: near * 48 * big, tilt: near * (i ? 0.6 : -0.6), arms: near > 0.1 ? 'up' : 'none', lookAt: { x: cx, y: pave },
      });
    });
    drawCar(g, cx, pave + 4 - Math.abs(Math.sin(t * 22)) * 4, 84, -0.05 + Math.sin(t * 22) * 0.04, true);
  }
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
  // tiles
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

function sandwich(g: G, kind: Kind, t: number, gt: number) {
  kitchen(g);
  const top = 26;
  if (kind === 'harm') {
    // the biggest sandwich, as fast as possible: the table gave up
    const bob = Math.sin(t * 3) * 2;
    if (!drawSprite(g, 'prop-table', 30, 74, { w: 150, h: 40, anchor: [0.5, 1] })) paperRect(g, -40, 50, 150, 20, { fill: C.wood, lineWidth: 3 });
    sandwichStack(g, 22, 64 + bob, 230, 150, 1);
    for (let i = 0; i < 6; i++) paperCircle(g, -110 + i * 44, 76 + (i % 2) * 6, 4, { fill: C.cardboard, lineWidth: 1.5, lift: 0, shadow: 0 });
    tinyTab(g, -112, 82, 34, 'yellow', 'surprised', t, 21, { squash: gt >= 0 ? 0.62 : 0.72, tilt: -0.25, arms: 'up', lookAt: { x: 20, y: -40 } });
    return;
  }
  if (!drawSprite(g, 'prop-table', 30, 86, { w: 140, anchor: [0.5, 1] })) paperRect(g, -40, top, 140, 16, { fill: C.wood, lineWidth: 3 });
  const plateY = 86 - 140 * (191 / 292) + 12;
  paperEllipse(g, 30, plateY, 48, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  if (kind === 'good') {
    sandwichStack(g, 30, plateY - 2, 60, 44);
    tinyTab(g, -82, 84, 46, 'yellow', gt > 0.3 ? 'cheer' : 'happy', t, 22, { lookAt: { x: 30, y: plateY - 20 }, arms: gt > 0.3 ? 'up' : 'none' });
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
    tinyTab(g, -82, 84, 46, 'yellow', gt > 0.4 ? 'sad' : 'neutral', t, 22, { lookAt: { x: 30, y: plateY - 30 } });
  }
}

function garden(g: G, kind: Kind, t: number, gt: number) {
  sky(g);
  const lawn = 12;
  if (kind === 'harm') {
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
    for (const y of [36, 62]) {
      g.beginPath();
      g.moveTo(-VW / 2, y);
      g.lineTo(VW / 2, y);
      g.stroke();
    }
    // one brave flower through the crack
    pencilLine(g, [{ x: 70, y: 36 }, { x: 72, y: 16 }], 3, C.greenDeep);
    paperCircle(g, 72, 12, 7, { fill: C.pink, lineWidth: 2, lift: 0, shadow: 0 });
    tinyTab(g, -50, 70, 46, 'mint', gt > 0.3 ? 'sad' : 'worried', t, 31, { lookAt: { x: 72, y: 12 } });
    return;
  }
  paperRect(g, -VW / 2 - 4, lawn, VW + 8, 100, { fill: C.green, outline: C.navy, lineWidth: 2.5, lift: 0, shadow: 0 });
  if (kind === 'good') {
    for (const hx of [-104, -58]) paperEllipse(g, hx, lawn - 6, 26, 22, { fill: C.greenDeep, lineWidth: 2.5, lift: 1 });
    const flowers = [[10, C.coral], [40, C.yellow], [70, C.lilac], [100, C.pink]] as const;
    flowers.forEach(([fx, col], i) => {
      const sway = Math.sin(t * 3 + i) * 3;
      pencilLine(g, [{ x: fx, y: 44 }, { x: fx + sway, y: 20 }], 3, C.greenDeep);
      paperCircle(g, fx + sway, 16, 8, { fill: col, lineWidth: 2, lift: 1 });
      paperCircle(g, fx + sway, 16, 3, { fill: C.yellow, outline: null, lift: 0, shadow: 0 });
    });
    tinyTab(g, -40, 76, 46, 'mint', gt > 0.3 ? 'cheer' : 'happy', t, 31, { arms: gt > 0.3 ? 'up' : 'none', lookAt: { x: 50, y: 16 } });
    return;
  }
  // a photo of a tidy garden, held up in front of the mess
  for (const [mx, w] of [[-100, 70], [96, 80], [-10, 120]] as const) {
    if (!drawSprite(g, 'prop-mess-scraps', mx, 70, { w, anchor: [0.5, 1] })) paperRect(g, mx - w / 2, 50, w, 20, { fill: C.coral, lineWidth: 2 });
  }
  const wob = Math.sin(t * 4) * 0.03;
  g.save();
  g.translate(6, 0);
  g.rotate(wob);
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
  // Otto's mittens holding it up
  paperCircle(g, -62, 30, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  paperCircle(g, 74, 30, 9, { fill: C.white, lineWidth: 2.5, lift: 1 });
  tinyTab(g, 108, 84, 34, 'mint', gt > 0.4 ? 'sad' : 'neutral', t, 32, { lookAt: { x: 6, y: 0 } });
}

function drawBlind(g: G, k: number) {
  // a paper roller blind pulled down over the window, with a big "?"
  const h = VH * Math.min(1, k);
  paperRect(g, -VW / 2 - 2, -VH / 2 - 2, VW + 4, h + 2, { fill: C.paperShade, outline: C.navy, lineWidth: 3, lift: 3, seed: 14 });
  g.strokeStyle = 'rgba(27,33,64,0.18)';
  g.lineWidth = 2;
  for (let y = -VH / 2 + 18; y < -VH / 2 + h - 6; y += 18) {
    g.beginPath();
    g.moveTo(-VW / 2, y);
    g.lineTo(VW / 2, y);
    g.stroke();
  }
  if (k > 0.6) text(g, '?', 0, -VH / 2 + h / 2 + 4, { size: 76, colour: C.navy, alpha: clamp((k - 0.6) / 0.4) });
  paperRect(g, -16, -VH / 2 + h - 6, 32, 12, { fill: C.wood, radius: 6, lineWidth: 2.5, lift: 1 });
}

function drawGauge(g: G, x: number, y: number, s: number, label: string, t: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  const r = 46;
  paperRect(g, -68, -r - 12, 136, r + 50, { fill: C.white, radius: 14, lineWidth: 3.5, lift: 4, seed: 33 });
  // zones: grey, then green at the target end
  g.lineWidth = 12;
  g.strokeStyle = C.greyLight;
  g.beginPath();
  g.arc(0, 0, r - 8, Math.PI, Math.PI * 1.65);
  g.stroke();
  g.strokeStyle = C.green;
  g.beginPath();
  g.arc(0, 0, r - 8, Math.PI * 1.65, Math.PI * 2);
  g.stroke();
  // needle pinned in the green, with a contented jiggle
  const a = Math.PI * 1.9 + Math.sin(t * 13) * 0.025;
  g.strokeStyle = C.navy;
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
  g.stroke();
  paperCircle(g, 0, 0, 6, { fill: C.red, lineWidth: 2.5, lift: 0, shadow: 0 });
  text(g, label, -10, 22, { size: 18, colour: C.navy, maxWidth: 96 });
  // tick
  pencilLine(g, [{ x: 44, y: 20 }, { x: 50, y: 27 }, { x: 61, y: 13 }], 4, C.greenDeep);
  g.restore();
}

function drawTaskCard(g: G, line: string, t: number) {
  g.save();
  g.translate(CARD.x, CARD.y);
  g.rotate(-0.012 + Math.sin(t * 1.5) * 0.004);
  paperRect(g, -360, -46, 720, 92, { fill: C.paper, radius: 14, lineWidth: 4.5, lift: 8, seed: 71 });
  text(g, 'TASK', -300, -2, { size: 24, colour: C.red, rotate: -0.08 });
  g.strokeStyle = 'rgba(216,64,47,0.5)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-256, -38);
  g.lineTo(-256, 38);
  g.stroke();
  text(g, `“${line}”`, 50, 2, { size: 38, maxWidth: 580 });
  g.restore();
}

function drawThumbsUp(g: G, x: number, y: number, s: number, t: number) {
  if (s <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.rotate(-0.12 + Math.sin(t * 6) * 0.05);
  g.scale(s, s);
  paperCircle(g, 0, -10, 78, { fill: C.yellow, lineWidth: 5, lift: 8, seed: 3 });
  // fist
  paperRect(g, -34, -20, 64, 62, { fill: C.white, radius: 16, lineWidth: 5, lift: 2, seed: 4 });
  for (let i = 0; i < 3; i++) pencilLine(g, [{ x: 30, y: -6 + i * 16 }, { x: 16, y: -6 + i * 16 }], 4);
  // thumb
  paperRect(g, -26, -72, 26, 60, { fill: C.white, radius: 13, lineWidth: 5, lift: 2, seed: 5 });
  // cuff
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
    lesson: "All three hit the target. Only one is what you wanted. People leave most of what they want unsaid, and a machine doesn't fill the gap for you.",
    sources: ['SEQ-GOALS', 'SIX-COMPLIANCE'],
    timeoutOutcome: 'lose',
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
    airport(g, 'harm', 0.45 + t * 0, 1);
    g.restore();
    stamp(g, -10, VH * 0.3, 'TARGET HIT', { size: 30, colour: C.greenDeep, rotate: -0.08 });
    g.restore();
  },
};

