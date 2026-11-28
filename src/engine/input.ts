/**
 * Unified pointer input. Raw DOM pointer/touch/mouse events are converted to logical stage
 * coordinates and fed through a gesture recogniser that adds tap / hold / drag events.
 * Only the first active pointer is tracked: the whole game is designed for one finger.
 */
export type RawType = 'down' | 'move' | 'up' | 'cancel';
export type GestureType = RawType | 'tap' | 'hold' | 'dragstart' | 'drag' | 'dragend';

export interface InputEvent {
  type: GestureType;
  x: number;
  y: number;
  /** Seconds since the pointer went down (0 for 'down'). */
  held: number;
  /** Start point of the current press. */
  startX: number;
  startY: number;
  /** True when produced by the keyboard mirroring a tap. */
  fromKey?: boolean;
}

export type KeyName = 'primary' | 'primaryUp' | 'next' | 'prev' | 'back' | 'debug' | 'mute' | 'debugWin' | 'debugLose' | 'debugNext' | 'debugFast' | 'up' | 'down' | 'left' | 'right';

export interface PointerState {
  x: number;
  y: number;
  down: boolean;
  held: number;
  dragging: boolean;
  startX: number;
  startY: number;
}

export const TAP_MAX_TIME = 0.32;
export const TAP_MAX_DIST = 22;
export const DRAG_START_DIST = 12;
export const HOLD_TIME = 0.35;

/** Pure gesture recogniser; feed it raw events and advance it with update(dt). */
export class Gestures {
  readonly state: PointerState = { x: 0, y: 0, down: false, held: 0, dragging: false, startX: 0, startY: 0 };
  private holdFired = false;

  constructor(private emit: (e: InputEvent) => void) {}

  private ev(type: GestureType, fromKey?: boolean): InputEvent {
    const s = this.state;
    return { type, x: s.x, y: s.y, held: s.held, startX: s.startX, startY: s.startY, fromKey };
  }

  feed(type: RawType, x: number, y: number, fromKey = false): void {
    const s = this.state;
    if (type === 'down') {
      if (s.down) return;
      Object.assign(s, { x, y, down: true, held: 0, dragging: false, startX: x, startY: y });
      this.holdFired = false;
      this.emit(this.ev('down', fromKey));
      return;
    }
    if (type === 'move') {
      s.x = x;
      s.y = y;
      this.emit(this.ev('move', fromKey));
      if (s.down) {
        if (!s.dragging && Math.hypot(x - s.startX, y - s.startY) > DRAG_START_DIST) {
          s.dragging = true;
          this.emit(this.ev('dragstart', fromKey));
        }
        if (s.dragging) this.emit(this.ev('drag', fromKey));
      }
      return;
    }
    if (!s.down) return;
    s.x = x;
    s.y = y;
    const cancelled = type === 'cancel';
    this.emit(this.ev(cancelled ? 'cancel' : 'up', fromKey));
    if (s.dragging) this.emit(this.ev('dragend', fromKey));
    else if (!cancelled && s.held <= TAP_MAX_TIME && Math.hypot(x - s.startX, y - s.startY) <= TAP_MAX_DIST)
      this.emit(this.ev('tap', fromKey));
    s.down = false;
    s.dragging = false;
  }

  update(dt: number): void {
    const s = this.state;
    if (!s.down) return;
    s.held += dt;
    if (!this.holdFired && !s.dragging && s.held >= HOLD_TIME) {
      this.holdFired = true;
      this.emit(this.ev('hold'));
    }
  }

  reset(): void {
    this.state.down = false;
    this.state.dragging = false;
  }
}

export interface RawPointer {
  type: RawType;
  x: number;
  y: number;
  fromKey?: boolean;
}

/** Binds DOM events on the canvas and queues raw pointer + key events for the next fixed step. */
export class DomInput {
  readonly pointerQueue: RawPointer[] = [];
  readonly keyQueue: KeyName[] = [];
  /** Wheel / trackpad scroll in CSS pixels (positive = down). */
  readonly wheelQueue: number[] = [];
  private activeId: number | null = null;
  /** Called on the first user gesture (audio unlock). */
  onFirstGesture?: () => void;
  private gestured = false;

  constructor(private el: HTMLElement, private toLogical: (cx: number, cy: number) => { x: number; y: number }) {
    const opts = { passive: false } as AddEventListenerOptions;
    el.addEventListener('pointerdown', (e) => this.onDown(e), opts);
    el.addEventListener('pointermove', (e) => this.onMove(e), opts);
    el.addEventListener('pointerup', (e) => this.onUp(e, 'up'), opts);
    el.addEventListener('pointercancel', (e) => this.onUp(e, 'cancel'), opts);
    el.addEventListener('lostpointercapture', (e) => this.onUp(e, 'up'));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // Stop iOS from scrolling/zooming the page under a drag.
    el.addEventListener('touchstart', (e) => e.preventDefault(), opts);
    el.addEventListener('touchmove', (e) => e.preventDefault(), opts);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 600 : 1;
      this.wheelQueue.push(e.deltaY * k);
    }, opts);
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => {
      if (isNativeTarget(e) && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this.keyQueue.push('primaryUp');
      }
    });
  }

  private gesture(): void {
    if (this.gestured) return;
    this.gestured = true;
    this.onFirstGesture?.();
  }

  private onDown(e: PointerEvent): void {
    e.preventDefault();
    this.gesture();
    if (this.activeId !== null && this.activeId !== e.pointerId) return;
    if (e.button !== undefined && e.button > 0) return;
    this.activeId = e.pointerId;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* synthetic events have no capturable pointer */
    }
    this.el.focus({ preventScroll: true });
    const p = this.toLogical(e.clientX, e.clientY);
    this.pointerQueue.push({ type: 'down', x: p.x, y: p.y });
  }

  private onMove(e: PointerEvent): void {
    if (this.activeId !== null && this.activeId !== e.pointerId) return;
    const p = this.toLogical(e.clientX, e.clientY);
    this.pointerQueue.push({ type: 'move', x: p.x, y: p.y });
  }

  private onUp(e: PointerEvent, type: 'up' | 'cancel'): void {
    if (this.activeId !== e.pointerId) return;
    this.activeId = null;
    const p = this.toLogical(e.clientX, e.clientY);
    this.pointerQueue.push({ type, x: p.x, y: p.y });
  }

  private onKey(e: KeyboardEvent): void {
    const map: Record<string, KeyName> = {
      ' ': 'primary', Enter: 'primary', Tab: 'next', ArrowRight: 'right', ArrowLeft: 'left', ArrowUp: 'up',
      ArrowDown: 'down', Escape: 'back', Backspace: 'back', '`': 'debug', m: 'mute', M: 'mute', w: 'debugWin', l: 'debugLose', n: 'debugNext', f: 'debugFast',
    };
    let k = map[e.key];
    if (!k) return;
    // Enter/Space on a real link over the canvas (source links) keeps its native behaviour.
    if (isNativeTarget(e) && k === 'primary') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'next' && e.shiftKey) k = 'prev';
    if (e.repeat && k === 'primary') {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    this.gesture();
    this.keyQueue.push(k);
  }
}

/** Key events aimed at a DOM link or selectable text laid over the canvas. */
function isNativeTarget(e: Event): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'A' || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA');
}
