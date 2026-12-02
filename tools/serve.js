// Static file server for local development: `node tools/serve.js [port]`, then open
// http://localhost:<port>/ in Chrome (localhost counts as a secure context, so Web
// Bluetooth works). Default port 8080.
//
// Contract: serves files under the repo root only, read-only, with the MIME types
// ES modules need. Paths that resolve outside the root get 403; missing files 404.
// createServer(root) is exported for tests; running the file directly listens.

import { createServer as httpServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export function createServer(root) {
  const base = resolve(root);
  return httpServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(join(base, path));
    if (file !== base && !file.startsWith(base + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 8080);
  const root = resolve(fileURLToPath(import.meta.url), '..', '..');
  createServer(root).listen(port, 'localhost', () => {
    console.log(`Serving ${root} at http://localhost:${port}/  (Ctrl+C to stop)`);
  });
}
