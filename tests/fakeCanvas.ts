/** A do-nothing CanvasRenderingContext2D so draw() code can be exercised headlessly. */
export function fakeContext(): CanvasRenderingContext2D {
  const store: Record<string | symbol, unknown> = {};
  const special: Record<string, unknown> = {
    measureText: (s: string) => ({ width: String(s).length * 10 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => null,
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
  };
  let calls = 0;
  const proxy = new Proxy(store, {
    get(_t, p) {
      if (p === '__calls') return calls;
      if (typeof p === 'string' && p in special) return special[p];
      if (p in store) return store[p];
      return (..._args: unknown[]) => {
        calls++;
      };
    },
    set(_t, p, v) {
      store[p] = v;
      return true;
    },
  });
  return proxy as unknown as CanvasRenderingContext2D;
}
