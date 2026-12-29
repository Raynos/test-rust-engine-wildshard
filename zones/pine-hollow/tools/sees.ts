// node zones/pine-hollow/tools/sees.ts PACK.wspack: writes rooms.txt, from where one sees each list of the mines, for tools/balls after the cook.
// A page asks for a list by the cube round its ball, at any detail inside it. So the ball has to hold every place from which one sees something of the list: then nothing is missing on any phone, and nowhere else is it loaded.
// The places: all floor that joins on foot to the known ones (places.json: the room's own, its tunnels and the deep lift's well), the air above it, for one can fly down there, and what lies before and in the two ways down.
// From each a picture of the whole round is drawn with every triangle of the pack that isn't gone there. What stands on the land hides the mines from outside. Glass, webs and water hide nothing, and are seen themselves.
import { closeSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { groundHeight, poi } from '../src/room/world/layout.ts';
import { MAW, SHAFT, atGate } from '../src/ways.ts';

type P3 = [number, number, number];
interface Thing { name: string; mid: P3; gone: number; end: string; from: number; to: number; two: boolean; clear: boolean; mine: boolean; one: boolean }
const HEAD = 1.7, FOOT = { cell: 1.5, half: 210, step: 1.2 }, WALK = 5.2, AIR = { apart: 12, up: 9, under: 2 }, N = 170, ROUND = 2;
const started = Date.now(), say = (...a: unknown[]): void => console.log(...a, `(${((Date.now() - started) / 1000).toFixed(0)} s)`);

function readPack(path: string): { things: Thing[]; T: Float32Array } {
  const f = openSync(path, 'r'), get = (at: number, bytes: number): ArrayBuffer => { const o = new Uint8Array(bytes); for (let k = 0; k < bytes;) { const r = readSync(f, o, k, bytes - k, at + k); if (!r) throw new Error('the pack ends too soon'); k += r; } return o.buffer; };
  const n = new DataView(get(0, 16)).getUint32(8, true), p = JSON.parse(new TextDecoder().decode(get(16, n))), base = Math.ceil((16 + n) / 16) * 16, space = p.instances.find((g: any) => p.meshes[g.mesh].name.startsWith('mines')).space;
  const things: Thing[] = [], parts: Float32Array[] = []; let total = 0;
  for (const g of p.instances) {
    const mesh = p.meshes[g.mesh], mat = p.materials[g.material], mine = g.space === space; if (g.mover !== undefined || g.kind !== 'static' || (!mine && g.xf.n >= 20) || /unseen|flames/.test(mesh.name)) continue;
    const X = new Float32Array(get(base + g.xf.at, g.xf.n * 48)), V = new Float32Array(get(base + mesh.pos.at, mesh.pos.n * 12)), I = new Uint32Array(get(base + mesh.idx.at, mesh.idx.n * 4));
    for (let c = 0; c < g.xf.n; c++) {
      const x = X.subarray(c * 12, c * 12 + 12), W = new Float32Array(V.length), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], T = new Float32Array(I.length * 3);
      for (let i = 0; i < V.length; i += 3) for (let j = 0; j < 3; j++) { const v = x[j * 4] * V[i] + x[j * 4 + 1] * V[i + 1] + x[j * 4 + 2] * V[i + 2] + x[j * 4 + 3]; W[i + j] = v; lo[j] = Math.min(lo[j], v); hi[j] = Math.max(hi[j], v); }
      const flip = x[0] * (x[5] * x[10] - x[6] * x[9]) - x[1] * (x[4] * x[10] - x[6] * x[8]) + x[2] * (x[4] * x[9] - x[5] * x[8]) < 0;
      for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const q = I[t + (flip && k ? 3 - k : k)] * 3; for (let j = 0; j < 3; j++) T[t * 3 + k * 3 + j] = W[q + j]; }
      const clear = /water|glass|smoke|webs/.test(`${mesh.name} ${mat.name}`) || mat.alpha === 'blend' || mat.alpha === 'add';
      things.push({ name: mesh.name, mid: lo.map((l, j) => (l + hi[j]) / 2) as P3, gone: g.gone ?? 0, end: [g.gone, g.thin, g.loads].join(), from: total, to: total + T.length, two: mat.side === 'double', clear, mine, one: g.xf.n === 1 }); parts.push(T); total += T.length;
    }
  }
  closeSync(f); const T = new Float32Array(total); things.forEach((q, i) => T.set(parts[i], q.from)); return { things, T };
}

