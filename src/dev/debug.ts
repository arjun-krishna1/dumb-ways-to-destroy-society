/** Tiny on-canvas debug overlay, toggled with the backtick key. */
import type { KeyName } from '../engine/input';
import type { App } from '../flow/app';
import { MicrogameRun } from '../microgames/harness';

/** The current round's pacing: pace, fuse (and its cap), gag real time. */
function roundLine(): string[] {
  const r = MicrogameRun.history.at(-1);
  if (!r) return [];
  return [`round ${r.pace} fuse ${r.duration.toFixed(2)}s (x${r.scale}) gag ${r.gagReal?.toFixed(2) ?? '-'}s`];
}

export class DebugOverlay {
  open = false;
  constructor(private app: App) {}

  toggle(): void {
    this.open = !this.open;
  }

  key(k: KeyName): void {
    const s = this.app.scenes.current as unknown as { debugCommand?: (c: string) => void } | null;
    if (k === 'debugFast') {
      const l = this.app.loop;
      l.timeScale = l.timeScale >= 4 ? 1 : l.timeScale * 2;
      return;
    }
    s?.debugCommand?.(k === 'debugWin' ? 'win' : k === 'debugLose' ? 'lose' : 'next');
  }

  draw(g: CanvasRenderingContext2D): void {
    if (!this.open) return;
    const a = this.app;
    const sc = a.scenes.current;
    const info = sc?.debug?.() ?? {};
    const lines = [
      `fps ${a.loop.fps.toFixed(0)}  x${a.loop.timeScale}  ${a.stage.cssW | 0}x${a.stage.cssH | 0} @${a.stage.dpr}`,
      `scene ${sc?.name ?? '-'}`,
      ...Object.entries(info).map(([k, v]) => `${k} ${typeof v === 'number' ? v.toFixed(2) : String(v)}`),
      ...roundLine(),
      `audio ${a.audio.debugInfo}`,
      `sprites ${a.spriteCount}  storage ${a.store.available ? 'ok' : 'memory'}  motion ${a.reducedMotion ? 'reduced' : 'full'}`,
      'W win  L lose  N next  F speed  ` close',
    ];
    g.save();
    g.font = '600 15px ui-monospace, Menlo, monospace';
    const w = 420, h = lines.length * 19 + 14;
    g.fillStyle = 'rgba(15,18,38,0.82)';
    g.fillRect(8, 720 - h - 72, w, h);
    g.fillStyle = '#BFE8D9';
    g.textBaseline = 'top';
    lines.forEach((l, i) => g.fillText(l.slice(0, 52), 16, 720 - h - 72 + 8 + i * 19));
    g.restore();
  }
}
