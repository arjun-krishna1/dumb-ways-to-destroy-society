/**
 * Bot helpers. A bot is a generator that yields pointer actions in stage coordinates; the
 * harness advances it once per fixed step and sends each action through the real input path
 * (DOM PointerEvents in the browser). `const dt = yield` receives the step length.
 *
 *   *bot(outcome) {
 *     yield* wait(0.4);
 *     if (outcome === 'win') yield* drag(chip, card);
 *     else yield* idle();
 *   }
 */
export interface BotAction {
  type: 'down' | 'move' | 'up';
  x: number;
  y: number;
}
export type BotYield = BotAction | BotAction[] | undefined;
export type BotScript = Generator<BotYield, void, number>;
type P = { x: number; y: number };

export function* wait(seconds: number): BotScript {
  let t = 0;
  while (t < seconds) t += (yield) ?? 1 / 60;
}

/** Yield until pred() is true (checked every step) or timeout seconds pass. */
export function* waitUntil(pred: () => boolean, timeout = 10): BotScript {
  let t = 0;
  while (!pred() && t < timeout) t += (yield) ?? 1 / 60;
}

export function* tap(x: number, y: number): BotScript {
  yield { type: 'move', x, y };
  yield { type: 'down', x, y };
  yield* wait(0.06);
  yield { type: 'up', x, y };
}

export function* press(x: number, y: number): BotScript {
  yield { type: 'move', x, y };
  yield { type: 'down', x, y };
}

export function* release(x: number, y: number): BotScript {
  yield { type: 'up', x, y };
}

export function* hold(x: number, y: number, seconds: number): BotScript {
  yield* press(x, y);
  yield* wait(seconds);
  yield* release(x, y);
}

/**
 * Press at `from`, glide to `to` over `seconds` (eased, a few px of wobble like a finger),
 * release. `to` may be a function so moving targets are tracked.
 */
export function* drag(from: P | (() => P), to: P | (() => P), seconds = 0.4): BotScript {
  const a = typeof from === 'function' ? from() : from;
  yield* press(a.x, a.y);
  yield* wait(0.05);
  let t = 0;
  while (t < seconds) {
    t += (yield) ?? 1 / 60;
    const b = typeof to === 'function' ? to() : to;
    const k = Math.min(1, t / seconds);
    const e = k * k * (3 - 2 * k);
    yield { type: 'move', x: a.x + (b.x - a.x) * e + Math.sin(t * 20) * 2, y: a.y + (b.y - a.y) * e };
  }
  const b = typeof to === 'function' ? to() : to;
  yield { type: 'move', x: b.x, y: b.y };
  yield* wait(0.05);
  yield { type: 'up', x: b.x, y: b.y };
}

/** Do nothing until the round ends (lets the timeout decide). */
export function* idle(): BotScript {
  for (;;) yield;
}