/** Every place on foot, joined to the known ones, and the free height over each. */
function onFoot({ things, T }: { things: Thing[]; T: Float32Array }, known: P3[]): { at: P3; top: number }[] {
  const { cell: C, half: R, step } = FOOT, G = Math.round((2 * R) / C), cols: number[][] = Array.from({ length: G * G }, () => []), idx = (v: number): number => Math.floor((v + R) / C), mid = (i: number): number => (i + 0.5) * C - R;
  for (const q of things) {
    if (!q.mine || q.clear || !q.one || q.name.includes('behind the rock')) continue;
    for (let t = q.from; t < q.to; t += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = T.subarray(t, t + 9), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); if (Math.abs(ny) < 1e-7) continue;
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), up = Math.abs(ny) > 0.5 * Math.hypot(nx, ny, nz) && (q.two || ny > 0);
      const lo = (a: number, b: number, c: number): number => Math.max(0, Math.ceil((Math.min(a, b, c) + R) / C - 0.5)), hi = (a: number, b: number, c: number): number => Math.min(G - 1, Math.floor((Math.max(a, b, c) + R) / C - 0.5));
      for (let k = lo(az, bz, cz); k <= hi(az, bz, cz); k++) for (let i = lo(ax, bx, cx); i <= hi(ax, bx, cx); i++) {
        const x = mid(i), z = mid(k), u = ((z - az) * (cx - ax) - (x - ax) * (cz - az)) / ny, v = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / ny;
        if (u >= 0 && v >= 0 && u + v <= 1) cols[k * G + i].push(ay + u * (by - ay) + v * (cy - ay), up ? 1 : 0);
      }
    }
  }
  const floors = cols.map((c) => { const hits: [number, number][] = [], out: [number, number][] = []; for (let i = 0; i < c.length; i += 2) hits.push([c[i], c[i + 1]]); hits.sort((a, b) => a[0] - b[0]); hits.forEach(([y, up], i) => { const over = hits[i + 1]?.[0] ?? y; if (up && !(hits[i + 1] && over - y < HEAD)) out.push([y, over]); }); return out; });
  const todo: [number, number][] = [], seen = new Set<string>(), all: { at: P3; top: number }[] = [];
  for (const [x, y, z] of known) { let best: [number, number, number] | null = null; for (let k = -1; k <= 1; k++) for (let i = -1; i <= 1; i++) { const id = (idx(z) + k) * G + idx(x) + i; for (const [v] of floors[id] ?? []) { const d = Math.abs(y - HEAD - v) + 0.3 * (Math.abs(i) + Math.abs(k)); if (d < 2.2 && (!best || d < best[2])) best = [id, v, d]; } } if (best) todo.push([best[0], best[1]]); }
  while (todo.length) {
    const [id, y] = todo.pop()!, key = `${id}:${y.toFixed(2)}`; if (seen.has(key)) continue; seen.add(key); const i = id % G, k = (id - i) / G; all.push({ at: [mid(i), y + HEAD, mid(k)], top: floors[id].find((f) => f[0] === y)![1] });
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (i + a >= 0 && i + a < G) for (const [v] of floors[(k + b) * G + i + a] ?? []) if (Math.abs(v - y) < step) todo.push([(k + b) * G + i + a, v]);
  }
  return all.sort((a, b) => a.at[0] - b.at[0] || a.at[2] - b.at[2] || a.at[1] - b.at[1]);
}
function apart<A extends { at: P3 }>(all: A[], metres: number): A[] { const out: A[] = []; for (const a of all) if (!out.some((b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]) < metres)) out.push(a); return out; }

/** Before and in the gate, down its stair and shaft, round the Maw, in it and over it. */
function openings(): P3[] {
  const out: P3[] = [], sill = groundHeight(poi('gate').x, poi('gate').z) + 0.56, g = groundHeight(MAW.x, MAW.z);
  for (const d of [1, 3, 6, 10, 16, 24, 34, 46]) for (const a of [-40, -20, 0, 20, 40]) { const [x, , z] = atGate(d * Math.sin((a * Math.PI) / 180), 0, d * Math.cos((a * Math.PI) / 180)); out.push([x, groundHeight(x, z) + 2, z]); }
  for (let z = -2; z >= -18; z -= 4) { const [x, , y] = atGate(0, 0, z); out.push([x, sill * Math.min(1, 1 + (z + 2.8) / 17.8) + HEAD, y]); }
  for (let y = -30; y <= 4; y += 5) for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) out.push([SHAFT.x + a * SHAFT.walk, y, SHAFT.z + b * SHAFT.walk]);
  for (const r of [6, 7.5, 10, 14, 20]) for (let k = 0; k < 8; k++) { const x = MAW.x + r * Math.cos((k * Math.PI) / 4), z = MAW.z + r * Math.sin((k * Math.PI) / 4); out.push([x, groundHeight(x, z) + 1.8, z]); }
  for (let y = -62; y < g + 45; y += 6) for (const [a, b] of [[0, 0], [3, 0], [-3, 3]]) out.push([MAW.x + a, y, MAW.z + b]);
  return out;
}

