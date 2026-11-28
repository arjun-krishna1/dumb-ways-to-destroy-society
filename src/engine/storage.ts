/**
 * localStorage wrapper that never throws. If storage is unavailable (private mode, sandboxed
 * iframe, quota) values live in memory for the session and the game carries on.
 */
export class Store {
  private memory = new Map<string, string>();
  private ok: boolean;

  constructor(private prefix = 'tuc:') {
    this.ok = probe();
  }

  get available(): boolean {
    return this.ok;
  }

  get<T>(key: string, fallback: T): T {
    const k = this.prefix + key;
    let raw: string | null | undefined = this.memory.get(k);
    if (this.ok) {
      try {
        raw = window.localStorage.getItem(k) ?? raw;
      } catch {
        this.ok = false;
      }
    }
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  set<T>(key: string, value: T): void {
    const k = this.prefix + key;
    const raw = JSON.stringify(value);
    this.memory.set(k, raw);
    if (!this.ok) return;
    try {
      window.localStorage.setItem(k, raw);
    } catch {
      this.ok = false;
    }
  }

  remove(key: string): void {
    const k = this.prefix + key;
    this.memory.delete(k);
    if (!this.ok) return;
    try {
      window.localStorage.removeItem(k);
    } catch {
      this.ok = false;
    }
  }
}

function probe(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const k = '__tuc_probe__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}
