import baloo800 from '@fontsource/baloo-2/files/baloo-2-latin-800-normal.woff2';
import baloo600 from '@fontsource/baloo-2/files/baloo-2-latin-600-normal.woff2';
import figtree600 from '@fontsource/figtree/files/figtree-latin-600-normal.woff2';
import figtree800 from '@fontsource/figtree/files/figtree-latin-800-normal.woff2';

/**
 * Fonts are bundled (inlined as base64 in the artifact build) and registered via the FontFace
 * API from ArrayBuffers, so no network or CSP font-src is involved.
 */
async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const b64 = url.slice(url.indexOf(',') + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }
  const r = await fetch(url);
  return r.arrayBuffer();
}

export async function loadFonts(): Promise<boolean> {
  if (typeof FontFace === 'undefined' || !document.fonts) return false;
  const faces: [string, string, string][] = [
    ['Baloo 2', baloo800, '800'],
    ['Baloo 2', baloo600, '600'],
    ['Figtree', figtree600, '600'],
    ['Figtree', figtree800, '800'],
  ];
  try {
    const loaded = await Promise.all(
      faces.map(async ([family, url, weight]) => {
        const f = new FontFace(family, await bytes(url), { weight, style: 'normal' });
        await f.load();
        document.fonts.add(f);
        return f;
      }),
    );
    return loaded.length === faces.length;
  } catch {
    return false;
  }
}