/** What one sees from a place: how many of the picture's 6 x N x N points show each thing. */
function looker({ things, T }: { things: Thing[]; T: Float32Array }): (at: P3, land: boolean) => Map<number, number> {
  const deep = new Float32Array(6 * N * N), who = new Int32Array(6 * N * N), poly = new Float64Array(30), cut = new Float64Array(30), px = new Float64Array(10), py = new Float64Array(10), pw = new Float64Array(10), A = [0, 0, 0], B = [0, 0, 0], D = [0, 0, 0], all = [A, B, D];
  let clear = 0;
  const draw = (face: number, id: number): void => {
    const ax = face >> 1, s = face & 1 ? -1 : 1, u = (ax + 1) % 3, v = (ax + 2) % 3; let m = 0;
    for (let i = 0; i < 3; i++) { poly[i * 3] = all[i][ax] * s; poly[i * 3 + 1] = all[i][u]; poly[i * 3 + 2] = all[i][v]; }
    for (let i = 0; i < 3; i++) { // cut off what is nearer than 0.1 m
      const j = (i + 1) % 3, a = poly[i * 3] - 0.1, b = poly[j * 3] - 0.1; if (a >= 0) { for (let e = 0; e < 3; e++) cut[m * 3 + e] = poly[i * 3 + e]; m++; }
      if (a * b < 0) { const t = a / (a - b); for (let e = 0; e < 3; e++) cut[m * 3 + e] = poly[i * 3 + e] + (poly[j * 3 + e] - poly[i * 3 + e]) * t; m++; }
    }
    for (let i = 0; i < m; i++) { const w = 1 / cut[i * 3]; px[i] = ((cut[i * 3 + 1] * w + 1) * N) / 2 - 0.5; py[i] = ((cut[i * 3 + 2] * w + 1) * N) / 2 - 0.5; pw[i] = w; }
    for (let i = 1; i + 1 < m; i++) {
      const x0 = px[0], y0 = py[0], x1 = px[i], y1 = py[i], x2 = px[i + 1], y2 = py[i + 1], area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(area) < 1e-9) continue;
      const lx = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), hx = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2))), ly = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), hy = Math.min(N - 1, Math.floor(Math.max(y0, y1, y2)));
      for (let y = ly; y <= hy; y++) for (let x = lx; x <= hx; x++) {
        const b = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / area, c = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / area, a = 1 - b - c; if (a < 0 || b < 0 || c < 0) continue;
        const z = 1 / (a * pw[0] + b * pw[i] + c * pw[i + 1]), at = (face * N + y) * N + x; if (z >= deep[at]) continue; if (things[id].clear) clear++; else { deep[at] = z; who[at] = id; }
      }
    }
  };
  const order = things.map((_, i) => i).sort((a, b) => Number(things[a].clear) - Number(things[b].clear) || a - b);
  return (at, land) => {
    deep.fill(1e9); who.fill(-1); const out = new Map<number, number>();
    for (const id of order) {
      const q = things[id]; if ((!q.mine && !land) || (q.gone && Math.hypot(q.mid[0] - at[0], q.mid[1] - at[1], q.mid[2] - at[2]) > q.gone)) continue; clear = 0;
      for (let t = q.from; t < q.to; t += 9) {
        for (let j = 0; j < 3; j++) { A[j] = T[t + j] - at[j]; B[j] = T[t + 3 + j] - at[j]; D[j] = T[t + 6 + j] - at[j]; }
        if (!q.two) { const nx = (B[1] - A[1]) * (D[2] - A[2]) - (B[2] - A[2]) * (D[1] - A[1]), ny = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]), nz = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]); if (nx * A[0] + ny * A[1] + nz * A[2] >= 0) continue; }
        for (let face = 0; face < 6; face++) {
          const ax = face >> 1, s = face & 1 ? -1 : 1, u = (ax + 1) % 3, v = (ax + 2) % 3, a = A[ax] * s, b = B[ax] * s, d = D[ax] * s; if (a <= 0.1 && b <= 0.1 && d <= 0.1) continue;
          if ((A[u] > a && B[u] > b && D[u] > d) || (-A[u] > a && -B[u] > b && -D[u] > d) || (A[v] > a && B[v] > b && D[v] > d) || (-A[v] > a && -B[v] > b && -D[v] > d)) continue; draw(face, id);
        }
      }
      if (clear) out.set(id, clear);
    }
    for (const id of who) if (id >= 0) out.set(id, (out.get(id) ?? 0) + 1);
    return out;
  };
}

