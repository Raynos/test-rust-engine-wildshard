// Leaves out numbers that a point stores twice. The things of this zone wear their pattern in metres across each face (`uv`), and for whatever stands still and
// isn't turned those metres are two of the three numbers of its place. Here such a point gets, instead, 4096 in uv.y and in uv.x which two they are, the same for a
// whole face. The shaders take the metres from the place (ACROSS in shaders/common.ts).
//
//   node zones/sky-reach/tools/placed.ts IN.wspack OUT.wspack
//
// By the numbers themselves, not by names: a run of triangles is taken only if its uv IS its place, but for one shift, and if it doesn't sway, ride, or stand turned or
// scaled at any place. All else keeps its own.
import { closeSync, copyFileSync, openSync, readSync, writeSync } from 'node:fs';

interface Ref { at: number; n: number }
interface Shape { name: string; pos: Ref; idx: Ref; uv?: Ref; extra?: { name: string; size: number; data: Ref }[] }
interface Pack { meshes: Shape[]; materials: { surface?: { shader: number } }[]; shaders: { name: string }[]; instances: { mesh: number; material: number; mover?: number; kind: string; xf: Ref }[] }
const [from, to] = process.argv.slice(2); if (!from || !to) throw new Error('Usage: placed.ts IN.wspack OUT.wspack');
copyFileSync(from, to); const file = openSync(to, 'r+'), read = (at: number, n: number): Buffer => { const all = Buffer.alloc(n); for (let got = 0; got < n;) { const more = readSync(file, all, got, n - got, at + got); if (!more) throw new Error(`${from} ends too early`); got += more; } return all; };
const head = read(0, 16), length = head.readUInt32LE(8), pack: Pack = JSON.parse(read(16, length).toString('utf8')), data = Math.ceil((16 + length) / 16) * 16; if (head.toString('latin1', 0, 8) !== 'WSPACK1\n') throw new Error(`${from} is no pack`);
const floats = (r: Ref, each: number): Float32Array => { const b = read(data + r.at, r.n * each * 4); return new Float32Array(b.buffer, b.byteOffset, r.n * each); }, numbers = (r: Ref): Uint32Array => { const b = read(data + r.at, r.n * 4); return new Uint32Array(b.buffer, b.byteOffset, r.n); };
/** Which two of x, y, z: as FACES in src/convert.ts and `two` in shaders/common.ts */
const FACES = [[0, 2], [2, 1], [0, 1], [1, 0], [1, 2], [2, 0]] as const, PLACED = 4096, OFF = .002, takes = new Set(['wood', 'cloth', 'stone', 'foliage', 'metal', 'lamp', 'hide']);
const good = new Map<number, boolean>(), by = new Map<string, [number, number]>(), shader = new Map<number, string>();
for (const i of pack.instances) {
  const name = pack.shaders[pack.materials[i.material]!.surface?.shader ?? -1]?.name ?? ''; shader.set(i.mesh, name); let ok = takes.has(name) && i.mover === undefined && i.kind !== 'plant' && good.get(i.mesh) !== false;
  if (ok) { const x = floats(i.xf, 12); for (let c = 0; c < x.length && ok; c += 12) for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) if (Math.abs(x[c + r * 4 + k]! - Number(r === k)) > 1e-5) ok = false; }
  good.set(i.mesh, ok);
}
// Shapes may lie in the same stored numbers. Those are rewritten only if they are one and the same shape everywhere and none of them keeps its own.
const lies = new Map<number, number[]>(); pack.meshes.forEach((m, k) => { if (m.uv) lies.set(m.uv.at, [...lies.get(m.uv.at) ?? [], k]); });
for (const l of lies.values()) if (l.length > 1) { const [a] = l.map((k) => pack.meshes[k]!), same = l.every((k) => { const m = pack.meshes[k]!; return good.get(k) && m.pos.at === a!.pos.at && m.pos.n === a!.pos.n && m.idx.at === a!.idx.at && m.idx.n === a!.idx.n; }); l.forEach((k, i) => { if (good.has(k) && (!same || i)) good.set(k, false); }); }
for (const [k, ok] of good) {
  const m = pack.meshes[k]!; if (!m.uv) continue; const t = by.get(shader.get(k)!) ?? [0, 0]; by.set(shader.get(k)!, t); t[1] += m.pos.n; if (!ok) continue;
  const p = floats(m.pos, 3), uv = floats(m.uv, 2), ix = numbers(m.idx), n = m.pos.n, up = Uint32Array.from({ length: n }, (_, v) => v), top = (v: number): number => { while (up[v] !== v) { up[v] = up[up[v]!]!; v = up[v]!; } return v; };
  for (let q = 0; q < ix.length; q += 3) { const r = top(ix[q]!); up[top(ix[q + 1]!)] = r; up[top(ix[q + 2]!)] = r; }
  // Of each run: for each face the least and the most that uv is off from the place. The one that stays the same is the face.
  const runs = new Map<number, Float64Array>(), sway = m.extra?.filter((e) => e.name === 'sway' || e.name === 'aLamp').map((e) => ({ size: e.size, list: floats(e.data, e.size) })) ?? [];
  for (let v = 0; v < n; v++) { const r = top(v); let q = runs.get(r); if (!q) { q = new Float64Array(25); for (let i = 0; i < 24; i += 2) { q[i] = Infinity; q[i + 1] = -Infinity; } runs.set(r, q); } if (sway.some((s) => s.list[v * s.size] !== 0)) q[24] = 1; FACES.forEach((f, i) => { for (const c of [0, 1] as const) { const off = uv[v * 2 + c]! - p[v * 3 + f[c]]!, at = i * 4 + c * 2; q![at] = Math.min(q![at]!, off); q![at + 1] = Math.max(q![at + 1]!, off); } }); }
  const face = new Map<number, number>(); for (const [r, q] of runs) if (!q[24]) { const f = FACES.findIndex((_, i) => q[i * 4 + 1]! - q[i * 4]! < OFF && q[i * 4 + 3]! - q[i * 4 + 2]! < OFF); if (f >= 0) face.set(r, f); }
  let some = 0; for (let v = 0; v < n; v++) { const f = face.get(top(v)); if (f !== undefined) { uv[v * 2] = f; uv[v * 2 + 1] = PLACED; some++; } } t[0] += some;
  if (some) { const b = Buffer.from(uv.buffer, uv.byteOffset, uv.byteLength); for (let done = 0; done < b.length;) done += writeSync(file, b, done, b.length - done, data + m.uv.at + done); }
}
closeSync(file); console.log('points that take their metres from their place:'); for (const [n, [a, b]] of [...by].sort((x, y) => y[1][1] - x[1][1])) if (takes.has(n)) console.log(`  ${n}: ${a} of ${b}`);
