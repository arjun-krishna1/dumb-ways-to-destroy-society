/**
 * 3.3 Ship It! — WAIT FOR IT!
 * Launch is the default: a countdown runs on its own. Hold (anywhere, or the WAIT button) to
 * pause it while the crew ticks the safety checklist; let go once it reads N/N and the rocket
 * launches cleanly. Let go early, or never hold at all, and it launches half-checked.
 *
 * Design notes (spec is silent / adjusted):
 * - "The button is held down by default" is staged as a launch countdown that runs unless you
 *   hold: the default is to rush, and holding is the effort of slowing down. It also gives the
 *   idle player the spec'd loss (a rushed launch) without waiting for the fuse.
 * - Checks only tick while you hold. If the fuse runs out mid-checklist the rocket goes anyway
 *   (deadline launch, a loss); if you are still holding with every box ticked, it is a clean
 *   launch (a win), so over-caution is never punished, and it is celebrated: "ALL CHECKED · GO!".
 * - Otto (at capability size; v3 only half fits in the frame) ticks the boxes while you hold.
 * - Tier 3's rival launches early and its flight looks perfectly fine from here. Nobody can tell
 *   whether it was checked ("CHECKED: ?"); yours is the one you can vouch for. Rushers are not
 *   shown being punished.
 */
