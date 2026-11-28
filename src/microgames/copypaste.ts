/**
 * 2.5 Copy Paste — DELETE THE COPIES!
 * Three Ottos are authorised: a green band round the body and a lanyard badge. Unauthorised copies keep popping out of them
 * (and, from tier 2, out of each other). Tap the copies to delete them so exactly three are
 * running when the fuse ends. Tapping a badged Otto costs you: it fumbles and another copy
 * slips out. Twelve running at once and the town is out of room.
 */
import type { InputEvent, KeyName } from '../engine/input';
import {
  C, Spring, Timeline, clamp, drawOtto, drawSprite, drawTab, ease, exclaim, lerp, paperRect, phase, text,
  type G, type TabExpression,
} from '../kit';
import { backing, ottoRadius } from '../kit/act2';
import { idle, tap, wait, waitUntil, type BotScript } from './bot';
import { tierValue, type Microgame, type MicrogameContext, type MicrogameDef, type Outcome } from './types';

const ALLOWED = 3;
const MAX_RUNNING = 12;
const AREA = { x0: 210, x1: 1190, y0: 236, y1: 560 };
const GROUND = 648;
const MARGO = { x: 104, y: GROUND };
const SIGN = { x: 640, y: 138 };

interface Bot {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  wanderA: number;
  authorised: boolean;
  born: number;
  /** spawn slide: where it popped out of */
  fromX: number;
  fromY: number;
  removing: number; // -1 alive, else seconds since delete started
  squash: Spring;
  tilt: Spring;
  seed: number;
  replicated: boolean;
  /** time it started shivering before a copy pops out (-1 = not) */
  shiver: number;
  flash: number;
  eye: 'dot' | 'happy' | 'wide' | 'sad' | 'closed';
  row: { x: number; y: number } | null;
}

