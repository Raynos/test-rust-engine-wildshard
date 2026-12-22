// Serves the clean room's own build on this machine only, for comparing.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.json': 'application/json' };
export async function serveRoom(dist: string): Promise<{ port: number; close: () => void }> {
  const server = createServer((q, r) => {
    try {
      const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), data = readFileSync(p);
      r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(data);
    } catch { r.writeHead(404); r.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  return { port: (server.address() as { port: number }).port, close: () => server.close() };
}
