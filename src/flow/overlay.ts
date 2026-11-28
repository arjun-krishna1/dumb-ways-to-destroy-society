/**
 * Real DOM elements laid over the canvas, positioned in stage coordinates:
 *   - links: a transparent <a target="_blank"> over a drawn button, because window.open is
 *     unreliable inside the artifact host but a real anchor click always works;
 *   - text: selectable, copyable text (source URLs) drawn by the browser, not the canvas.
 * Scenes call `set(owner, specs)`; anything owned by a scene that is no longer current is hidden.
 */
import type { Stage } from '../engine/stage';
import { FONT_BODY } from '../kit/palette';

export interface OverlaySpec {
  id: string;
  kind: 'link' | 'text';
  /** Stage-space box (1280×720). */
  x: number;
  y: number;
  w: number;
  h: number;
  href?: string;
  /** Visible text (kind 'text') or the accessible name (kind 'link'). */
  text: string;
  size?: number;
  colour?: string;
  align?: 'left' | 'center';
  onClick?: () => void;
}

export class DomOverlay {
  private root: HTMLDivElement;
  private els = new Map<string, HTMLElement>();
  private specs: OverlaySpec[] = [];
  private owner: unknown = null;
  private key = '';
  private visible = true;

  constructor(host: HTMLElement, private stage: Stage) {
    this.root = document.createElement('div');
    this.root.setAttribute('data-tuc-overlay', '');
    Object.assign(this.root.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    host.appendChild(this.root);
    const css = document.createElement('style');
    css.textContent = `[data-tuc-overlay] a:focus-visible{outline:4px solid #39C6E8;outline-offset:4px;border-radius:18px}
[data-tuc-overlay] .tuc-text::selection{background:#FFD566;color:#1B2140}`;
    this.root.appendChild(css);
  }

  set(owner: unknown, specs: OverlaySpec[]): void {
    this.owner = owner;
    this.specs = specs;
    const keep = new Set(specs.map((s) => s.id));
    for (const [id, el] of this.els) {
      if (!keep.has(id)) {
        el.remove();
        this.els.delete(id);
      }
    }
    for (const s of specs) {
      let el = this.els.get(s.id);
      if (!el || el.dataset.kind !== s.kind) {
        el?.remove();
        el = s.kind === 'link' ? this.makeLink() : this.makeText();
        el.dataset.kind = s.kind;
        this.root.appendChild(el);
        this.els.set(s.id, el);
      }
      if (s.kind === 'link') {
        const a = el as HTMLAnchorElement;
        a.href = s.href ?? '#';
        a.setAttribute('aria-label', s.text);
        a.title = s.href ?? '';
        a.onclick = () => s.onClick?.();
      } else {
        el.textContent = s.text;
        el.style.color = s.colour ?? '#1B2140';
        el.style.textAlign = s.align ?? 'left';
      }
    }
    this.key = '';
  }

  clear(owner?: unknown): void {
    if (owner !== undefined && owner !== this.owner) return;
    this.set(null, []);
  }

  /** The element for a spec id (tests, keyboard focus hand-off). */
  el(id: string): HTMLElement | undefined {
    return this.els.get(id);
  }

  focus(id: string): boolean {
    const el = this.els.get(id);
    if (!el || !this.visible) return false;
    el.focus({ preventScroll: true });
    return document.activeElement === el;
  }

  /** Called every frame with the current scene: positions elements, hides foreign ones. */
  sync(current: unknown, hidden = false): void {
    const show = current === this.owner && !hidden && this.specs.length > 0;
    if (show !== this.visible) {
      this.visible = show;
      this.root.style.display = show ? 'block' : 'none';
      if (!show && this.root.contains(document.activeElement)) this.stage.canvas.focus({ preventScroll: true });
    }
    if (!show) return;
    const st = this.stage;
    const key = `${st.scale}|${st.offsetX}|${st.offsetY}|${this.specs.length}`;
    if (key === this.key) return;
    this.key = key;
    for (const s of this.specs) {
      const el = this.els.get(s.id);
      if (!el) continue;
      Object.assign(el.style, {
        left: `${st.offsetX + s.x * st.scale}px`, top: `${st.offsetY + s.y * st.scale}px`,
        width: `${s.w * st.scale}px`, height: `${s.h * st.scale}px`,
      });
      if (s.kind === 'text') {
        const size = (s.size ?? 18) * st.scale;
        el.style.fontSize = `${size}px`;
        el.style.lineHeight = `${s.h * st.scale}px`;
      }
    }
  }

  private makeLink(): HTMLAnchorElement {
    const a = document.createElement('a');
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    Object.assign(a.style, { position: 'absolute', pointerEvents: 'auto', display: 'block', background: 'transparent', borderRadius: '18px', cursor: 'pointer', outline: 'none' });
    return a;
  }

  private makeText(): HTMLSpanElement {
    const t = document.createElement('span');
    t.className = 'tuc-text';
    Object.assign(t.style, {
      position: 'absolute', pointerEvents: 'auto', userSelect: 'text', webkitUserSelect: 'text', cursor: 'text', whiteSpace: 'nowrap',
      overflow: 'hidden', textOverflow: 'ellipsis', fontFamily: FONT_BODY, fontWeight: '700', boxSizing: 'border-box', padding: '0 0.3em',
    });
    // keep canvas gestures (and the page) from stealing a text selection drag
    t.addEventListener('pointerdown', (e) => e.stopPropagation());
    t.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    return t;
  }
}