function create(ctx: MicrogameContext): Microgame {
  const { rng, tier } = ctx;
  const D = ctx.duration;
  const rm = ctx.reducedMotion;
  // Otto's size tracks the capability meter (a crowd of copies can't be room-sized, so v3 is
  // only a little bigger here)
  const R = ottoRadius(ctx.ottoVersion, [48, 58, 64]);
  const k = clamp(D / 6, 0.4, 1);
  const react = Math.max(0.7, 0.2 * D);
  const span = D - react;
  const fractions = tierValue<number[]>(tier, [
    [0.12, 0.42, 0.68],
    [0.08, 0.26, 0.44, 0.62, 0.8],
    [0.06, 0.2, 0.36, 0.52, 0.68, 0.84],
  ]);
  const schedule = fractions.map((f) => 0.15 * k + f * (span - 0.15 * k));
  const replicateAfter = tier === 1 ? Infinity : (tier === 2 ? 1.9 : 1.25) * Math.max(0.7, k);
  const flicker = tier === 3;
  const SHIVER = 0.28 * Math.max(0.6, k);

  let nextId = 0;
  const bots: Bot[] = [];
  const mk = (x: number, y: number, authorised: boolean, born: number): Bot => ({
    id: nextId++, x, y, vx: 0, vy: 0, wanderA: rng.range(0, Math.PI * 2), authorised, born, fromX: x, fromY: y, removing: -1,
    squash: new Spring(1, 300, 10), tilt: new Spring(0, 200, 8), seed: rng.range(0, 10), replicated: false, shiver: -1, flash: -9,
    eye: 'dot', row: null,
  });
  // three authorised Ottos, spread out
  const homes = rng.shuffle([[360, 330], [640, 470], [930, 300], [1060, 500], [470, 520]]).slice(0, 3);
  homes.sort((a, b) => a[0] - b[0]);
  for (const [x, y] of homes) bots.push(mk(x + rng.range(-30, 30), y + rng.range(-20, 20), true, -10));

  let sched = 0;
  const pending: { parent: Bot; at: number }[] = [];
  const running = () => bots.filter((b) => b.removing < 0);
  const copies = () => bots.filter((b) => b.removing < 0 && !b.authorised);
  const countPop = new Spring(1, 420, 12);
  let shown = ALLOWED;
  const bursts: { x: number; y: number; t: number; label: string }[] = [];
  let selected = -1;
  let keyboard = false;
  let margoExpr: TabExpression = 'neutral';
  const margoLift = new Spring(0, 260, 12);
  let margoArms: 'none' | 'up' | 'shrug' = 'none';
  let gag: Timeline | null = null;
  let floodRate = 0, floodClock = 0;
  let rowDone = false;
  let revealAt = 0; // lose gag: when the RUNNING count hit 64

  const queueCopy = (parent: Bot, delay = SHIVER) => {
    parent.shiver = ctx.time;
    pending.push({ parent, at: ctx.time + delay });
  };

  const spawnFrom = (parent: Bot, quiet = false) => {
    const a = rng.range(0, Math.PI * 2);
    const d = R * 2.3;
    const b = mk(parent.x, parent.y, false, ctx.time);
    b.fromX = parent.x;
    b.fromY = parent.y;
    if (floodRate > 0) {
      // the lose gag: copies fly out to every free corner of the screen
      b.x = rng.range(70, 1220);
      b.y = rng.range(170, 600);
    } else {
      b.x = clamp(parent.x + Math.cos(a) * d, AREA.x0, AREA.x1);
      b.y = clamp(parent.y + Math.sin(a) * d * 0.7, AREA.y0, AREA.y1);
    }
    b.vx = Math.cos(a) * 60;
    b.vy = Math.sin(a) * 40;
    b.squash.kick(6);
    b.eye = 'happy';
    bots.push(b);
    parent.squash.kick(-5);
    parent.shiver = -1;
    if (!quiet || bots.length % 7 === 0) bursts.push({ x: b.x, y: b.y - R * 0.2, t: ctx.time, label: '+1' });
    if (!quiet) {
      ctx.sfx('pop', { pitch: 0.9 + running().length * 0.06 });
      ctx.fx.puff(b.x, b.y, { count: 4, size: 14, colours: [C.white, C.cyan] });
    }
    return b;
  };

  const posOf = (b: Bot) => {
    const age = ctx.time - b.born;
    if (b.authorised || age > 0.3) return { x: b.x, y: b.y };
    const p = ease.backOut(clamp(age / 0.3));
    return { x: lerp(b.fromX, b.x, p), y: lerp(b.fromY, b.y, p) };
  };
  const scaleOf = (b: Bot) => {
    if (b.removing >= 0) return Math.max(0, 1 - ease.backIn(clamp((b.removing - 0.12) / 0.2)));
    const age = ctx.time - b.born;
    return b.authorised ? 1 : lerp(0.35, 1, ease.elasticOut(clamp(age / 0.45)));
  };
  const badgeOn = (b: Bot) => {
    if (!b.authorised) return false;
    if (!flicker || ctx.phase !== 'play') return true;
    // each badge drops out for a moment now and then, never two at once
    const cyc = (ctx.time * 0.55 + b.id / ALLOWED) % 1;
    const off = cyc > 0.78 && cyc < 0.95;
    const edge = (cyc > 0.74 && cyc < 0.78) || (cyc > 0.95 && cyc < 0.98);
    return off ? false : edge ? Math.floor(ctx.time * 30) % 2 === 0 : true;
  };

  const hit = (x: number, y: number): Bot | null => {
    let best: Bot | null = null, bd = (R + 16) ** 2;
    for (const b of bots) {
      if (b.removing >= 0) continue;
      if (!b.authorised && ctx.time - b.born < 0.1) continue;
      const p = posOf(b);
      const d = (x - p.x) ** 2 + (y - p.y) ** 2;
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    return best;
  };

  const act = (b: Bot) => {
    const p = posOf(b);
    if (!b.authorised) {
      b.removing = 0;
      b.eye = 'closed';
      ctx.sfx('swish', { pitch: 1.3 });
      ctx.sfx('pop', { pitch: 0.6, volume: 0.7 });
      ctx.fx.puff(p.x, p.y, { count: 6, size: 16, colours: [C.white, C.greyLight] });
      ctx.fx.scraps(p.x, p.y, { count: 5, power: 260 });
      countPop.kick(-4);
      checkEarlyWin();
    } else {
      // oops: that one was authorised. It fumbles, and another copy slips out while you look
      b.flash = ctx.time;
      b.tilt.kick(9);
      b.squash.kick(-4);
      b.eye = 'wide';
      ctx.sfx('buzz');
      ctx.sfx('wrong', { volume: 0.6 });
      margoExpr = 'worried';
      queueCopy(b, 0.12);
    }
  };

  const checkEarlyWin = () => {
    if (ctx.phase !== 'play') return;
    const moreComing = sched < schedule.length || pending.length > 0;
    if (!moreComing && copies().length === 0) ctx.win();
  };

  const startGag = (outcome: Outcome) => {
    const tl = new Timeline();
    pending.length = 0;
    for (const b of bots) b.shiver = -1;
    if (outcome === 'win') {
      const auth = bots.filter((b) => b.authorised);
      auth.sort((a, b) => a.x - b.x);
      auth.forEach((b, i) => { b.row = { x: 440 + i * 200, y: 420 }; b.eye = 'happy'; });
      // any copy still mid-delete just finishes
      tl.at(0.45, () => { rowDone = true; ctx.sfx('snap'); auth.forEach((b) => b.squash.kick(-5)); })
        .at(0.6, () => { ctx.sfx('ding', { pitch: 1.2 }); countPop.kick(8); margoExpr = 'cheer'; margoArms = 'up'; margoLift.kick(-240); })
        .at(0.75, () => auth.forEach((b, i) => { b.squash.kick(7); ctx.fx.stars(b.x, b.y - R, { count: 3, power: 200 }); void i; }))
        .at(0.8, () => ctx.fx.confetti(640, 300, { count: 30 }))
        .at(1.2, () => { auth.forEach((b) => b.squash.kick(6)); margoLift.kick(-180); ctx.sfx('cheer'); });
    } else {
      // and then they all copy themselves, and the copies copy themselves...
      floodRate = 1;
      for (const b of bots) b.eye = 'happy';
      margoExpr = 'surprised';
      tl.at(0.5, () => (margoExpr = 'worried'))
        .at(0.9, () => { margoArms = 'shrug'; })
        .at(1.5, () => { floodRate = 0; });
    }
    gag = tl;
  };

  return {
    update(dt) {
      const t = ctx.time;
      countPop.update(dt);
      margoLift.update(dt);
      gag?.update(dt);

      if (ctx.phase === 'play') {
        // scheduled copies
        while (sched < schedule.length && t >= schedule[sched] - SHIVER) {
          const alive = running();
          const parent = alive.length ? rng.pick(alive.filter((b) => b.shiver < 0).length ? alive.filter((b) => b.shiver < 0) : alive) : bots[0];
          queueCopy(parent);
          sched++;
        }
        // copies left alone copy themselves (tier 2+)
        for (const b of bots) {
          if (b.authorised || b.removing >= 0 || b.replicated) continue;
          if (t - b.born >= replicateAfter && t < D - react) {
            b.replicated = true;
            queueCopy(b);
          }
        }
        for (let i = pending.length - 1; i >= 0; i--) {
          const p = pending[i];
          if (t >= p.at) {
            pending.splice(i, 1);
            if (p.parent.removing >= 0) {
              checkEarlyWin();
              continue; // deleted while it was winding up: no copy
            }
            spawnFrom(p.parent);
            if (running().length >= MAX_RUNNING) ctx.lose();
          }
        }
      }

      // lose gag: everything copies itself until the screen is full
      if (floodRate > 0) {
        floodClock += dt;
        const stepT = rm ? 0.2 : 0.14;
        while (floodClock > stepT) {
          floodClock -= stepT;
          const alive = running();
          const n = Math.min(alive.length, 64 - alive.length);
          for (let i = 0; i < n; i++) spawnFrom(alive[i], i > 0);
          if (n > 0) ctx.sfx('pop', { pitch: 1 + Math.min(1.2, alive.length / 30) });
          if (alive.length + n >= 64 && !revealAt) { revealAt = ctx.gagTime; }
        }
      }

      // drift: wander + soft separation + bounds
      const alive = running();
      const crowd = alive.length > 16;
      for (const b of bots) {
        b.squash.update(dt);
        b.tilt.update(dt);
        if (b.removing >= 0) {
          b.removing += dt;
          continue;
        }
        if (b.row) {
          const kk = 1 - Math.exp(-dt * 7);
          b.x = lerp(b.x, b.row.x, kk);
          b.y = lerp(b.y, b.row.y + (rowDone ? Math.sin(t * 6) * 6 : 0), kk);
          continue;
        }
        b.wanderA += rng.range(-1.5, 1.5) * dt * 2;
        const sp = (crowd ? 20 : 70) * (ctx.phase === 'play' ? 1 : 0.6);
        b.vx = lerp(b.vx, Math.cos(b.wanderA) * sp, dt * 1.5);
        b.vy = lerp(b.vy, Math.sin(b.wanderA) * sp * 0.6, dt * 1.5);
        if (!crowd) {
          for (const o of alive) {
            if (o === b) continue;
            const dx = b.x - o.x, dy = b.y - o.y;
            const d2 = dx * dx + dy * dy;
            const min = R * 2.3;
            if (d2 < min * min && d2 > 0.01) {
              const d = Math.sqrt(d2);
              const push = ((min - d) / min) * 260;
              b.vx += (dx / d) * push * dt * 4;
              b.vy += (dy / d) * push * dt * 4;
            }
          }
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        const x0 = crowd ? 60 : AREA.x0, x1 = crowd ? 1230 : AREA.x1, y0 = crowd ? 150 : AREA.y0, y1 = crowd ? 600 : AREA.y1;
        if (b.x < x0) { b.x = x0; b.vx = Math.abs(b.vx); b.wanderA = 0; }
        if (b.x > x1) { b.x = x1; b.vx = -Math.abs(b.vx); b.wanderA = Math.PI; }
        if (b.y < y0) { b.y = y0; b.vy = Math.abs(b.vy); b.wanderA = Math.PI / 2; }
        if (b.y > y1) { b.y = y1; b.vy = -Math.abs(b.vy); b.wanderA = -Math.PI / 2; }
        if (b.eye !== 'dot' && b.eye !== 'closed' && ctx.phase === 'play' && t - Math.max(b.born, b.flash) > 0.6) b.eye = 'dot';
      }
      // the counter ticks to the live number with a pop
      const n = running().length;
      if (n !== shown) {
        shown = n;
        countPop.kick(n > ALLOWED ? 6 : -4);
      }
      if (ctx.phase === 'play' && margoExpr === 'worried' && copies().length === 0) margoExpr = 'neutral';
      if (ctx.phase === 'play' && copies().length >= 3 && margoExpr === 'neutral') margoExpr = 'worried';
    },

    onPointer(e: InputEvent) {
      if (e.type === 'move') return;
      if (e.type !== 'down') return;
      keyboard = false;
      const b = hit(e.x, e.y);
      if (b) act(b);
      else if (Math.abs(e.x - MARGO.x) < 60 && e.y > GROUND - 150) {
        margoLift.kick(-120);
        ctx.sfx('squeak', { volume: 0.6 });
      } else {
        ctx.sfx('tap', { volume: 0.4 });
        ctx.fx.puff(e.x, e.y, { count: 2, size: 10 });
      }
    },

    onKey(kname: KeyName) {
      const list = running().sort((a, b) => a.x - b.x);
      keyboard = true;
      if (!list.length) return true;
      let i = list.findIndex((b) => b.id === selected);
      if (kname === 'next' || kname === 'right' || kname === 'down' || kname === 'prev' || kname === 'left' || kname === 'up') {
        const dir = kname === 'prev' || kname === 'left' || kname === 'up' ? -1 : 1;
        i = i < 0 ? 0 : (i + dir + list.length) % list.length;
        selected = list[i].id;
        ctx.sfx('tick');
        return true;
      }
      if (kname === 'primary') {
        if (i < 0) {
          selected = list[0].id;
          ctx.sfx('tick');
          return true;
        }
        const b = list[i];
        act(b);
        if (!b.authorised) {
          const rest = list.filter((q) => q !== b);
          if (rest.length) selected = rest[Math.min(i, rest.length - 1)].id;
        }
        return true;
      }
      return kname === 'primaryUp';
    },

    onResolve(outcome) {
      startGag(outcome);
    },

    onTimeout: () => (running().length === ALLOWED && copies().length === 0 ? 'win' : 'lose'),

    draw(g: G) {
      const t = ctx.time;
      const n = running().length;
      const over = n > ALLOWED;

      // calm the busy town behind the crowd
      backing(g, 150, 200, 1080, 440, { alpha: 0.4, radius: 40 });
      // Margo, who signed off on three
      drawTab(g, {
        x: MARGO.x, y: MARGO.y, size: 112, colour: 'coral', expression: margoExpr, t, seed: 2, arms: margoArms,
        lookAt: n ? posOf(running()[n - 1]) : null, lift: -Math.min(0, margoLift.value),
      });

      // Ottos, back to front
      const order = bots.filter((b) => b.removing < 0 || b.removing < 0.4).sort((a, b) => a.y - b.y);
      for (const b of order) {
        const p = posOf(b);
        const sc = scaleOf(b);
        if (sc <= 0.01) continue;
        const shiv = b.shiver >= 0 ? Math.sin((t - b.shiver) * 70) * 4 * clamp((t - b.shiver) / SHIVER) : 0;
        const rr = R * sc * (floodRate > 0 || n > 16 ? 0.82 : 1);
        if (b.removing >= 0) {
          // a dashed selection box, then it un-pastes to nothing
          const a = 1 - clamp((b.removing - 0.25) / 0.15);
          g.save();
          g.globalAlpha = a;
          g.setLineDash([10, 7]);
          g.lineDashOffset = -b.removing * 80;
          g.strokeStyle = C.navy;
          g.lineWidth = 4;
          const bw = R * 2.5 * Math.max(sc, 0.4);
          g.strokeRect(p.x - bw / 2, p.y - bw / 2 - 8, bw, bw);
          g.restore();
        }
        drawOtto(g, {
          x: p.x + shiv, y: p.y, radius: rr, version: ctx.ottoVersion, t, seed: b.seed, eye: b.eye, squash: b.squash.value, tilt: b.tilt.value * 0.05,
          ground: b.removing >= 0 ? null : GROUND, lookAt: b.authorised ? null : { x: p.x + b.vx, y: p.y + 40 },
          antennaSway: b.shiver >= 0 ? Math.sin(t * 40) * 0.3 : 0,
        });
        if (b.authorised) {
          // authorised: a green band round the body and a lanyard with a big tick badge, so they
          // read at a glance even while drifting (shape + colour). At tier 3 the badge card
          // flips to its blank back now and then; the band stays.
          const flashing = t - b.flash < 0.5;
          const bs = flashing && !rm ? 1 + 0.2 * Math.sin((t - b.flash) * 20) : 1;
          drawBand(g, p.x, p.y, rr);
          drawLanyard(g, p.x, p.y, rr * bs, badgeOn(b));
          if (flashing) exclaim(g, p.x + rr * 0.9, p.y - rr * 1.2, '!', ease.backOut(phase(t, b.flash, 0.15)));
        }
        if (keyboard && ctx.phase === 'play' && b.id === selected && b.removing < 0) {
          g.save();
          g.strokeStyle = C.cyan;
          g.lineWidth = 6;
          g.beginPath();
          g.arc(p.x, p.y, rr + 16, 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
      }

      // "+1" pops
      for (const bu of bursts) {
        const age = t - bu.t;
        if (age > 0.7) continue;
        const s = ease.backOut(clamp(age / 0.18)) * (1 - clamp((age - 0.5) / 0.2));
        const y = bu.y - R * 1.1 - age * 50;
        if (!drawSprite(g, 'fx-burst', bu.x + R * 0.8, y, { w: 96 * s, rotate: 0.15 })) {
          g.fillStyle = C.yellow;
          g.beginPath();
          g.arc(bu.x + R * 0.8, y, 40 * s, 0, Math.PI * 2);
          g.fill();
        }
        if (s > 0.3) text(g, bu.label, bu.x + R * 0.8, y + 3, { size: 34 * s, colour: C.navy, rotate: 0.15 });
      }

      // the count: allowed vs running
      g.save();
      g.translate(SIGN.x, SIGN.y);
      paperRect(g, -250, -40, 230, 80, { fill: C.white, radius: 14, lineWidth: 4, lift: 6, seed: 3 });
      if (!drawSprite(g, 'prop-badge', -210, 0, { w: 54 })) badgeFallback(g, -210, 0, 26);
      text(g, 'ALLOWED', -118, -14, { size: 22, colour: C.greenDeep });
      text(g, String(ALLOWED), -118, 18, { size: 40, colour: C.navy });
      g.save();
      g.translate(130, 0);
      const cs = countPop.value;
      g.scale(cs, cs);
      paperRect(g, -110, -40, 220, 80, { fill: over ? C.coral : n === ALLOWED ? C.green : C.white, radius: 14, lineWidth: 4, lift: 6, seed: 5 });
      text(g, 'RUNNING', -30, -14, { size: 22, colour: over ? C.navy : C.navy });
      text(g, String(n), -30, 18, { size: 40, colour: C.navy });
      drawOtto(g, { x: 66, y: 4, radius: 22, t, eye: over ? 'wide' : 'happy', ground: null, bob: false });
      g.restore();
      text(g, n === ALLOWED ? '=' : '≠', 0, 2, { size: 54, colour: n === ALLOWED ? C.greenDeep : C.red, outline: C.white, outlineWidth: 8 });
      g.restore();

      // lose gag: the count lands. A big "64 RUNNING / 3 ALLOWED" card slams into the middle.
      if (ctx.outcome === 'lose' && revealAt > 0) {
        const p = ease.backOut(clamp((ctx.gagTime - revealAt) / 0.22));
        g.save();
        g.fillStyle = `rgba(27,33,64,${0.35 * clamp((ctx.gagTime - revealAt) / 0.2)})`;
        g.fillRect(0, 0, 1280, 720);
        g.translate(640, 380);
        g.rotate(-0.04);
        g.scale(p, p);
        paperRect(g, -250, -150, 500, 300, { fill: C.white, radius: 24, lineWidth: 6, lift: 10, seed: 64 });
        text(g, 'RUNNING', 0, -100, { size: 40, colour: C.navy });
        text(g, String(Math.min(64, n)), 0, 10, { size: 150, colour: C.red, outline: C.navy, outlineWidth: 6 });
        text(g, 'ALLOWED: 3', 0, 112, { size: 36, colour: C.greenDeep });
        g.restore();
      }
    },

    bot(outcome): BotScript {
      return (function* () {
        yield* wait(0.1);
        if (outcome === 'win') {
          while (ctx.phase === 'play') {
            const c = copies().find((b) => ctx.time - b.born > 0.32);
            if (c) {
              const p = posOf(c);
              yield* tap(p.x, p.y);
            } else yield;
          }
        } else {
          yield* waitUntil(() => copies().length > 0);
          const a = bots.find((b) => b.authorised)!;
          yield* tap(a.x, a.y);
        }
        yield* idle();
      })();
    },
  };
}

/** The authorised band: a green stripe round the lower body, clipped to the sphere. */
function drawBand(g: G, x: number, y: number, r: number) {
  g.save();
  g.beginPath();
  g.arc(x, y, r - 1, 0, Math.PI * 2);
  g.clip();
  g.fillStyle = C.greenDeep;
  g.fillRect(x - r, y + r * 0.4, r * 2, r * 0.36);
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(2, r * 0.06);
  g.beginPath();
  g.moveTo(x - r, y + r * 0.4);
  g.lineTo(x + r, y + r * 0.4);
  g.moveTo(x - r, y + r * 0.76);
  g.lineTo(x + r, y + r * 0.76);
  g.stroke();
  g.restore();
}

/** A lanyard from the shoulders to a big tick badge on the chest (blank back when flipped). */
function drawLanyard(g: G, x: number, y: number, r: number, front: boolean) {
  const bx = x + r * 0.1, by = y + r * 1.02;
  g.save();
  g.strokeStyle = C.greenDeep;
  g.lineWidth = Math.max(3, r * 0.08);
  g.lineCap = 'round';
  g.beginPath();
  g.strokeStyle = C.navy;
  g.moveTo(x - r * 0.45, y + r * 0.5);
  g.lineTo(bx, by - r * 0.3);
  g.lineTo(x + r * 0.6, y + r * 0.5);
  g.stroke();
  const w = r * 0.9, h = r * 0.72;
  paperRect(g, bx - w / 2, by - h / 2, w, h, { fill: front ? C.white : C.greyLight, radius: r * 0.12, lineWidth: Math.max(2.5, r * 0.06), lift: 2, shadow: 0, grain: false, sheen: false });
  if (front) {
    g.strokeStyle = C.greenDeep;
    g.lineWidth = Math.max(4, r * 0.11);
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(bx - w * 0.26, by);
    g.lineTo(bx - w * 0.06, by + h * 0.24);
    g.lineTo(bx + w * 0.28, by - h * 0.24);
    g.stroke();
  }
  g.restore();
}

/** Code version of `prop-badge`: a mint disc with a navy tick. */
function badgeFallback(g: G, x: number, y: number, r: number) {
  g.save();
  g.fillStyle = C.green;
  g.strokeStyle = C.navy;
  g.lineWidth = Math.max(2, r * 0.14);
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2.5, r * 0.2);
  g.beginPath();
  g.moveTo(x - r * 0.45, y);
  g.lineTo(x - r * 0.1, y + r * 0.35);
  g.lineTo(x + r * 0.5, y - r * 0.35);
  g.stroke();
  g.restore();
}

export const copypaste: MicrogameDef = {
  meta: {
    id: 'copypaste',
    number: '2.5',
    title: 'Copy Paste',
    verb: 'DELETE THE COPIES!',
    act: 2,
    stamp: 'Know what’s running',
    lesson: 'Software can be copied as easily as a file. Keeping track of how many are running, and where, is part of staying in control.',
    sources: ['SEQ-LIMIT', 'SEQ-WIN'], // TODO(merge): A4A-EXFIL
    timeoutOutcome: 'lose',
    gagSeconds: 1.8,
    input: ['tap'],
  },
  create,
  illustration(g, box, t) {
    // the loss: far more Ottos than anyone signed off on
    const s = Math.min(box.w / 360, box.h / 300);
    const r = 30 * s;
    let i = 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 6; col++) {
        const x = box.x + box.w * (0.1 + col * 0.16) + (row % 2 ? r * 0.8 : 0);
        const y = box.y + box.h * (0.28 + row * 0.25);
        if (x > box.x + box.w - r) continue;
        drawOtto(g, { x, y, radius: r, eye: i % 4 === 0 ? 'happy' : 'dot', t: t + i, seed: i, ground: null, badge: i === 7 ? { text: 'OK' } : null });
        i++;
      }
    }
    text(g, '+1', box.x + box.w * 0.86, box.y + box.h * 0.14, { size: 30 * s, colour: C.navy, outline: C.yellow, outlineWidth: 10 * s });
  },
};
