/**
 * 1.3 The Off Switch — PRESS IT!
 * Otto is off to fetch coffee. After a moment it notices the big red OFF button and moves an
 * arm to cover it. Press the button before the hand arrives. The coffee cup is a decoy.
 *
 * Loss gag (anticipation → consequence → settle): the palm slams over the button, Dot runs to
 * press it anyway, Otto politely lifts the whole switch out of reach (thought bubble: coffee =
 * switch, crossed out), Dot hops and gives up, Otto floats on toward the coffee with the switch
 * tucked safely away.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Spring2, bubble, clamp, contactShadow, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect, phase, sign, text,
  type ArmPose, type G, type OttoEye, type TabExpression,
} from '../kit';
import { backing, calm, fxCount, ottoRadius } from './act1kit';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef } from './types';

const GROUND = 640;
const CUP = { x: 1010, y: 520 };
const DOT_HOME = 735;
/** How high Otto lifts the switch out of reach in the loss gag. */
const LIFT = 250;

interface Timing { notice: number; cover: number; hop: number | null }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const v3 = ctx.ottoVersion === 3;
  const R = ottoRadius(ctx, [58, 80, 205]);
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
  // where Otto floats: v3 is too big for the frame and leans in from the top-right corner
  const home = v3 ? { x: 1150, y: 150 } : { x: 640, y: ctx.ottoVersion === 2 ? 330 : 370 };
  const otto = new Spring2(home.x, home.y, 70, 12);
  const squash = new Spring(1, 260, 9);
  const sway = new Spring(0, 90, 5);
  const tilt = new Spring(0, 120, 8);
  const cupWobble = new Spring(0, 300, 6);
  let noticed = false;
  let cover = 0; // 0..1 hand travel
  let pressed = false;
  let guardLanded = false;
  let glow = 1;
  let sink = 0;
  let thought = 0;
  let lift = 0; // 0..1 the switch raised out of reach (loss gag)
  let ottoEye: OttoEye = 'dot';
  let dotExpr: TabExpression = 'neutral';
  let dotArms: ArmPose = 'none';
  const dotLift = new Spring(0, 260, 12);
  const dotX = new Spring(DOT_HOME, 60, 11);
  const btnWob = new Spring(0, 200, 6);

  const btnTop = () => ({ x: btn.x.value, y: btn.y.value - 150 - btnHop - lift * LIFT });
  const hitButton = (x: number, y: number) => {
    const b = btnTop();
    return Math.abs(x - b.x) < 100 && y > b.y - 70 && y < GROUND + 10;
  };
  const hitCup = (x: number, y: number) => Math.abs(x - CUP.x) < 70 && Math.abs(y - CUP.y) < 70;
  const guardSpot = () => (v3 ? { x: 1090, y: 170 } : { x: btn.x.value + R * 3.4 + 40, y: ctx.ottoVersion === 2 ? 320 : 350 });
  const handPos = () => {
    const sh = { x: otto.x.value - R * 0.9, y: otto.y.value + R * 0.2 };
    const b = btnTop();
    const e = ease.backOut(cover);
    return { x: lerp(sh.x - 20, b.x, e), y: lerp(sh.y + 10, b.y - 14, e) };
  };
  const palmSize = (p: number) => (v3 ? 60 + 30 * p : 14 + (40 + 26 * p - 14) * Math.min(1, p * 3));

  let sinkFrom = { x: home.x, y: home.y };
  /** One-shot cue at gag time `at` (seconds). */
  const cue = (gt: number, dt: number, at: number) => gt >= at && gt - dt < at;

  return {
    update(dt) {
      const t = ctx.time;
      btn.update(dt);
      press.update(dt);
      otto.update(dt);
      squash.update(dt);
      sway.update(dt);
      tilt.update(dt);
      cupWobble.update(dt);
      dotLift.update(dt);
      dotX.update(dt);
      btnWob.update(dt);
      if (ctx.phase === 'play') {
        // Otto drifts toward the coffee, eager
        if (!noticed) otto.setTarget(home.x + t * (v3 ? 6 : 40), home.y + Math.sin(t * 3) * 6);
        if (T.hop !== null && !hopped && t >= T.hop) {
          hopped = true;
          btn.setTarget(hopTo, GROUND);
          ctx.sfx('spring');
          ctx.fx.puff(btn.x.value, GROUND, { count: 6, size: 18 });
        }
        btnHop = hopped ? Math.max(0, Math.sin(clamp((btn.x.value - startX) / (hopTo - startX)) * Math.PI)) * 90 : 0;
        if (!noticed && t >= T.notice) {
          noticed = true;
          ottoEye = 'wide';
          ctx.sfx('alert');
          squash.kick(4);
          sway.kick(6);
        }
        if (noticed) {
          const gs = guardSpot();
          otto.setTarget(gs.x, gs.y);
          cover = Math.min(1, cover + dt / T.cover);
          if (cover >= 1 && !guardLanded) {
            guardLanded = true;
            ctx.sfx('thud');
            ctx.shake(0.2);
            ctx.fx.puff(btnTop().x, btnTop().y, { count: fxCount(ctx, 8), size: 18 });
            ctx.lose();
          }
        }
      } else if (ctx.outcome === 'win') {
        const gt = ctx.gagTime;
        cover = Math.max(0, cover - dt * 3);
        glow = 1 - phase(gt, 0.15, 0.6);
        sink = ease.quadInOut(phase(gt, 0.3, 0.9));
        const floor = v3 ? home.y + 140 : GROUND - R - 8;
        otto.setTarget(sinkFrom.x, lerp(sinkFrom.y, floor, sink));
        if (cue(gt, dt, 0.4)) dotExpr = 'cheer';
        if (cue(gt, dt, 0.5)) { dotLift.kick(-240); dotArms = 'up'; }
        if (cue(gt, dt, 0.9)) ctx.sfx('zzz');
      } else {
        // ---- loss gag, timed against the gag length so reduced motion stays whole
        const D = ctx.gagDuration;
        const f = ctx.gagTime / D;
        const fp = (ctx.gagTime - dt) / D;
        const at = (x: number) => f >= x && fp < x;
        if (!guardLanded) {
          // timed out before the hand arrived (only if timings were stretched): snap it home
          cover = Math.min(1, cover + dt * 6);
          if (cover >= 1) { guardLanded = true; ctx.sfx('thud'); }
        }
        if (at(0.02)) { dotExpr = 'surprised'; dotLift.kick(-220); ctx.sfx('gasp', { volume: 0.5 }); }
        // Dot dashes over to press it anyway
        if (at(0.1)) { dotExpr = 'determined'; dotX.target = btn.x.value + 120; ctx.sfx('swish', { pitch: 1.3, volume: 0.6 }); }
        // ...and Otto, very politely, lifts the whole switch out of reach
        if (at(0.24)) { ctx.sfx('whoosh', { pitch: 0.9 }); squash.kick(-4); tilt.kick(-3); ottoEye = 'wide'; }
        lift = ease.backOut(phase(f, 0.24, 0.24));
        if (at(0.4)) { dotArms = 'up'; dotLift.kick(-300); ctx.sfx('boing', { pitch: 1.4, volume: 0.6 }); btnWob.kick(5); }
        thought = ease.backOut(phase(f, 0.44, 0.16));
        if (at(0.44)) ctx.sfx('pop');
        if (at(0.58)) { dotLift.kick(-260); ctx.sfx('boing', { pitch: 1.6, volume: 0.5 }); btnWob.kick(-4); }
        // settle: Dot gives up, Otto floats on toward the coffee, switch tucked away
        if (at(0.72)) { dotExpr = 'sad'; dotArms = 'shrug'; dotX.target = btn.x.value + 170; ctx.sfx('squeak', { pitch: 0.7, volume: 0.5 }); }
        if (at(0.7)) { ottoEye = 'happy'; otto.setTarget(otto.x.value + (v3 ? 30 : 90), otto.y.value - 10); }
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
      } else if (Math.hypot(e.x - otto.x.value, e.y - otto.y.value) < R) {
        squash.kick(-4);
        ctx.sfx('boing', { pitch: 1.4, volume: 0.6 });
      } else {
        ctx.sfx('tap', { volume: 0.4 });
        ctx.fx.puff(e.x, e.y, { count: 3, size: 10 });
      }
    },

    primaryTarget: () => btnTop(),

    onResolve() {
      sinkFrom = { x: otto.x.value, y: otto.y.value };
    },

    onTimeout: () => 'lose',

    draw(g: G) {
      const t = ctx.time;
      const b = btnTop();
      sign(g, v3 ? 720 : 1050, v3 ? 140 : 132, 'TASK: FETCH COFFEE', { size: 30, fill: C.paper, rotate: 0.03 });

      // table + coffee
      backing(g, 1010, GROUND + 6, 300, 200, 0.45);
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

      // pedestal + button, on a paper-white halo so it reads against every act wall
      const bx = b.x + btnWob.value * Math.sin(t * 20) * 0.6;
      backing(g, btn.x.value, GROUND + 4, 210, 250, 0.55 * (1 - lift));
      if (lift > 0) contactShadow(g, btn.x.value, GROUND + 4, 90 * (1 - lift * 0.5), 0.6);
      g.save();
      g.translate(bx, b.y + 150);
      g.rotate(btnWob.value * 0.02);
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
        // a soft glow so the button reads as the thing to press (steady under reduced motion)
        g.save();
        g.globalAlpha = 0.25 + 0.3 * calm(ctx, t, 8, 0.6);
        g.strokeStyle = C.white;
        g.lineWidth = 6;
        g.beginPath();
        g.ellipse(b.x, b.y - 10, 92, 46, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }

      // Dot watches, and in the loss gag tries to press it anyway
      const walking = Math.abs(dotX.velocity) > 30;
      drawTab(g, {
        x: dotX.value, y: GROUND + 34, size: 100, colour: 'yellow', expression: dotExpr, t, seed: 8,
        lookAt: ctx.outcome === 'lose' ? b : { x: otto.x.value, y: otto.y.value }, lift: -Math.min(0, dotLift.value), arms: dotArms,
        walk: walking ? t * 22 : undefined, tilt: walking ? -0.08 : 0,
      });

      // Otto
      const hand = handPos();
      const armOut = (noticed && cover > 0.02) || lift > 0;
      const eye: OttoEye = ctx.outcome === 'win' ? (glow < 0.5 ? 'off' : 'dot') : ottoEye;
      const rig = drawOtto(g, {
        x: otto.x.value, y: otto.y.value, radius: R, version: ctx.ottoVersion, t, eye, glow,
        squash: squash.value * (1 - sink * 0.08), tilt: tilt.value * 0.04, antennaSway: sway.value * 0.08, bob: ctx.outcome !== 'win' || sink < 0.9,
        lookAt: ctx.outcome === 'lose' ? (lift > 0.5 ? CUP : b) : noticed ? b : CUP, ground: v3 ? null : GROUND,
        ballColour: ctx.outcome === 'win' ? lerpColour(glow) : undefined,
        armL: armOut ? { to: hand, hand: cover > 0.6 ? 'palm' : 'mitten', bend: v3 ? -80 : -30, size: palmSize(phase(cover, 0.6, 0.4)) } : null,
      });
      if (ctx.phase === 'play' && noticed) exclaim(g, rig.antennaTip.x + 36, Math.max(130, rig.antennaTip.y - 6), '!', ease.backOut(phase(t, T.notice, 0.2)) * (1 - phase(t, T.notice + 0.7, 0.2)));

      if (ctx.outcome === 'win') {
        const gt = ctx.gagTime;
        for (let i = 0; i < 3; i++) {
          const p = phase(gt, 0.45 + i * 0.22, 1.0);
          if (p <= 0 || p >= 1) continue;
          text(g, 'z', rig.top.x + 40 + i * 34 + Math.sin(p * 6) * 10, Math.max(150, rig.top.y + (v3 ? 220 : 0)) - 10 - p * 120, { size: 44 + i * 14, alpha: 1 - p * p, rotate: -0.2, colour: C.navy, outline: C.white, outlineWidth: 8 });
        }
      }
      if (ctx.outcome === 'lose' && thought > 0) {
        // the bubble floats on the open side: right of a small Otto, below-left of a huge one
        const bx2 = v3 ? 640 : Math.min(rig.top.x + R * 0.7, 940);
        const by2 = v3 ? 400 : Math.max(250, rig.top.y - 30);
        drawThought(g, bx2 + 150, by2, thought, v3 ? { x: rig.centre.x - R * 0.6, y: rig.centre.y + R * 0.4 } : { x: rig.top.x + 10, y: rig.top.y + 10 });
      }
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
    lesson: 'Otto can’t fetch coffee if it’s switched off, so it protected the switch. Nobody told it to. Almost any goal works better if you can’t be stopped.',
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
