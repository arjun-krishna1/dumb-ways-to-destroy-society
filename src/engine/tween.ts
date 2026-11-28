/** Easing, interpolation and spring helpers. All times are in seconds. */
export type Ease = (t: number) => number;

export const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => (a === b ? 0 : (v - a) / (b - a));
export const remap = (v: number, a0: number, a1: number, b0: number, b1: number, ease: Ease = ease_.linear): number =>
  lerp(b0, b1, ease(clamp(invLerp(a0, a1, v))));
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp(invLerp(a, b, v));
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach (lambda ~ 1/time-constant). */
export const damp = (a: number, b: number, lambda: number, dt: number): number => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const approach = (v: number, target: number, step: number): number =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target);
/** 0→1→0 over [0,1]. */
export const pulse = (t: number): number => Math.sin(clamp(t) * Math.PI);
/** Progress of `t` through the window [start, start+dur], clamped to [0,1]. */
export const phase = (t: number, start: number, dur: number): number => clamp((t - start) / dur);

const c1 = 1.70158;
const c3 = c1 + 1;
const ease_ = {
  linear: (t: number) => t,
  quadIn: (t: number) => t * t,
  quadOut: (t: number) => 1 - (1 - t) * (1 - t),
  quadInOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  cubicIn: (t: number) => t * t * t,
  cubicOut: (t: number) => 1 - Math.pow(1 - t, 3),
  cubicInOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  sineInOut: (t: number) => -(Math.cos(Math.PI * t) - 1) / 2,
  expoOut: (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  backIn: (t: number) => c3 * t * t * t - c1 * t * t,
  backOut: (t: number) => 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2),
  elasticOut: (t: number) =>
    t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1,
  bounceOut: (t: number) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};
export const ease: Readonly<Record<keyof typeof ease_, Ease>> = ease_;

/** Damped spring toward `target`. Great for squash, pops and anything that should settle. */
export class Spring {
  value: number;
  target: number;
  velocity = 0;
  constructor(value = 0, public stiffness = 220, public damping = 16) {
    this.value = value;
    this.target = value;
  }
  update(dt: number): number {
    const f = -this.stiffness * (this.value - this.target) - this.damping * this.velocity;
    this.velocity += f * dt;
    this.value += this.velocity * dt;
    return this.value;
  }
  /** Add instantaneous velocity (a "boing"). */
  kick(v: number): void {
    this.velocity += v;
  }
  snap(v: number): void {
    this.value = this.target = v;
    this.velocity = 0;
  }
  get settled(): boolean {
    return Math.abs(this.value - this.target) < 0.001 && Math.abs(this.velocity) < 0.01;
  }
}

/** Two-axis spring, e.g. for a dragged object trailing the pointer. */
export class Spring2 {
  x: Spring;
  y: Spring;
  constructor(x = 0, y = 0, stiffness = 260, damping = 22) {
    this.x = new Spring(x, stiffness, damping);
    this.y = new Spring(y, stiffness, damping);
  }
  setTarget(x: number, y: number): void {
    this.x.target = x;
    this.y.target = y;
  }
  update(dt: number): void {
    this.x.update(dt);
    this.y.update(dt);
  }
  snap(x: number, y: number): void {
    this.x.snap(x);
    this.y.snap(y);
  }
}

/** Remembers the previous fixed-step value so draw() can interpolate with the loop's alpha. */
export class Interp {
  prev: number;
  cur: number;
  constructor(v = 0) {
    this.prev = this.cur = v;
  }
  set(v: number): void {
    this.prev = this.cur;
    this.cur = v;
  }
  get(alpha: number): number {
    return lerp(this.prev, this.cur, alpha);
  }
}

export interface Vec {
  x: number;
  y: number;
}
export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(bx - ax, by - ay);
