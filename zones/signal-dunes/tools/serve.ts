// Serves the pack viewer on this machine only. Run it by itself to fly around: node tools/serve.ts
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const zone = dirname(dirname(fileURLToPath(import.meta.url))), repo = dirname(dirname(zone));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.wgsl': 'text/plain' };
/** The shaders as they are in shaders/ now, so a change can be seen without building the zone again. */
async function freshShaders(): Promise<string> {
  const all: Record<string, string> = {};
  for (const f of readdirSync(join(zone, 'shaders'))) for (const s of Object.values(await import(join(zone, 'shaders', f))).flatMap((v: any) => (v?.module || typeof v !== 'object' ? [v] : Object.values(v ?? {}))) as any[]) if (s?.module?.wgsl) all[s.module.name] = s.module.wgsl;
  return JSON.stringify(all);
}
export async function serve(port = 0): Promise<{ port: number; close: () => void }> {
  const server = createServer(async (q, r) => {
    const path = normalize(new URL(q.url!, 'http://x').pathname);
    if (path === '/shaders.json') { r.writeHead(200, { 'content-type': 'application/json' }); r.end(await freshShaders()); return; }
    const file = path === '/' ? join(zone, 'viewer/index.html') : path === '/helpers.wgsl' ? join(repo, 'packages/shader/prelude/helpers.wgsl') : path === '/bloom.wgsl' ? join(repo, 'crates/gpu/src/wgsl/bloom.wgsl') : path.startsWith('/viewer/') ? join(zone, path) : path.startsWith('/out/') ? join(repo, path) : '';
    if (!file || !existsSync(file)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': statSync(file).size }); createReadStream(file).pipe(r);
  }).listen(port, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  return { port: (server.address() as { port: number }).port, close: () => server.close() };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`http://127.0.0.1:${(await serve(Number(process.argv[2] ?? 5188))).port}/?pack=signal-dunes`);