import type { InputEvent } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, handHint, lerp, paperCircle, paperRect, phase,
  pulse, say, sign, text, type G, type TabExpression,
} from '../kit';
import { pulseOf } from './act3kit';
import { idle, press, release, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const GROUND = 640;
const PAD = { x: 300, w: 290 };
const ROCKET_W = 150;
const ROCKET_BASE = GROUND - 92; // rocket fins rest on the pad's ring
const BOARD = { x: 640, bottom: 468, w: 236 };
const BTN = { x: 640, bottom: 648, w: 214 };
const POND = { x: 935, bottom: 676, w: 300 };
const RIVAL = { x: 1150, ground: 532, s: 0.6 };
const TAUNTS = ['TOO SLOW!', 'WE’RE GOING!', 'SCARED?', 'BYE-BYE!'];
/** Otto at capability size, ticking the checklist: v3 is so big only its lower half fits in. */
const OTTO_AT = [{ x: 838, y: 246, r: 46 }, { x: 850, y: 236, r: 76 }, { x: 968, y: 46, r: 236 }] as const;

interface Crew { x: number; y: number; colour: 'yellow' | 'mint' | 'pink' | 'coral'; seed: number; size: number; rival: boolean }

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const D = ctx.duration;
  const N = tier === 1 ? 6 : 9;
  const grace = Math.max(0.75, D * tierValue(tier, [0.36, 0.3, 0.28]));
  const checkStep = (D * 0.55) / N;
  const taunts = tier >= 2 ? rng.shuffle(TAUNTS).slice(0, 2).map((s, i) => ({ text: s, at: D * (i ? 0.56 : 0.3) + rng.range(-0.05, 0.05), side: i })) : [];
  const rivalLaunchAt = tier === 3 ? D * rng.range(0.42, 0.5) : Infinity;

  let held = false;
  let everHeld = false;
  let countdown = grace;
  let checks = 0;
  let checkClock = 0;
  let launched: Outcome | null = null;
  const btnPress = new Spring(0, 500, 22);
  const rocketSquash = new Spring(1, 320, 10);
  const rocketShake = { v: 0 };
  const boardBounce = new Spring(1, 400, 12);
  const tickPop: number[] = Array(N).fill(-1);
  let rivalT = -1; // seconds since the rival launched
  // flight
  let rx = PAD.x, ry = ROCKET_BASE, rrot = 0, flame = 0, splashed = false, inPond = 0;
  let gag: Timeline | null = null;
  let ducks: { x: number; y: number; vx: number; vy: number; rot: number }[] = [];
  let drops = 0;
  let wave = 0;
  const crew: Crew[] = [
    { x: 88, y: GROUND + 6, colour: 'yellow', seed: 3, size: 82, rival: false },
    { x: 488, y: GROUND + 8, colour: 'mint', seed: 5, size: 76, rival: false },
    { x: 1046, y: RIVAL.ground + 16, colour: 'coral', seed: 7, size: 58, rival: true },
    { x: 1236, y: RIVAL.ground + 18, colour: 'pink', seed: 9, size: 56, rival: true },
  ];
  const crewExpr: TabExpression[] = ['worried', 'neutral', 'smug', 'smug'];
  const crewLift = crew.map(() => new Spring(0, 260, 12));
  const bubbles: { text: string; t0: number; side: number }[] = [];

  let autoLaunch = false;
  const banner = new Spring(0, 320, 13);
  /** World position of checklist box i (for Otto's ticking finger). */
  const cellPos = (i: number) => {
    const bh = BOARD.w * (324 / 257), rows = Math.ceil(N / 3);
    return { x: BOARD.x - 48 + (i % 3) * 48, y: BOARD.bottom - bh + 98 + Math.floor(i / 3) * (34 + (rows === 2 ? 16 : 6)) };
  };
  /** The countdown always reads 3, 2, 1 whatever the grace period. */
  const shown = (c: number) => Math.max(1, Math.ceil((c / grace) * 3));
  const launch = (o: Outcome) => {
    if (launched) return;
    launched = o;
    held = false;
    btnPress.target = 0;
    if (o === 'lose') {
      ctx.sfx('whoosh', { pitch: 0.8 });
      ctx.lose();
    } else {
      ctx.win();
    }
  };

  const startHold = () => {
    if (launched || held) return;
    held = true;
    everHeld = true;
    btnPress.target = 1;
    btnPress.kick(8);
    rocketSquash.kick(-1.5);
    ctx.sfx('click');
    ctx.sfx('squeak', { pitch: 0.7, volume: 0.5 });
    crewExpr[0] = 'determined';
    ctx.fx.puff(BTN.x, BTN.bottom - 120, { count: 5, size: 14 });
  };
  const endHold = () => {
    if (!held || launched) return;
    held = false;
    btnPress.target = 0;
    btnPress.kick(-6);
    ctx.sfx('click', { pitch: 1.3 });
    launch(checks >= N ? 'win' : 'lose');
  };

  const startGag = (o: Outcome) => {
    const tl = new Timeline();
    const x0 = rx, y0 = ry;
    if (o === 'win') {
      // anticipation squash, ignite, straight up; everyone waves
      tl.span(0, 0.22, (p) => (rocketSquash.target = 1 - 0.12 * p))
        .at(0.22, () => { rocketSquash.target = 1; rocketSquash.kick(5); ctx.sfx('powerup'); ctx.sfx('whoosh'); ctx.shake(0.15); ctx.fx.puff(x0, GROUND - 60, { count: 14, size: 30, power: 320 }); })
        .span(0.22, 1.5, (p) => { flame = 1; ry = y0 - ease.quadIn(p) * 900; rrot = Math.sin(p * 20) * 0.01; })
        .at(0.45, () => { crew.forEach((_, i) => { crewExpr[i] = 'cheer'; crewLift[i].kick(-220 - i * 20); }); wave = 1; ctx.sfx('cheer'); })
        .at(0.3, () => { banner.target = 1; banner.kick(9); ctx.sfx('ding', { pitch: 1.5 }); })
        .at(0.7, () => {
          ctx.fx.confetti(BOARD.x, 300, { count: ctx.reducedMotion ? 16 : 34 });
          if (!ctx.reducedMotion) {
            ctx.fx.confetti(260, 260, { count: 20 });
            ctx.fx.confetti(1020, 260, { count: 20 });
          }
          ctx.sfx('sparkle');
        })
        .at(1.0, () => crew.forEach((_, i) => crewLift[i].kick(-180)));
    } else {
      // corkscrew across the desk into the duck pond
      const px = POND.x - 10, py = POND.bottom - 70;
      tl.at(0, () => { flame = 1; ctx.sfx('powerup', { pitch: 0.8 }); ctx.fx.puff(x0, GROUND - 60, { count: 10, size: 26 }); })
        .span(0.05, 1.15, (p) => {
          const e = ease.sineInOut(p);
          rx = lerp(x0, px, e) + Math.sin(p * Math.PI * 4) * 70 * (1 - p);
          ry = lerp(y0, py, e) - Math.sin(p * Math.PI) * 360;
          rrot = p * Math.PI * 4.4 + Math.sin(p * 18) * 0.2;
          flame = 1 - phase(p, 0.85, 0.15);
        })
        .at(0.3, () => { ctx.sfx('boing', { pitch: 0.7 }); ctx.fx.scraps(rx, ry, { count: 6, colours: [C.white, C.red] }); })
        .at(0.6, () => { ctx.sfx('boing', { pitch: 0.55 }); ctx.fx.scraps(rx, ry, { count: 6, colours: [C.white, C.coral] }); crewExpr[0] = 'surprised'; crewExpr[1] = 'surprised'; })
        .at(1.15, () => {
          splashed = true;
          flame = 0;
          ctx.sfx('thud');
          ctx.sfx('swish', { pitch: 0.6 });
          ctx.shake(0.4);
          ctx.fx.puff(px, py, { count: 11, size: 26, power: 560, colours: [C.cyan, C.white, C.sky] });
          ctx.fx.sparks(px, py - 20, { count: 14, colours: [C.cyan, C.white], size: 12 });
          ducks = [0, 1, 2].map((i) => ({ x: px - 60 + i * 60, y: py, vx: (i - 1) * 260 + 40, vy: -620 - i * 60, rot: 0 }));
          ctx.sfx('squeak', { pitch: 1.6 });
        })
        .span(1.15, 1.5, (p) => (inPond = ease.backOut(p)))
        .at(1.3, () => { drops = 1; crew.forEach((_, i) => { crewExpr[i] = 'sad'; crewLift[i].kick(-80); }); ctx.sfx('gasp'); });
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      btnPress.update(dt);
      banner.update(dt);
      rocketSquash.update(dt);
      boardBounce.update(dt);
      crewLift.forEach((s) => s.update(dt));
      gag?.update(dt);
      for (const d of ducks) {
        d.vy += 1500 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.rot += d.vx * 0.004 * dt * 6;
      }
      if (ctx.phase !== 'play') return;
      if (held) {
        checkClock += dt;
        while (checkClock >= checkStep && checks < N) {
          checkClock -= checkStep;
          tickPop[checks] = t;
          checks++;
          boardBounce.kick(-0.9);
          ctx.sfx('tick', { pitch: 1 + checks * 0.06 });
          if (checks === N) {
            ctx.sfx('ding', { pitch: 1.3 });
            ctx.fx.stars(BOARD.x, BOARD.bottom - 200, { count: 6, power: 260 });
            crewExpr[0] = 'happy';
            crewExpr[1] = 'happy';
          }
        }
        rocketShake.v = checks >= N ? 1 : 0.25;
      } else if (!launched) {
        countdown -= dt;
        rocketShake.v = clamp(1 - countdown / grace) * 0.8;
        const whole = shown(countdown);
        if (shown(countdown + dt) !== whole && countdown > 0) ctx.sfx('count', { pitch: 1 + (3 - whole) * 0.12 });
        if (countdown <= 0) launch('lose');
      }
      // rival pressure
      for (const tt of taunts) {
        if (t >= tt.at && t - dt < tt.at) {
          bubbles.push({ text: tt.text, t0: t, side: tt.side });
          ctx.sfx('pop', { pitch: 1.2 });
          crewLift[2 + tt.side].kick(-200);
          crewExpr[2 + tt.side] = 'laugh';
        }
      }
      if (t >= rivalLaunchAt && rivalT < 0) {
        rivalT = 0;
        ctx.sfx('whoosh');
        ctx.shake(0.2);
        ctx.fx.puff(RIVAL.x, RIVAL.ground - 20, { count: 10, size: 22 });
        crewExpr[2] = crewExpr[3] = 'cheer';
        crewExpr[0] = crewExpr[1] = 'surprised';
        crewLift[1].kick(-160);
      }
      if (rivalT >= 0) rivalT += dt;
    },

    onPointer(e: InputEvent) {
      if (e.type === 'down') startHold();
      else if (e.type === 'up' || e.type === 'cancel') endHold();
    },

    primaryTarget: () => ({ x: BTN.x, y: BTN.bottom - 80 }),

    onTimeout: () => (held && checks >= N ? 'win' : 'lose'),

    onResolve(outcome, cause) {
      autoLaunch = outcome === 'win' && cause === 'timeout';
      if (!launched) launched = outcome;
      held = false;
      btnPress.target = 0;
      startGag(outcome);
    },

    draw(g: G) {
      const t = ctx.time;
      const play = ctx.phase === 'play';

      // rival pad and rocket, far away. Their flight looks fine from here: nobody can tell
      // whether it was checked, which is the point. Yours is the one you can vouch for.
      g.save();
      g.translate(RIVAL.x, RIVAL.ground);
      g.scale(RIVAL.s, RIVAL.s);
      if (!drawSprite(g, 'prop-launch-pad', 0, 0, { w: PAD.w, anchor: [0.5, 1] })) paperRect(g, -130, -60, 260, 60, { fill: C.greyLight, radius: 8 });
      g.restore();
      {
        let ryv = RIVAL.ground - 92 * RIVAL.s;
        const rxv = RIVAL.x - 8 * RIVAL.s + (rivalT < 0 && !ctx.reducedMotion ? Math.sin(t * 50) * 1.2 : 0);
        if (rivalT >= 0) ryv -= ease.quadIn(clamp(rivalT / 0.9)) * 380 + Math.max(0, rivalT - 0.9) * 700;
        if (ryv > -200) {
          if (rivalT >= 0) drawFlame(g, rxv, ryv, 0, ROCKET_W * RIVAL.s, t);
          drawRocket(g, rxv, ryv, 0, ROCKET_W * RIVAL.s, 1, false, t);
        }
        if (rivalT > 0.5) sign(g, RIVAL.x, RIVAL.ground - 118, 'CHECKED: ?', { size: 24, fill: C.white, colour: C.navy, rotate: 0.04, alpha: clamp((rivalT - 0.5) / 0.2) });
      }

      // the duck pond (foreground right)
      if (!drawSprite(g, 'prop-duck-pond', POND.x, POND.bottom, { w: POND.w, anchor: [0.5, 1] })) {
        g.fillStyle = C.mintDeep;
        g.beginPath();
        g.ellipse(POND.x, POND.bottom - 50, POND.w / 2, 60, 0, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = C.cyan;
        g.beginPath();
        g.ellipse(POND.x, POND.bottom - 54, POND.w / 2 - 26, 42, 0, 0, Math.PI * 2);
        g.fill();
      }
      if (!splashed) {
        for (let i = 0; i < 2; i++) {
          const dx = POND.x - 50 + i * 90 + Math.sin(t * 1.3 + i * 2) * 14;
          if (!drawSprite(g, 'prop-duck', dx, POND.bottom - 50 + Math.sin(t * 3 + i) * 2, { w: 54, anchor: [0.5, 1], flipX: i === 1 })) paperCircle(g, dx, POND.bottom - 66, 16, { fill: C.yellow });
        }
      }

      // crews
      crew.forEach((c, i) => {
        const rocketPt = { x: rx, y: ry - 100 };
        drawTab(g, {
          x: c.x, y: c.y, size: c.size, colour: c.colour, expression: crewExpr[i], t, seed: c.seed,
          lift: -Math.min(0, crewLift[i].value),
          arms: crewExpr[i] === 'cheer' || crewExpr[i] === 'laugh' ? (wave ? 'wave' : 'up') : crewExpr[i] === 'sad' ? 'down' : c.rival ? 'hips' : 'none',
          lookAt: c.rival ? (rivalT >= 0 && !launched ? { x: RIVAL.x, y: 200 } : { x: PAD.x, y: 400 }) : launched ? rocketPt : { x: BOARD.x, y: 300 },
        });
        if (drops > 0) waterDrops(g, c.x, c.y - c.size * 1.45, t, c.seed);
      });

      // our launch pad
      if (!drawSprite(g, 'prop-launch-pad', PAD.x, GROUND, { w: PAD.w, anchor: [0.5, 1] })) {
        paperRect(g, PAD.x - 140, GROUND - 80, 280, 80, { fill: C.greyLight, radius: 8, seed: 3 });
      }

      // countdown sign on a post, left of the pad
      const counting = play && !held && !launched;
      if (play) {
        const n = shown(countdown);
        const label = checks >= N ? 'READY' : held ? 'ON HOLD' : `LAUNCH IN ${n}`;
        const pop = counting && !ctx.reducedMotion ? 1 + 0.08 * pulse(((countdown / grace) * 3) % 1) : 1;
        g.save();
        g.translate(PAD.x - 4, 156);
        g.scale(pop, pop);
        sign(g, 0, 0, label, { size: 34, fill: checks >= N ? C.green : held ? C.white : C.yellow, colour: counting ? C.red : C.navy, rotate: -0.03 });
        g.restore();
      }

      // our rocket (Otto rides inside)
      const shakeA = play ? rocketShake.v : 0;
      const jx = Math.sin(t * 61) * 2.2 * shakeA, jy = Math.cos(t * 47) * 1.4 * shakeA;
      if (flame > 0) drawFlame(g, rx + jx, ry + jy, rrot, ROCKET_W, t, flame);
      if (inPond > 0) {
        // nose-down in the pond, fins up, slightly bobbing
        g.save();
        g.beginPath();
        g.rect(0, 0, 1280, POND.bottom - 58);
        g.clip();
        drawRocket(g, rx, POND.bottom - 58 + 190 - inPond * 96 + Math.sin(t * 4) * 3, Math.PI + 0.25, ROCKET_W, 1, true, t);
        g.restore();
      } else {
        drawRocket(g, rx + jx, ry + jy, rrot, ROCKET_W, rocketSquash.value, launched === 'win' || ctx.outcome === 'win', t);
      }

      // the checklist board
      g.save();
      g.translate(BOARD.x, BOARD.bottom);
      g.scale(1, boardBounce.value);
      const bh = BOARD.w * (324 / 257);
      if (!drawSprite(g, 'prop-checklist-board', 0, 0, { w: BOARD.w, anchor: [0.5, 1] })) {
        paperRect(g, -BOARD.w / 2, -bh, BOARD.w, bh * 0.68, { fill: C.paper, radius: 8, seed: 21 });
      }
      paperRect(g, -100, -bh + 22, 200, 198, { fill: C.offWhite, radius: 6, outline: null, shadow: 0, lift: 0, sheen: false, seed: 4 });
      const done = checks >= N;
      text(g, `${checks}/${N}`, 0, -bh + 52, { size: 46, colour: done ? C.greenDeep : C.navy });
      const cols = 3, rows = Math.ceil(N / cols);
      const cs = 34, gap = 14;
      const gx0 = -((cols - 1) * (cs + gap)) / 2, gy0 = -bh + 98;
      for (let i = 0; i < N; i++) {
        const cx = gx0 + (i % cols) * (cs + gap), cy = gy0 + Math.floor(i / cols) * (cs + (rows === 2 ? 16 : 6));
        paperRect(g, cx - cs / 2, cy - cs / 2, cs, cs, { fill: C.white, radius: 5, lineWidth: 3, lift: 1, shadow: 0.3, seed: 40 + i });
        if (i < checks) {
          const p = ease.backOut(clamp((t - tickPop[i]) / 0.15));
          g.save();
          g.translate(cx, cy);
          g.scale(p, p);
          tick(g, C.greenDeep);
          g.restore();
        } else if (ctx.outcome === 'lose' && ctx.gagTime > 0.25) {
          g.save();
          g.translate(cx, cy);
          const p = ease.backOut(phase(ctx.gagTime, 0.25 + i * 0.05, 0.15));
          g.scale(p, p);
          cross(g);
          g.restore();
        }
      }
      g.restore();

      // Otto at capability size, ticking the checklist while you hold (v3: too big to fit, so
      // only its lower half shows, in front of the board's corner)
      {
        const o = OTTO_AT[ctx.ottoVersion - 1];
        const i = Math.min(checks, N - 1);
        const cell = cellPos(i);
        const ticking = play && held && checks < N;
        const wave = ctx.outcome === 'win' && ctx.gagTime > 0.3;
        drawOtto(g, {
          x: o.x, y: o.y, radius: o.r, version: ctx.ottoVersion, t, seed: 8, ground: null,
          eye: ctx.outcome === 'lose' ? (ctx.gagTime > 1.2 ? 'sad' : 'wide') : wave || checks >= N ? 'happy' : 'dot',
          lookAt: launched ? { x: rx, y: ry - 100 } : { x: BOARD.x, y: BOARD.bottom - 200 },
          armL: ticking ? { to: { x: cell.x + 8 + Math.sin(t * 30) * 6, y: cell.y - 4 }, hand: 'point', size: Math.min(24, o.r * 0.32) }
            : wave ? { to: { x: o.x - o.r * 1.2, y: o.y - o.r * 0.2 + Math.sin(t * 12) * 20 }, hand: 'palm', size: Math.min(28, o.r * 0.34) } : null,
        });
      }

      // the WAIT button
      const sq = 1 - btnPress.value * 0.22;
      const btnTop = BTN.bottom - BTN.w * (140 / 164);
      if (play && !held && !launched) {
        g.save();
        g.globalAlpha = 0.3 + 0.25 * pulseOf(ctx, t, 1.6, 0.6);
        g.strokeStyle = C.white;
        g.lineWidth = 8;
        g.beginPath();
        g.ellipse(BTN.x, btnTop + 52, 128, 60, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      if (!drawSprite(g, 'prop-launch-button', BTN.x, BTN.bottom, { w: BTN.w, anchor: [0.5, 1], squash: sq })) {
        paperRect(g, BTN.x - 100, BTN.bottom - 80, 200, 80, { fill: C.navy, radius: 10 });
        paperCircle(g, BTN.x, BTN.bottom - 110 * sq, 70, { fill: C.yellow });
      }
      const label = done && held ? 'LET GO!' : 'HOLD: WAIT';
      text(g, label, BTN.x, BTN.bottom - 38, { size: done && held ? 36 : 30, colour: done && held ? C.green : C.white, outline: C.navy, outlineWidth: 6, maxWidth: 190 });
      if (done && held && play) {
        g.save();
        g.globalAlpha = 0.5 + 0.5 * pulseOf(ctx, t, 3, 1);
        g.strokeStyle = C.green;
        g.lineWidth = 7;
        g.beginPath();
        g.ellipse(BTN.x, btnTop + 52, 130, 62, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      }
      if (play && !everHeld) handHint(g, BTN.x + 30, btnTop + 40, t, 'hold');

      // taunts
      for (const b of bubbles) {
        const age = t - b.t0;
        if (age > 1.1 || launched) continue;
        const sc = ease.backOut(clamp(age / 0.18)) * (1 - phase(age, 0.9, 0.2));
        const c = crew[2 + b.side];
        say(g, c.x + (b.side ? -70 : 30), c.y - 150, b.text, { tail: { x: c.x, y: c.y - c.size * 1.3 }, scale: sc, size: 26 });
      }
      if (rivalT >= 0 && rivalT < 0.8 && play) exclaim(g, crew[1].x + 30, crew[1].y - 150, '!', ease.backOut(clamp(rivalT / 0.2)) * (1 - phase(rivalT, 0.6, 0.2)));

      // ducks flung out of the pond
      for (const d of ducks) {
        if (d.y > 800) continue;
        if (!drawSprite(g, 'prop-duck', d.x, d.y, { w: 50, rotate: d.rot, anchor: [0.5, 0.5] })) paperCircle(g, d.x, d.y, 16, { fill: C.yellow });
      }

      // win: the checklist you can vouch for, held up high
      if (banner.value > 0.02) {
        g.save();
        g.translate(BOARD.x, 140);
        g.scale(banner.value, banner.value);
        sign(g, 0, 0, autoLaunch ? 'ALL CHECKED · GO!' : `ALL ${N} CHECKED!`, { size: 40, fill: C.green, colour: C.navy, rotate: -0.04 });
        g.restore();
      }
    },

    bot(outcome: Outcome): BotScript {
      return (function* () {
        yield* wait(0.15);
        if (outcome === 'win') {
          yield* press(BTN.x, BTN.bottom - 80);
          yield* waitUntil(() => checks >= N);
          yield* wait(0.08);
          yield* release(BTN.x, BTN.bottom - 80);
        } else {
          // panics when the rival makes noise (or after a couple of ticks)
          yield* press(BTN.x, BTN.bottom - 80);
          yield* waitUntil(() => checks >= Math.min(3, N - 2) || rivalT >= 0);
          yield* release(BTN.x, BTN.bottom - 80);
        }
        yield* idle();
      })();
    },
  };
}

// ---------------------------------------------------------------- drawing helpers

/** Rocket centred on its base point (x, y = bottom of the fins), rotated about its middle. */
function drawRocket(g: G, x: number, y: number, rot: number, w: number, squash: number, happy: boolean, t: number) {
  const h = w * (388 / 292);
  g.save();
  g.translate(x, y - h / 2);
  g.rotate(rot);
  g.scale(1 / Math.sqrt(squash), squash);
  g.translate(0, h / 2);
  if (!drawSprite(g, 'prop-rocket', 0, 0, { w, anchor: [0.5, 1] })) {
    g.fillStyle = C.white;
    g.strokeStyle = C.navy;
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(0, -h);
    g.quadraticCurveTo(w * 0.42, -h * 0.6, w * 0.25, -h * 0.12);
    g.lineTo(-w * 0.25, -h * 0.12);
    g.quadraticCurveTo(-w * 0.42, -h * 0.6, 0, -h);
    g.fill();
    g.stroke();
    g.fillStyle = C.red;
    g.beginPath();
    g.moveTo(-w * 0.25, -h * 0.4);
    g.lineTo(-w * 0.48, 0);
    g.lineTo(-w * 0.2, -h * 0.1);
    g.moveTo(w * 0.25, -h * 0.4);
    g.lineTo(w * 0.48, 0);
    g.lineTo(w * 0.2, -h * 0.1);
    g.fill();
  }
  // the porthole: plain glass (Otto is outside, ticking the checklist). A happy rocket's glass
  // catches a glint.
  const wy = -h * 0.585, wr = w * 0.15;
  g.fillStyle = C.sky;
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(2, wr * 0.14);
  g.beginPath();
  g.arc(0, wy, wr, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = Math.max(2, wr * 0.18);
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, wy, wr * 0.62, Math.PI * 1.1, Math.PI * (happy ? 1.65 : 1.4) + Math.sin(t) * 0.02);
  g.stroke();
  g.restore();
}

function drawFlame(g: G, x: number, y: number, rot: number, w: number, t: number, k = 1) {
  const h = w * (388 / 292);
  g.save();
  g.translate(x, y - h / 2);
  g.rotate(rot);
  g.translate(0, h / 2);
  const f = (0.8 + 0.2 * Math.sin(t * 60)) * k;
  for (const [col, s] of [[C.coral, 1], [C.yellow, 0.62], [C.white, 0.3]] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(-w * 0.2 * s, -4);
    g.quadraticCurveTo(-w * 0.16 * s, w * 0.5 * f * s, 0, w * 0.95 * f * s);
    g.quadraticCurveTo(w * 0.16 * s, w * 0.5 * f * s, w * 0.2 * s, -4);
    g.fill();
  }
  g.restore();
}

function tick(g: G, colour: string) {
  g.strokeStyle = colour;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-10, 0);
  g.lineTo(-2, 9);
  g.lineTo(13, -11);
  g.stroke();
}

function cross(g: G) {
  g.strokeStyle = C.red;
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-10, -10);
  g.lineTo(10, 10);
  g.moveTo(10, -10);
  g.lineTo(-10, 10);
  g.stroke();
}

function waterDrops(g: G, x: number, y: number, t: number, seed: number) {
  g.save();
  g.fillStyle = C.cyan;
  g.strokeStyle = C.navy;
  g.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) {
    const p = ((t * 1.6 + i * 0.33 + seed * 0.1) % 1);
    const dx = x + (i - 1) * 26, dy = y + p * 60;
    g.globalAlpha = 1 - p;
    g.beginPath();
    g.moveTo(dx, dy - 12);
    g.quadraticCurveTo(dx + 8, dy, dx, dy + 6);
    g.quadraticCurveTo(dx - 8, dy, dx, dy - 12);
    g.fill();
    g.stroke();
  }
  g.restore();
}

export const shipit: MicrogameDef = {
  meta: {
    id: 'shipit',
    number: '3.3',
    title: 'Ship It!',
    verb: 'WAIT FOR IT!',
    act: 3,
    stamp: 'Slow is a skill',
    lesson: 'The other team was rushing, so you rushed. Races push everyone to skip the checks. Being able to slow down is a safety feature.',
    // TODO(merge): SIX-RACE replaces SIX-NOTBYITSELF once src/content/sources.ts has the key
    sources: ['A4A-RESTRAINT', 'SIX-NOTBYITSELF'],
    timeoutOutcome: 'lose',
    gagSeconds: 1.9,
    input: ['hold', 'release'],
  },
  create,
  illustration(g, box, t) {
    const s = Math.min(box.w / 360, box.h / 300);
    const px = box.x + box.w * 0.55, pb = box.y + box.h * 0.97;
    if (!drawSprite(g, 'prop-duck-pond', px, pb, { w: 300 * s, anchor: [0.5, 1] })) {
      g.fillStyle = C.cyan;
      g.beginPath();
      g.ellipse(px, pb - 50 * s, 140 * s, 45 * s, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, pb - 58 * s - box.y);
    g.clip();
    drawRocket(g, px, pb - 58 * s + 100 * s, Math.PI + 0.25, 150 * s, 1, false, t);
    g.restore();
    drawTab(g, { x: box.x + box.w * 0.14, y: pb - 6 * s, size: 70 * s, colour: 'yellow', expression: 'sad', t, seed: 3 });
    waterDrops(g, box.x + box.w * 0.14, pb - 110 * s, 0.3, 3);
    void drawOtto;
  },
};
