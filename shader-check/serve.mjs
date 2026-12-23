import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const [port, ...roots] = process.argv.slice(2);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.ico': 'image/x-icon', '.txt': 'text/plain' };
const file = (path) => {
  for (const root of roots) for (const tail of ['', 'index.html']) {
    const full = join(root, path, tail);
    if (!full.startsWith(root)) continue;
    try { const s = statSync(full); if (s.isFile()) return { full, size: s.size }; } catch { continue; }
  }
  return null;
};
createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
  const found = file(path);
  if (found === null) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': types[extname(found.full)] ?? 'application/octet-stream', 'content-length': found.size, 'cache-control': 'no-cache' });
  createReadStream(found.full).pipe(res);
}).listen(Number(port), '127.0.0.1', () => process.stdout.write(`serving ${roots.join(' then ')} on ${port}\n`));
