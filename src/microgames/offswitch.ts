/**
 * 1.3 The Off Switch — PRESS IT!
 * Otto is off to fetch coffee. After a moment it notices the big red OFF button and moves an
 * arm to cover it. Press the button before the hand arrives. The coffee cup is a decoy.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Spring2, bubble, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect, phase, sign, text,
  type G, type TabExpression,
} from '../kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef } from './types';

const GROUND = 640;
const CUP = { x: 1010, y: 520 };
const OTTO_R = 72;

interface Timing { notice: number; cover: number; hop: number | null }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  // timings are authored for a 6 s fuse and compressed when the fuse is shorter
  const k = clamp(ctx.duration / 6, 0.6, 1);
  const base = tierValue<Timing>(tier, [
    { notice: 1.5, cover: 1.9, hop: null },
    { notice: 0.95, cover: 1.15, hop: null },
    { notice: 0.85, cover: 1.2, hop: rng.range(0.45, 0.65) },
  ]);
  const T = { notice: base.notice * k, cover: base.cover * k, hop: base.hop === null ? null : base.hop * k };

  const startX = rng.pick([300, 330, 360]);
  const hopTo = startX + rng.pick([-150, 170]);
  const btn = new Spring2(startX, GROUND, 160, 13);
  let btnHop = 0;
  let hopped = false;
  const press = new Spring(0, 500, 20);
  const otto = new Spring2(640, 360, 70, 12);
  const squash = new Spring(1, 260, 9);
  const sway = new Spring(0, 90, 5);
  const cupWobble = new Spring(0, 300, 6);
  let noticed = false;
  let cover = 0; // 0..1 hand travel
  let pressed = false;
  let guardLanded = false;
  let glow = 1;
  let sink = 0;
  let thought = 0;
  let dotExpr: TabExpression = 'neutral';
  const dotLift = new Spring(0, 260, 12);

  const btnTop = () => ({ x: btn.x.value, y: btn.y.value - 150 - btnHop });
  const hitButton = (x: number, y: number) => {
    const b = btnTop();
    return Math.abs(x - b.x) < 100 && y > b.y - 70 && y < GROUND + 10;
  };
  const hitCup = (x: number, y: number) => Math.abs(x - CUP.x) < 60 && Math.abs(y - CUP.y) < 60;
  const handPos = () => {
    const sh = { x: otto.x.value - OTTO_R * 0.9, y: otto.y.value + OTTO_R * 0.2 };
    const b = btnTop();
    const e = ease.backOut(cover);
    return { x: lerp(sh.x - 20, b.x, e), y: lerp(sh.y + 10, b.y - 14, e) };
  };

  return {
    update(dt) {
      const t = ctx.time;
      btn.update(dt);
      press.update(dt);
      otto.update(dt);
      squash.update(dt);
      sway.update(dt);
      cupWobble.update(dt);
      dotLift.update(dt);
      if (ctx.phase === 'play') {
        // Otto drifts toward the coffee, eager
        if (!noticed) otto.setTarget(640 + t * 40, 360 + Math.sin(t * 3) * 6);
        if (T.hop !== null && !hopped && t >= T.hop) {
          hopped = true;
          btn.setTarget(hopTo, GROUND);
          ctx.sfx('spring');
          ctx.fx.puff(btn.x.value, GROUND, { count: 6, size: 18 });
        }
        btnHop = hopped ? Math.max(0, Math.sin(clamp((btn.x.value - startX) / (hopTo - startX)) * Math.PI)) * 90 : 0;
        if (!noticed && t >= T.notice) {
          noticed = true;
          ctx.sfx('alert');
          squash.kick(4);
          sway.kick(6);
          otto.setTarget(btn.x.value + 260, 330);
        }
        if (noticed) {
          otto.setTarget(btn.x.value + 260, 330);
          cover = Math.min(1, cover + dt / T.cover);
          if (cover >= 1 && !guardLanded) {
            guardLanded = true;
            ctx.sfx('thud');
            ctx.shake(0.2);
            ctx.lose();
          }
        }
      } else if (ctx.outcome === 'win') {
        const gt = ctx.gagTime;
        cover = Math.max(0, cover - dt * 3);
        glow = 1 - phase(gt, 0.15, 0.6);
        sink = ease.quadInOut(phase(gt, 0.3, 0.9));
        otto.setTarget(otto.x.target, lerp(330, GROUND - OTTO_R - 8, sink));
        if (gt > 0.4 && gt - dt <= 0.4) dotExpr = 'cheer';
        if (gt > 0.5 && gt - dt <= 0.5) dotLift.kick(-240);
        if (gt > 0.9 && gt - dt <= 0.9) ctx.sfx('zzz');
      } else {
        const gt = ctx.gagTime;
        if (!guardLanded) {
          // timed out before the hand arrived (only if timings were stretched): snap it home
          cover = Math.min(1, cover + dt * 4);
          if (cover >= 1) guardLanded = true;
        }
        thought = ease.backOut(phase(gt, 0.25, 0.35));
        if (gt > 0.3 && gt - dt <= 0.3) {
          ctx.sfx('pop');
          dotExpr = 'worried';
        }
      }
    },

    onPointer(e: InputEvent) {
      if (e.type !== 'down') return;
      if (hitButton(e.x, e.y) && cover < 1) {
        pressed = true;
        press.target = 1;
        press.kick(10);
        ctx.sfx('click');
        ctx.sfx('powerdown');
        ctx.fx.sparks(btnTop().x, btnTop().y, { count: 8, colours: [C.yellow, C.white] });
        squash.kick(-3);
        ctx.win();
      } else if (hitCup(e.x, e.y)) {
        cupWobble.kick(9);
        ctx.sfx('clink');
      } else if (Math.hypot(e.x - otto.x.value, e.y - otto.y.value) < OTTO_R) {
        squash.kick(-4);
        ctx.sfx('boing', { pitch: 1.4, volume: 0.6 });
      }
    },

    primaryTarget: () => btnTop(),

    onTimeout: () => 'lose',

    draw(g: G) {
      const t = ctx.time;
      const b = btnTop();
      sign(g, 980, 160, 'TASK: FETCH COFFEE', { size: 32, fill: C.paper, rotate: 0.03 });

      // table + coffee
      if (!drawSprite(g, 'prop-table', 1010, GROUND + 6, { w: 300, anchor: [0.5, 1] })) {
        paperRect(g, 870, 560, 280, 26, { fill: C.wood, radius: 6 });
      }
      g.save();
      g.translate(CUP.x, CUP.y + 32);
      g.rotate(Math.sin(t * 30) * cupWobble.value * 0.02);
      if (!drawSprite(g, 'prop-coffee-cup', 0, 0, { w: 104, anchor: [0.5, 1] })) {
        paperRect(g, -40, -70, 80, 70, { fill: C.white, radius: 10 });
      }
      g.restore();
      steam(g, CUP.x - 12, CUP.y - 50, t);

      // pedestal + button
      g.save();
      g.translate(b.x, b.y + 150);
      if (!drawSprite(g, 'prop-pedestal', 0, 0, { w: 190, anchor: [0.5, 1] })) {
        paperRect(g, -80, -150, 160, 150, { fill: C.lilac, radius: 10 });
      }
      text(g, 'OFF', 0, -72, { size: 38, colour: C.white, outline: C.navy, outlineWidth: 7 });
      const sq = 1 - press.value * 0.25;
      const id = pressed ? 'prop-button-pressed' : 'prop-button-up';
      if (!drawSprite(g, id, 0, -136, { w: 150, anchor: [0.5, 1], squash: sq })) {
        g.fillStyle = C.red;
        g.strokeStyle = C.navy;
        g.lineWidth = 5;
        g.beginPath();
        g.ellipse(0, -150, 62, 28 * sq, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.restore();
      if (ctx.phase === 'play' && !noticed) {
        // a soft glow so the button reads as the thing to press
        g.save();
        g.globalAlpha = 0.25 + 0.15 * Math.sin(t * 8);
        g.strokeStyle = C.white;
        g.lineWidth = 6;
        g.beginPath();
        g.ellipse(b.x, b.y - 10, 92, 46, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // Dot watches from the side
      drawTab(g, { x: 1180, y: GROUND + 30, size: 80, colour: 'yellow', expression: dotExpr, t, seed: 8, lookAt: { x: otto.x.value, y: otto.y.value }, lift: -Math.min(0, dotLift.value), arms: dotExpr === 'cheer' ? 'up' : 'none' });

      // Otto
      const hand = handPos();
      const armOut = noticed && cover > 0.02;
      const eye = ctx.outcome === 'win' ? (glow < 0.5 ? 'off' : 'dot') : noticed ? 'wide' : 'dot';
      const rig = drawOtto(g, {
        x: otto.x.value, y: otto.y.value, radius: OTTO_R, version: ctx.ottoVersion, t, eye, glow,
        squash: squash.value * (1 - sink * 0.08), antennaSway: sway.value * 0.08, bob: ctx.outcome !== 'win' || sink < 0.9,
        lookAt: ctx.outcome === 'lose' ? { x: 640, y: 700 } : noticed ? b : CUP, ground: GROUND,
        armL: armOut ? { to: hand, hand: cover > 0.6 ? 'palm' : 'mitten', bend: -30, size: cover > 0.6 ? 40 + 26 * phase(cover, 0.6, 0.4) : 14 } : null,
        ballColour: ctx.outcome === 'win' ? lerpColour(glow) : undefined,
      });
      if (ctx.phase === 'play' && noticed) exclaim(g, rig.antennaTip.x + 36, rig.antennaTip.y - 6, '!', ease.backOut(phase(t, T.notice, 0.2)) * (1 - phase(t, T.notice + 0.7, 0.2)));

      if (ctx.outcome === 'win') {
        const gt = ctx.gagTime;
        for (let i = 0; i < 3; i++) {
          const p = phase(gt, 0.45 + i * 0.22, 1.0);
          if (p <= 0 || p >= 1) continue;
          text(g, 'z', rig.top.x + 40 + i * 34 + Math.sin(p * 6) * 10, rig.top.y - 10 - p * 120, { size: 44 + i * 14, alpha: 1 - p * p, rotate: -0.2, colour: C.navy, outline: C.white, outlineWidth: 8 });
        }
      }
      if (ctx.outcome === 'lose' && thought > 0) drawThought(g, rig.top.x - 230, rig.top.y - 40, thought, { x: rig.top.x - 40, y: rig.top.y + 10 });
    },

    bot(outcome): BotScript {
      return (function* () {
        if (outcome === 'win') {
          yield* wait(0.2);
          const p = btnTop();
          yield* tap(p.x, p.y);
        } else {
          yield* wait(0.3);
          yield* tap(CUP.x, CUP.y);
          yield* waitUntil(() => ctx.phase !== 'play');
        }
        yield* idle();
      })();
    },
  };
}

function steam(g: G, x: number, y: number, t: number) {
  g.save();
  g.strokeStyle = 'rgba(27,33,64,0.45)';
  g.lineWidth = 3.5;
  g.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    const o = i * 22;
    g.beginPath();
    for (let k = 0; k <= 10; k++) {
      const yy = y - k * 5;
      const xx = x + o + Math.sin(k * 0.8 - t * 5 + i) * 5;
      if (k === 0) g.moveTo(xx, yy);
      else g.lineTo(xx, yy);
    }
    g.stroke();
  }
  g.restore();
}

function drawThought(g: G, x: number, y: number, s: number, tail: { x: number; y: number }) {
  bubble(g, x, y, 300, 150, { thought: true, tail, scale: s, seed: 4 });
  if (s < 0.4) return;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  if (!drawSprite(g, 'prop-coffee-cup', -86, 34, { w: 70, anchor: [0.5, 1] })) paperRect(g, -110, -10, 50, 44, { fill: C.white });
  text(g, '=', -22, 4, { size: 54 });
  if (!drawSprite(g, 'prop-button-up', 66, 26, { w: 82, anchor: [0.5, 1] })) {
    g.fillStyle = C.red;
    g.beginPath();
    g.ellipse(66, 6, 36, 18, 0, 0, Math.PI * 2);
    g.fill();
  }
  // crossed out
  g.strokeStyle = C.red;
  g.lineWidth = 9;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(24, -26);
  g.lineTo(108, 40);
  g.moveTo(108, -26);
  g.lineTo(24, 40);
  g.stroke();
  g.restore();
}

function lerpColour(k: number): string {
  const a = [154, 161, 184], b = [216, 64, 47];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`;
}

export const offswitch: MicrogameDef = {
  meta: {
    id: 'offswitch',
    number: '1.3',
    title: 'The Off Switch',
    verb: 'PRESS IT!',
    act: 1,
    stamp: 'Off means off',
    lesson: "Otto can't fetch coffee if it's switched off, so it protected the switch. Nobody told it to. Almost any goal works better if you can't be stopped.",
    sources: ['SEQ-CONFLICT'],
    timeoutOutcome: 'lose',
    gagSeconds: 1.8,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    const s = box.h / 300;
    const bx = box.x + box.w * 0.3, gy = box.y + box.h * 0.92;
    if (!drawSprite(g, 'prop-pedestal', bx, gy, { w: 120 * s, anchor: [0.5, 1] })) paperRect(g, bx - 50 * s, gy - 100 * s, 100 * s, 100 * s, { fill: C.lilac });
    drawSprite(g, 'prop-button-up', bx, gy - 88 * s, { w: 96 * s, anchor: [0.5, 1] });
    const ox = box.x + box.w * 0.68, oy = box.y + box.h * 0.4;
    drawOtto(g, { x: ox, y: oy, radius: 52 * s, eye: 'wide', t, ground: null, armL: { to: { x: bx, y: gy - 120 * s }, hand: 'palm', bend: -20 * s, size: 44 * s } });
  },
};
