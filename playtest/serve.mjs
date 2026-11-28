// Serves artifact/ the way claude.ai would: the fragment wrapped in a host skeleton, under a
// strict CSP (no CDNs, no network fonts except Google Fonts, no inline script).
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';

const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.html': 'text/html', '.css': 'text/css' };
export const CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'", "media-src 'self' blob:",
].join('; ');

export function serve(root = 'artifact', port = 0) {
  const fragment = readFileSync(join(root, 'index.html'), 'utf8');
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"></head><body>\n${fragment}\n</body></html>`;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.search) {
      res.writeHead(400).end('query strings are not supported by the artifact host');
      return;
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP }).end(page);
      return;
    }
    const p = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!p.startsWith(normalize(root)) || !existsSync(p) || statSync(p).isDirectory()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'content-security-policy': CSP }).end(readFileSync(p));
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

if (process.argv[1] && process.argv[1].endsWith('serve.mjs')) {
  serve('artifact', Number(process.env.PORT ?? 5174)).then(({ url }) => console.log('serving artifact at ' + url));
}
