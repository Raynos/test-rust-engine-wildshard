// Is everything where the clean room has it? Compares every shape of the running room with this zone's own run of the same builders:
// its points, their middle and their bounds to a centimetre, and the height of the sand every 5 m. The full version only.
//   node tools/same-places.ts <built room folder>      (built as tools/shoot-room.ts says)
import '../src/cuts/browser.ts';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { Chrome, sleep } from '../../../tools/flight/src/chrome.ts';

const LIST = `((G) => {
  const out = {}, round = (v) => (Math.round(v * 50) / 50 + 0).toFixed(2); G.scene.updateMatrixWorld(true);
  G.scene.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return; const hidden = /^Sleeper/.test(o.name) || o.parent?.parent?.parent?.parent; if (hidden) for (let q = o; q; q = q.parent) if (!q.visible) return; const P = o.geometry.attributes.position, e = o.matrixWorld.elements; if (!P) return;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], sum = [0, 0, 0];
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); for (let c = 0; c < 3; c++) { const v = e[c] * x + e[4 + c] * y + e[8 + c] * z + e[12 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; sum[c] += v; } }
    (out[o.name || o.parent?.name || 'thing'] ??= []).push([P.count, ...lo, ...hi, ...sum.map((v) => v / P.count)].map((v, i) => i ? round(v) : v));
  });
  const land = []; for (let z = -250; z <= 250; z += 5) for (let x = -250; x <= 250; x += 5) land.push([1, x, z, G.terrain.heightAt(x, z)]); out['the sand'] = land; return out;
})`;
const { buildRoom } = await import('../src/build-room.ts'), room = await buildRoom();
const ours = JSON.parse(JSON.stringify((0, eval)(LIST)(room.g))) as Record<string, number[][]>;
const dist = process.argv[2], TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer((q, r) => { try { const p = join(dist, new URL(q.url!, 'http://x').pathname.replace(/\/$/, '/index.html')), body = readFileSync(p); r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' }); r.end(body); } catch { r.writeHead(404); r.end(); } }).listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
const chrome = await Chrome.start({ headed: false, width: 640, height: 360, flags: ['--use-angle=metal'] });
let theirs: Record<string, number[][]>;
try {
  await chrome.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/?fresh&tier=desktop&q=3&res=1`);
  if (!await chrome.waitFor('!!(window.__ready && window.__G && __G.camera)', 300_000)) throw new Error('the room did not start');
  await sleep(1000); theirs = JSON.parse(await chrome.evaluate(`JSON.stringify(${LIST}(__G))`));
} finally { await chrome.close(); server.close(); }
let same = 0, near = 0, off = 0; const only: string[] = [];
for (const [name, list] of Object.entries(ours)) {
  const have = [...(theirs[name] ?? [])];
  for (const a of list) {
    // The same shape: as many points, and the least far off in any of its numbers.
    let best = -1, d = Infinity; have.forEach((b, i) => { if (b[0] !== a[0]) return; let e = 0; for (let c = 1; c < a.length; c++) e = Math.max(e, Math.abs(Number(a[c]) - Number(b[c]))); if (e < d) { d = e; best = i; } });
    if (best >= 0) have.splice(best, 1);
    if (d <= 0.021) same++; else if (d < 0.25) { near++; if (name !== 'the sand') only.push(`${name}: ${d.toFixed(2)} m off`); } else { off++; only.push(`${name} (${a[0]} points): ${best < 0 ? 'the room has no such shape' : `${d.toFixed(2)} m off`}`); }
  }
}
console.log(`${same} the same to 2 cm, ${near} within 25 cm, ${off} different`); for (const l of only.slice(0, 40)) console.log(`  ${l}`);
console.log('Only in the running room:', Object.keys(theirs).filter((k) => !ours[k]).join(', '));
process.exit(off ? 1 : 0);
