// Serves the trial's pages, the packs, and the zone viewer with the tree hung into it.
import { closeSync, createReadStream, existsSync, openSync, readFileSync, statSync, writeSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
export const here = dirname(fileURLToPath(import.meta.url)), repo = dirname(dirname(here));
/** Baked trees and pictures: too big for git. */
export const store = process.env.FARTRIAL ?? join(repo, 'out/fartrial');
/** What triangles do badly from afar: trees, and things so thin that they have no inside. */
export const isThin = (g: { kind?: string }, m: { side?: string }): boolean => g.kind === 'tree' || m.side === 'double';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.wgsl': 'text/plain', '.json': 'application/json' };

/** Nine Dragon's viewer draws any pack. Here fog fills only the zone's own box, as in the engine now. */
function viewer(zone: string): string {
  const box = JSON.parse(readFileSync(join(store, zone, 'box.json'), 'utf8')) as number[], v = (a: number): string => `vec3f(${box.slice(a, a + 3).map((x) => x.toFixed(3)).join(', ')})`;
  let s = readFileSync(join(repo, 'zones/nine-dragon/viewer/view.js'), 'utf8');
  const swap = (a: string, b: string): void => { if (s.split(a).length !== 2) throw new Error(`the viewer has changed near: ${a.slice(0, 60)}`); s = s.replace(a, () => b); };
  swap('const vertex = (move) =>', `const AIR = \`fn far_air(pos: vec3f, view: vec3f, dist: f32) -> f32 { let a = (${v(0)} - pos) / view; let b = (${v(3)} - pos) / view; let lo = min(a, b); let hi = max(a, b); return max(0.0, min(dist, min(hi.x, min(hi.y, hi.z))) - max(0.0, max(lo.x, max(lo.y, lo.z)))); }\`;\nconst vertex = (move) =>`);
  swap('const fragment = (surface, m) => /* wgsl */ `', 'const fragment = (surface, m) => /* wgsl */ `${AIR}');
  swap("'ws_fog(ws_shade(s, p, zone), dist, zone)'", "'ws_fog(ws_shade(s, p, zone), far_air(v.pos, p.view, dist), zone)'");
  swap('for (const g of solid) {', 'for (const g of solid) { if (cam.far && g.mover < 0 && (cam.far !== "leaves" || g.thin)) continue;');
  // Leaves are traced only as far as the solid things already drawn, so the depth has to be readable by then.
  swap('depth: t(DEPTH, 16, SAMPLES)', 'depth: t(DEPTH, 16 | 4, SAMPLES)');
  swap("resolveTarget: targets.light, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'discard' }], depthStencilAttachment: { view: targets.depth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' }", "resolveTarget: targets.light, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }], depthStencilAttachment: { view: targets.depth, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' }");
  swap('const pass = enc.beginRenderPass({ colorAttachments: [{ view: targets.many', 'let pass = enc.beginRenderPass({ colorAttachments: [{ view: targets.many');
  swap('for (const g of clear) {', 'if (cam.far) { pass.end(); pass = enc.beginRenderPass({ colorAttachments: [{ view: targets.many, resolveTarget: targets.light, loadOp: "load", storeOp: "discard" }], depthStencilAttachment: { view: targets.depth, depthReadOnly: true } }); window.__far(pass, targets.depth); pass.setBindGroup(0, frameBinds[inside]); pass.setVertexBuffer(0, vbuf); pass.setIndexBuffer(ibuf, "uint32"); }\n  for (const g of clear) {');
  // &both shows the back of one-sided faces too, so nobody looks into the ground from its open edge.
  swap("cullMode = m.side === 'double' ? 'none' : 'back'", "cullMode = m.side === 'double' || q.has('both') ? 'none' : 'back'");
  swap("if (q.has('still')) {", `${readFileSync(join(here, 'hook.js'), 'utf8')}\nif (q.has('still')) {`);
  return s;
}
export async function serve(port = 0): Promise<{ port: number; close: () => void }> {
  let zone = '';
  const server = createServer((q, r) => {
    try {
      const url = new URL(q.url!, 'http://x'), path = normalize(url.pathname), at = Number(url.searchParams.get('skip') ?? 0), n = Number(url.searchParams.get('bytes') ?? 0);
      const send = (text: string, type: string): void => { r.writeHead(200, { 'content-type': type }); r.end(text); };
      if (path === '/viewer/view.js') { send(viewer(zone), TYPES['.js']!); return; }
      if (path === '/') zone = url.searchParams.get('zone') ?? '';
      if (path === '/favicon.ico') { r.writeHead(204); r.end(); return; }
      const file = path === '/' ? join(repo, 'zones/nine-dragon/viewer/index.html') : path === '/helpers.wgsl' ? join(repo, 'packages/shader/prelude/helpers.wgsl') : path === '/bloom.wgsl' ? join(repo, 'crates/gpu/src/wgsl/bloom.wgsl')
        : path.startsWith('/store/') ? join(store, path.slice(7)) : path.startsWith('/out/') ? join(repo, path) : ['/far.js', '/trace.wgsl', '/world.html', '/world.js', '/both.js'].includes(path) ? join(here, path) : '';
      if (q.method === 'POST' && path.endsWith('/looks.bin')) {
        const parts: Buffer[] = []; q.on('data', (d) => parts.push(d)); q.on('end', () => { const f = openSync(file, at ? 'r+' : 'w'), b = Buffer.concat(parts); let done = 0; while (done < b.length) done += writeSync(f, b, done, b.length - done, at + done); closeSync(f); r.writeHead(200); r.end(); }); return;
      }
      if (!file || !existsSync(file)) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': n || statSync(file).size - at });
      createReadStream(file, n ? { start: at, end: at + n - 1 } : { start: at }).pipe(r);
    } catch (e) { console.error(e); r.writeHead(500); r.end(String(e)); }
  }).listen(port, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  return { port: (server.address() as { port: number }).port, close: () => server.close() };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`http://127.0.0.1:${(await serve(Number(process.argv[2] ?? 5189))).port}/?zone=village&pack=village.travel&tree=village&eye=-700,60,-560&at=0,6,0&far`);