const pack = readPack(process.argv[2]), { things } = pack, known = Object.values(JSON.parse(readFileSync(join(import.meta.dirname, 'places.json'), 'utf8')) as Record<string, P3>), feet = onFoot(pack, known), walk = apart(feet, WALK), high: P3[] = [];
say(`${things.filter((q) => q.mine).length} things in the mines, ${pack.T.length / 9} triangles in all; ${feet.length} spots on foot`);
for (const { at: [x, y, z], top } of apart(feet, AIR.apart)) for (let h = y + AIR.up; h < top - AIR.under; h += AIR.up) high.push([x, h, z]);
const doors = openings(), places: [P3, boolean][] = [...known, ...walk.map((w) => w.at), ...high].map((p): [P3, boolean] => [p, false]).concat(doors.map((p): [P3, boolean] => [p, true])), look = looker(pack), box = new Map<string, { lo: P3; hi: P3 }>(), shell = things.findIndex((q) => q.name.includes('behind the rock')), sees: Record<string, Record<string, number>> = {}; let left = 0;
if (shell < 0) throw new Error('the box behind the rock is gone: it tells which places lie inside the rock');
const POINTS = 6 * N * N, lists = new Map<string, Thing[]>(); for (const q of things) if (q.mine && q.one && q.gone && !q.name.includes('behind the rock')) lists.set(q.end, [...(lists.get(q.end) ?? []), q]);
for (const [at, land] of places) {
  // Inside the rock one looks through its back faces, out to the box behind it: nobody stands there.
  const there = look(at, land), behind = there.get(shell) ?? 0, some = [...there.values()].reduce((a, b) => a + b, 0); if (behind > 0.02 * POINTS || (!land && some < 0.9 * POINTS)) { left++; continue; }
  sees[at.map((v) => v.toFixed(1)).join()] = Object.fromEntries([...there].filter(([id]) => things[id].mine).map(([id, n]) => [things[id].name, n]));
  for (const id of there.keys()) { const q = things[id]; if (!q.mine || !lists.has(q.end)) continue; const b = box.get(q.end); if (!b) box.set(q.end, { lo: [...at], hi: [...at] }); else for (let j = 0; j < 3; j++) { b.lo[j] = Math.min(b.lo[j], at[j]); b.hi[j] = Math.max(b.hi[j], at[j]); } }
}
say(`${places.length - left} places looked from: ${known.length} known, ${walk.length} on foot, ${high.length} in the air, ${doors.length} at the ways down; ${left} lie inside the rock`);
const out = ['# Made by tools/sees.ts from the pack: don\'t write in it, make it anew with every pack. For tools/balls, after the cook and before `renew`.', '# A room here is all places from which one sees something of ONE list of the mines, as a box; after the colon stand the things in that list.'], plain = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); let n = 0;
for (const [end, own] of lists) { const b = box.get(end); if (!b) continue; const r = `list${++n}`, w = [b.lo[0] - ROUND, b.lo[1], b.lo[2] - ROUND, b.hi[0] + ROUND, b.hi[1], b.hi[2] + ROUND].map((v) => v.toFixed(1)); if (own.some((q) => q.name.includes('#'))) throw new Error(`${own[0].name}: a # begins a remark in rooms.txt`); out.push(`room ${r} = ${w.join()}`, `${r} : ${own.map((q) => plain(q.name)).join('|')}`); }
for (const [name, at] of Object.entries({ camp: [60, 12.28, 204], mill: [130.8, 8.4, 28.4], falls: [144, 9.5, -146], plaza: [-14, 132.2, 21], greathall: [107.95, -32.2, -105.06], track: [106.3, -50.2, 10.1] })) out.push(`place ${name} = ${at.join()}`);
writeFileSync(process.env.ROOMS ?? join(import.meta.dirname, '../rooms.txt'), `${out.join('\n')}\n`); if (process.env.SEES) writeFileSync(process.env.SEES, JSON.stringify(sees));
say(`rooms.txt: ${n} lists of ${lists.size}; the others nobody sees: ${[...lists].filter(([e]) => !box.has(e)).flatMap(([, own]) => own.map((q) => q.name)).join(', ') || 'none'}`);
