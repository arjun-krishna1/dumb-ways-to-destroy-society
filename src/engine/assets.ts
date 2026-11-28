/**
 * Optional sprite bank. Sprites live in public/assets/sprites/*.png and are described by
 * public/assets/manifest.json (written by the art pipeline). The manifest is inlined at build
 * time; if it or any image is missing, lookups return undefined and callers draw in code.
 *
 * Accepted manifest shapes (the art pipeline owns the file, so we are lenient):
 *   { "sprites": { "otto-body": "sprites/otto-body.png", ... } }
 *   { "sprites": { "otto-body": { "file": "sprites/otto-body.png", "w": 512, "h": 512, "anchor": [0.5, 0.5] } } }
 *   { "sprites": [ { "id": "otto-body", "file": "...", ... } ] }
 *   { "assets": [ { "id": "otto-body", "file": "sprites/otto-body.png", "width": 505, "anchor": {"x":0.5,"y":0.5} } ] }  (current art pipeline)
 *   or the same without the outer key. `file` is relative to public/assets/.
 */
export interface Sprite {
  id: string;
  img: HTMLImageElement;
  w: number;
  h: number;
  /** Normalised anchor point inside the image (0.5,0.5 = centre). */
  ax: number;
  ay: number;
}

interface Entry { id: string; file: string; anchor?: [number, number] }

const manifests = import.meta.glob('../../public/assets/manifest.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export function readManifest(raw: unknown): Entry[] {
  if (!raw || typeof raw !== 'object') return [];
  const root = raw as Record<string, unknown>;
  const body = (root.sprites ?? root.assets ?? root) as unknown;
  const out: Entry[] = [];
  const add = (id: string, v: unknown) => {
    if (typeof v === 'string') out.push({ id, file: v });
    else if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      const file = (o.file ?? o.src ?? o.path ?? o.url) as unknown;
      if (typeof file !== 'string') return;
      let anchor: [number, number] | undefined;
      if (Array.isArray(o.anchor) && o.anchor.length === 2) anchor = [Number(o.anchor[0]), Number(o.anchor[1])];
      else if (o.anchor && typeof o.anchor === 'object') {
        const a = o.anchor as Record<string, unknown>;
        anchor = [Number(a.x ?? 0.5), Number(a.y ?? 0.5)];
      }
      out.push({ id: String(o.id ?? id), file, anchor });
    }
  };
  if (Array.isArray(body)) body.forEach((v, i) => add(String((v as { id?: unknown })?.id ?? i), v));
  else if (body && typeof body === 'object')
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (typeof v !== 'object' && typeof v !== 'string') continue;
      if (k === 'version' || k === 'generated' || k === 'meta' || k === 'note') continue;
      add(k, v);
    }
  return out.filter((e) => /\.(png|webp|jpe?g)$/i.test(e.file));
}

/** Resolve a manifest path to a URL relative to the page (works in dev, dist and the artifact). */
export function spriteUrl(file: string): string {
  let f = file.replace(/^\.?\//, '');
  if (f.startsWith('public/')) f = f.slice(7);
  const url = f.startsWith('assets/') ? f : f.includes('/') ? 'assets/' + f : 'assets/sprites/' + f;
  // The artifact build packs every image into assets.js as data URIs (one file to publish).
  const pack = (globalThis as { __TUC_PACK?: Record<string, string> }).__TUC_PACK;
  return pack?.[url] ?? url;
}

export class SpriteBank {
  private sprites = new Map<string, Sprite>();
  private pending = 0;
  failed: string[] = [];

  get loaded(): number {
    return this.sprites.size;
  }

  get ids(): string[] {
    return [...this.sprites.keys()];
  }

  get(id: string): Sprite | undefined {
    return this.sprites.get(id);
  }

  /** First sprite found among candidate ids (lets the art pipeline pick naming). */
  first(...ids: string[]): Sprite | undefined {
    for (const id of ids) {
      const s = this.sprites.get(id);
      if (s) return s;
    }
    return undefined;
  }

  /** Start loading everything in the inlined manifest. Resolves when all settle; never rejects. */
  loadManifest(): Promise<void> {
    const raw = Object.values(manifests)[0];
    const entries = readManifest(raw);
    return Promise.all(entries.map((e) => this.load(e))).then(() => undefined);
  }

  private load(e: Entry): Promise<void> {
    this.pending++;
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.sprites.set(e.id, {
          id: e.id, img, w: img.naturalWidth, h: img.naturalHeight, ax: e.anchor?.[0] ?? 0.5, ay: e.anchor?.[1] ?? 0.5,
        });
        this.pending--;
        resolve();
      };
      img.onerror = () => {
        this.failed.push(e.id);
        this.pending--;
        resolve();
      };
      img.src = spriteUrl(e.file);
    });
  }
}

/** Global bank so the kit can composite sprites without threading it through every call. */
export const sprites = new SpriteBank();
