import { BufferAttribute, BufferGeometry, Color, Group, Mesh, Vector3 } from 'three';
import { defineZone, far, solid, surface } from '@engine2/sdk';
import { plainCity } from '../src/room.ts';
import { Boxes, waysOf } from '../src/hidden.ts';
import { wall } from './grey.ts';
import { dusk, farCity } from './real.ts';
const [how, size] = (process.env.SHELL_KIND ?? 'bodies 200').split(' '), S = Number(size);
export default defineZone({ slug: 'nine-study', name: 'study', seed: 9, source: '9872fcb0b81d686a6b3f3f12dd0100efab941f39', ground: 0 }, async (zone) => {
  if (how === 'real') { await farCity(zone, dusk(zone)); zone.spawn([0, .2, 28], 0); return; }
  const c = await plainCity(), all = [...c.solids, ...c.under], pos: number[] = [], ix: number[] = [], world = new Group(); zone.add(world);
  zone.sun({ towards: [-.97, .19, .137], colour: new Color(4, 3, 2) }); zone.ambient(new Color(1, 1, 1.4), new Color(.9, .7, .5));
  zone.sky({ zenith: '#223355', horizon: '#886699', ground: '#333344' }); zone.fog({ colour: '#222233', density: .0008, start: 45, most: .9 });
  const paint = surface(wall, {}, { far: { look: 'windows', turns: {} } });
  const put = (name: string, gone = 0): void => { if (!ix.length) return; const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(ix); const flat = g.toNonIndexed(); flat.computeVertexNormals(); flat.setAttribute('color', new BufferAttribute(new Float32Array(flat.getAttribute('position').count * 3).fill(.3), 3)); const m = new Mesh(flat, paint); m.name = name; world.add(gone ? far(m, 'none', { gone, thin: gone * .8, from: 'own middle' }) : m); console.log(name, 'triangles', ix.length / 3, gone); pos.length = 0; ix.length = 0; };
  const shell = (how: string, S: number): void => {
  if (how === 'bodies') {
    for (const s of all) { if (8 * s.hx * s.hy * s.hz < S || Math.min(s.hx, s.hy, s.hz) < .4) continue; const m = waysOf(s.rot), h = [s.hx - .1, s.hy - .1, s.hz - .1], o = pos.length / 3;
      for (let i = 0; i < 8; i++) { const q = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1].map((v, a) => v * h[a]!); pos.push(...[0, 1, 2].map((k) => (k === 1 ? -250 : 0) + [s.x, s.y, s.z][k]! + q[0]! * m[k]! + q[1]! * m[3 + k]! + q[2]! * m[6 + k]!)); }
      for (const f of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) ix.push(...[f[0]!, f[1]!, f[2]!, f[0]!, f[2]!, f[3]!].map((v) => v + o)); }
  } else {
    const C = S, N = Math.ceil(504 / C), g = new Uint8Array(N ** 3), at = (x: number, y: number, z: number): number => (y * N + z) * N + x;
    for (const s of all) { const d = [s.hx, s.hy, s.hz]; if ([...d].sort((a, b) => a - b)[1]! < C / 4) continue; const m = waysOf(s.rot), h = d.map((v) => Math.max(v, C / 2)), r = [0, 1, 2].map((a) => Math.abs(m[a]!) * h[0]! + Math.abs(m[3 + a]!) * h[1]! + Math.abs(m[6 + a]!) * h[2]!), mid = [s.x + 252, s.y + 2, s.z + 252], lo = mid.map((v, a) => Math.max(0, Math.floor((v - r[a]!) / C))), hi = mid.map((v, a) => Math.min(N - 1, Math.floor((v + r[a]!) / C)));
      for (let y = lo[1]!; y <= hi[1]!; y++) for (let z = lo[2]!; z <= hi[2]!; z++) for (let x = lo[0]!; x <= hi[0]!; x++) { const e = [(x + .5) * C - mid[0]!, (y + .5) * C - mid[1]!, (z + .5) * C - mid[2]!]; if ([0, 1, 2].every((a) => Math.abs(e[0]! * m[a * 3]! + e[1]! * m[a * 3 + 1]! + e[2]! * m[a * 3 + 2]!) <= h[a]!)) g[at(x, y, z)] = 1; } }
    const st: number[] = [], push = (x: number, y: number, z: number): void => { if (x < 0 || y < 0 || z < 0 || x >= N || y >= N || z >= N) return; const i = at(x, y, z); if (!g[i]) { g[i] = 2; st.push(i); } };
    for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { push(a, N - 1, b); push(0, a, b); push(N - 1, a, b); push(b, a, 0); push(b, a, N - 1); }
    while (st.length) { const i = st.pop()!, x = i % N, z = Math.floor(i / N) % N, y = Math.floor(i / N / N); push(x + 1, y, z); push(x - 1, y, z); push(x, y + 1, z); push(x, y - 1, z); push(x, y, z + 1); push(x, y, z - 1); }
    const known = new Map<number, number>(), point = (x: number, y: number, z: number): number => { const k = (y * (N + 1) + z) * (N + 1) + x; let i = known.get(k); if (i === undefined) { known.set(k, (i = pos.length / 3)); pos.push(Math.max(-250, Math.min(250, x * C - 252)), Math.max(-250, y * C - 252), Math.max(-250, Math.min(250, z * C - 252))); } return i; };
    const F: [number[], number[][]][] = [[[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]]], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]]], [[0, 1, 0], [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]]], [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]]], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]], [[0, 0, -1], [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]]]];
    for (let i = 0; i < g.length; i++) if (g[i] === 1) { const x = i % N, z = Math.floor(i / N) % N, y = Math.floor(i / N / N); for (const [d, q] of F) { const X = x + d[0]!, Y = y + d[1]!, Z = z + d[2]!; if (Y < 0) continue; if (X >= 0 && Z >= 0 && X < N && Y < N && Z < N && g[at(X, Y, Z)] !== 2) continue; const p = q.map((v) => point(x + v[0]!, y + v[1]!, z + v[2]!)); ix.push(p[0]!, p[1]!, p[2]!, p[0]!, p[2]!, p[3]!); } }
  }
  };
  // V2's plain city as it stands from 112 m on: nothing thinner than `thin` both ways, no face that a box covers, in blocks of 64 m
  const plainly = (thin: number, gone: (h: number[]) => number): void => {
    const boxes = new Boxes(), some = all.filter((b) => !b.hull && [b.hx, b.hy, b.hz].sort((p, q) => p - q)[1]! * 2 >= thin); for (const b of some) boxes.add(b.x, b.y, b.z, [b.hx, b.hy, b.hz], waysOf(b.rot));
    const bins = new Map<string, { p: number[]; i: number[]; gone: number }>(), n = new Vector3(), P = [0, 1, 2, 3].map(() => new Vector3()); let faces = 0;
    for (const b of some) { const m = waysOf(b.rot), h = [b.hx, b.hy, b.hz], away = gone(h), k = `${away} ${Math.floor(b.x / 64)} ${Math.floor(b.y / 64)} ${Math.floor(b.z / 64)}`; let bin = bins.get(k); if (!bin) bins.set(k, (bin = { p: [], i: [], gone: away }));
      const c = Array.from({ length: 8 }, (_, i) => { const q = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1].map((v, a) => v * h[a]!); return new Vector3(...[0, 1, 2].map((a) => [b.x, b.y, b.z][a]! + q[0]! * m[a]! + q[1]! * m[3 + a]! + q[2]! * m[6 + a]!) as [number, number, number]); });
      for (const [f, axis, sign] of [[[0, 2, 3, 1], 2, -1], [[4, 5, 7, 6], 2, 1], [[0, 1, 5, 4], 1, -1], [[2, 6, 7, 3], 1, 1], [[0, 4, 6, 2], 0, -1], [[1, 3, 7, 5], 0, 1]] as const) { n.set(m[axis * 3]! * sign, m[axis * 3 + 1]! * sign, m[axis * 3 + 2]! * sign); f.forEach((v, i) => P[i]!.copy(c[v]!)); if (boxes.covers(P, n)) continue; faces++; const o = bin.p.length / 3; for (const v of P) bin.p.push(Math.max(-250, Math.min(250, v.x)), v.y - 250, Math.max(-250, Math.min(250, v.z))); bin.i.push(o, o + 1, o + 2, o, o + 2, o + 3); } }
    console.log('boxes', some.length, 'faces', faces); for (const [k, b] of bins) { for (const v of b.p) pos.push(v); for (const v of b.i) ix.push(v); const log = console.log; console.log = () => {}; put('plain ' + k, b.gone); console.log = log; }
  };
  const stays = (h: number[]): boolean => { const [a, b, c] = h.map((v) => v * 2).sort((p, q) => p - q) as [number, number, number]; return b >= 6 && c >= 10 && a >= .2 || a >= 2 && b >= 5 && c >= 5 || c >= 25 && b >= 1.5; };
  if (how === 'cityA') plainly(S, (h) => (stays(h) ? 0 : Math.max(...h) > 4 ? 600 : 360));
  else if (how === 'cityB') { plainly(S, (h) => (stays(h) ? 1100 : Math.max(...h) > 4 ? 600 : 360)); shell('cells', 6); put('shell'); }
  else if (how === 'cityC') { plainly(S, (h) => (stays(h) ? 600 : 360)); shell('cells', 3); put('shell 3', 1800); shell('cells', 12); put('shell 12'); }
  else { shell(how, S); put('shell'); }
  zone.spawn([0, .2, 28], 0);
});
