// The ways down into the mines. In the room a door faded the picture out and the mines lay somewhere else; here one walks in.
// Behind Brakkenhold Gate a stair goes down under the crag to a round shaft, and a ledge winds down that to the Gate Hall.
// The Maw is open to the sky, all the way to the Crawl Nest.
import { BufferAttribute, BufferGeometry, Matrix4, Mesh, type InstancedMesh, type Object3D } from 'three';
import { solid } from '@engine2/sdk';
import { groundHeight, poi } from './room/world/layout.ts';
import type { SdfScene, V3 } from './room/world/sdf.ts';
import type { CaveChunk } from './room/world/cavemesh.ts';

type P3 = [number, number, number];
const MASON = 1, G = poi('gate'), YAW = -0.47, C = Math.cos(YAW), S = Math.sin(YAW), Y0 = groundHeight(G.x, G.z);
/** From the gate's own metres (its front is +z) to the zone's. */
export const atGate = (x: number, y: number, z: number): P3 => [G.x + x * C + z * S, y, G.z - x * S + z * C];
/** The gate's sill, and where the stair behind it ends. */
const SILL = Y0 + 0.56, FOOT = -20.6, HALL = -34;
const DOOR = atGate(0, SILL, 0.5), HEAD = atGate(0, SILL, -2.8), LOW = atGate(0, 0, FOOT), LAND = atGate(0, 0, FOOT - 1.6);
/** The shaft: as wide as the room's Deep Well. Its ledge starts at the stair's foot, so the stair runs straight onto it. */
const WALK = 6.8, FROM = Math.atan2(-S, C), TURNS = 2 + FROM / (2 * Math.PI);
export const SHAFT = { x: LAND[0] - Math.cos(FROM) * WALK, z: LAND[2] - Math.sin(FROM) * WALK, r: 8.5, rin: 4.4, rout: 9.4, top: 0, floor: HALL, turns: TURNS, walk: WALK };
const PITCH = -HALL / TURNS;
export const ledge = (turn: number, r = WALK): P3 => { const a = turn * 2 * Math.PI; return [SHAFT.x + Math.cos(a) * r, HALL + PITCH * turn, SHAFT.z + Math.sin(a) * r]; };
export const MAW = { x: -48, z: -180, r: 5.4 };

/** Carves them into the room's own rock, and gives the lines one walks along. */
export function carveWays(s: SdfScene): { id: string; pts: P3[] }[] {
  const mason = { mat: MASON, noise: 0 }, up = (p: P3, by: number): V3 => [p[0], p[1] + by, p[2]];
  s.tunnel([atGate(0, SILL, 2), HEAD, LOW, LAND].map((p) => up(p, 1.6)), 4.4, { floor: 1.6, ...mason });
  s.shaft(SHAFT.x, SHAFT.z, HALL, 5.4, SHAFT.r, mason);
  // (where the stair comes out of the shaft's wall, a landing carries it to the ledge)
  const mid = atGate(0, 0, FOOT + 1); s.slab(mid[0], 0, mid[2], 4.6, 7.4, 2.2, { yaw: YAW, mat: MASON });
  s.spiral(SHAFT.x, SHAFT.z, HALL, 0, SHAFT.rin, SHAFT.rout, TURNS, { thick: 2.2, mat: MASON });
  const out: P3[] = [[SHAFT.x - 6, HALL, SHAFT.z + 1], [115, HALL, -132.6], [112, HALL, -130], [112, HALL, -124]];
  s.tunnel(out.map((p) => up(p, 1.6)), 4, { floor: 1.6, ...mason });
  // The Maw's mouth, wider than the shaft the room has under it.
  const g = groundHeight(MAW.x, MAW.z); s.shaft(MAW.x, MAW.z, g - 7, g + 5, MAW.r, { noise: 0.35 });
  const down: P3[] = []; for (let t = TURNS; t > 0; t -= 1 / 60) down.push(ledge(t));
  return [{ id: 'way in', pts: [atGate(0, SILL, 1), HEAD, LOW, LAND, ...down.slice(1), ledge(0), [SHAFT.x + 5.8, HALL, SHAFT.z - 2.6], [SHAFT.x + 1, HALL, SHAFT.z - 2], ...out, [112, HALL, -116]] }];
}

/** Rock ends at the gate's face and at the lip of the Maw: what lies past that is dropped, and the last points are drawn back onto the line. */
export function openRock(c: CaveChunk): void {
  const p = c.positions, far = new Uint8Array(p.length / 3), back: (() => void)[] = [];
  for (let i = 0; i < far.length; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    const dx = x - G.x, dz = z - G.z, front = dx * S + dz * C + 1.9;
    if (front > 0 && y > 0 && Math.hypot(dx, dz) < 20) { far[i] = 1; back.push(() => { p[i * 3] = x - front * S; p[i * 3 + 2] = z - front * C; }); }
    if (Math.hypot(x - MAW.x, z - MAW.z) < 12 && y > 0) { const lip = groundHeight(x, z) + 0.02; if (y > lip) { far[i] = 1; back.push(() => { p[i * 3 + 1] = lip; }); } }
  }
  if (!back.length) return;
  const keep: number[] = []; for (let t = 0; t < c.indices.length; t += 3) if (!(far[c.indices[t]] && far[c.indices[t + 1]] && far[c.indices[t + 2]])) keep.push(c.indices[t], c.indices[t + 1], c.indices[t + 2]);
  for (const f of back) f(); c.indices = Uint32Array.from(keep);
}

export type Side = (x: number, z: number, y: number) => number;
/** Where the land is open: outlines from above, as sides that are above 0 inside. */
export const LAND_HOLES: Side[][] = [
  ([([x]) => 4.3 - x, ([x]) => 4.3 + x, ([, z]) => -3 - z, ([, z]) => 14.6 + z] as ((q: [number, number]) => number)[]).map((side): Side => (x, z) => side([(x - G.x) * C - (z - G.z) * S, (x - G.x) * S + (z - G.z) * C])),
  Array.from({ length: 20 }, (_, i) => { const a = (i / 20) * 2 * Math.PI; return (x: number, z: number): number => 5.0 - ((x - MAW.x) * Math.cos(a) + (z - MAW.z) * Math.sin(a)); }),
];
/** Where the stair runs through the crag over the gate: past the door, between its walls, from under its steps to over its vault. */
export const CRAG_HOLES: Side[][] = [
  ([([x]) => 4.4 - x, ([x]) => 4.4 + x, ([, , z]) => -2.6 - z, ([, , z]) => 24 + z, ([, y, z]) => y - stairAt(z) + 0.5, ([, y, z]) => stairAt(z) + 7.6 - y] as ((q: P3) => number)[])
    .map((side): Side => (x, z, y) => side([(x - G.x) * C - (z - G.z) * S, y, (x - G.x) * S + (z - G.z) * C])),
];
/** Whether a place on the land lies in one of these. */
export const inHole = (x: number, z: number, y: number): boolean => [...LAND_HOLES, ...CRAG_HOLES].some((sides) => sides.every((s) => s(x, z, y) > 0));
/** One of the room's giants stands beside the stair, and its roots reached through the vault: its trunk becomes a shape of its own, open where the stair runs. */
export function cutRoots(scene: Object3D): number {
  let cut = 0;
  for (const o of scene.getObjectsByProperty('name', 'giant wood') as InstancedMesh[]) {
    if (!o.isInstancedMesh) continue;
    const e = o.instanceMatrix.array; let left = 0;
    for (let i = 0; i < o.count; i++) {
      if (Math.hypot(e[i * 16 + 12] - G.x, e[i * 16 + 14] - G.z) > 30) { e.copyWithin(left++ * 16, i * 16, i * 16 + 16); continue; }
      const m = new Matrix4(); o.getMatrixAt(i, m);
      const g = o.geometry.clone().applyMatrix4(m); g.name = 'giant wood by the gate'; const whole = g.clone(); cutHoles(g, CRAG_HOLES); lineHoles(g, whole, CRAG_HOLES); const one = new Mesh(g, o.material); one.name = g.name; o.parent!.add(solid(one, { surface: 'wood' })); cut++;
    }
    o.count = left;
  }
  return cut;
}
const stairAt = (z: number): number => SILL * (1 + (z + 2.8) / (-FOOT - 2.8));
/** Cuts such holes out of a shape in the zone's own metres, to the line. Points on an edge that two triangles share come out alike in both. */
export function cutHoles(g: BufferGeometry, holes: readonly Side[][]): void {
  const names = Object.keys(g.attributes), lists = names.map((n) => [...(g.getAttribute(n).array as Float32Array)]), sizes = names.map((n) => g.getAttribute(n).itemSize), at = names.indexOf('position');
  const X = (i: number): number => lists[at][i * 3], Z = (i: number): number => lists[at][i * 3 + 2], Y = (i: number): number => lists[at][i * 3 + 1], made = new Map<string, number>(), on = new Map<string, number>(); let next = lists[at].length / 3;
  const between = (a: number, b: number, da: number, db: number): number => {
    if (a > b) [a, b, da, db] = [b, a, db, da];
    const t = da / (da - db), key = `${a} ${b} ${t.toFixed(5)}`; let i = made.get(key);
    if (i === undefined) { i = next++; made.set(key, i); on.set(`${a} ${b}`, i); names.forEach((_, n) => { for (let c = 0; c < sizes[n]; c++) lists[n].push(lists[n][a * sizes[n] + c] * (1 - t) + lists[n][b * sizes[n] + c] * t); }); }
    return i;
  };
  let faces: number[][] = []; const idx = g.index ? g.index.array : Uint32Array.from({ length: next }, (_, i) => i); for (let t = 0; t < idx.length; t += 3) faces.push([idx[t], idx[t + 1], idx[t + 2]]);
  let cut = false;
  for (const sides of holes) {
    const out: number[][] = [];
    for (const f of faces) {
      if (sides.some((s) => f.every((i) => s(X(i), Z(i), Y(i)) <= 0))) { out.push(f); continue; }
      // Side by side: what is past one side stays, the rest goes on to the next. What is left at the end is in the hole.
      let rest = f; const kept: number[][] = [];
      for (const s of sides) {
        const d = rest.map((i) => s(X(i), Z(i), Y(i))); if (d.every((v) => v >= 0)) continue;
        const inside: number[] = [], past: number[] = [];
        rest.forEach((i, k) => { const j = rest[(k + 1) % rest.length], a = d[k], b = d[(k + 1) % rest.length]; (a >= 0 ? inside : past).push(i); if (a === 0) past.push(i); if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const m = between(i, j, a, b); inside.push(m); past.push(m); } });
        if (past.length > 2) kept.push(past); rest = inside; if (rest.length < 3) break;
      }
      cut = true; for (const k of kept) for (let i = 1; i + 1 < k.length; i++) out.push([k[0], k[i], k[i + 1]]);
      if (!kept.length && rest.length < 3) out.push(f);
    }
    faces = out;
  }
  if (!cut) return;
  // A neighbour whose edge was cut on the other side only gets the same point.
  for (let again = true; again;) {
    again = false;
    faces = faces.flatMap((f) => {
      for (let k = 0; k < 3; k++) { const a = f[k], b = f[(k + 1) % 3], m = on.get(a < b ? `${a} ${b}` : `${b} ${a}`); if (m !== undefined) { again = true; const c = f[(k + 2) % 3]; return [[a, m, c], [m, b, c]]; } }
      return [f];
    });
  }
  names.forEach((n, i) => g.setAttribute(n, new BufferAttribute(new Float32Array(lists[i]), sizes[i]))); g.setIndex(faces.flat());
}
/**
 * The walls of such holes: what of a hole's sides lies inside the rock that it was cut out of, looking into the hole. `whole` is the closed rock before the cut.
 * Without them one looks through the cut edge into the hollow rock.
 */
export function lineHoles(g: BufferGeometry, whole: BufferGeometry, holes: readonly Side[][]): number {
  const P = g.attributes.position, I = g.index!.array, W = whole.attributes.position, J = whole.index ? whole.index.array : Uint32Array.from({ length: W.count }, (_, i) => i);
  const had = P.count, onPlane: [number, number][] = [];
  const pos = [...(P.array as Float32Array)], nrm = [...(g.attributes.normal.array as Float32Array)], idx = [...I], at = (i: number): P3 => [P.getX(i), P.getY(i), P.getZ(i)];
  const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Inside a rock, or several that overlap: a line from there comes out more often than it goes in.
  const way: P3 = [0.5377, 0.7071, 0.4592], inside = (p: P3): boolean => {
    let out = 0;
    for (let t = 0; t < J.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k): P3 => [W.getX(J[t + k]), W.getY(J[t + k]), W.getZ(J[t + k])]), e: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const h = cross(way, f), d = dot(e, h); if (Math.abs(d) < 1e-12) continue;
      const s: P3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], u = dot(s, h) / d, q = cross(s, e), v = dot(way, q) / d;
      if (u >= 0 && v >= 0 && u + v <= 1 && dot(f, q) / d > 0) out += Math.sign(dot(cross(e, f), way));
    }
    return out > 0;
  };
  // Edges with one triangle: the cut.
  const name = (i: number): string => at(i).map((v) => v.toFixed(4)).join(' '), edges = new Map<string, [number, number, number]>();
  for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) { const a = I[t + k], b = I[t + ((k + 1) % 3)], A = name(a), B = name(b), key = A < B ? `${A} ${B}` : `${B} ${A}`, e = edges.get(key); if (e) e[2]++; else edges.set(key, [a, b, 1]); }
  const cut = [...edges.values()].filter((e) => e[2] === 1);
  let made = 0;
  for (const sides of holes) sides.forEach((side, k) => {
    // The side as a plane: where it is 0, its slope, which looks into the hole, and two directions on it.
    const o = side(0, 0, 0), slope: P3 = [side(1, 0, 0) - o, side(0, 0, 1) - o, side(0, 1, 0) - o], l = Math.hypot(...slope), n = slope.map((v) => v / l) as P3, foot = n.map((v) => (-v * o) / l) as P3;
    const x = cross(Math.abs(n[1]) > 0.5 ? [1, 0, 0] : [0, 1, 0], n), lx = Math.hypot(...x), X = x.map((v) => v / lx) as P3, Y = cross(n, X);
    const flat = (p: P3): [number, number] => { const d: P3 = [p[0] - foot[0], p[1] - foot[1], p[2] - foot[2]]; return [dot(d, X), dot(d, Y)]; }, place = (u: number, v: number): P3 => [0, 1, 2].map((c) => foot[c] + X[c] * u + Y[c] * v) as P3;
    const lines = cut.filter(([a, b]) => [a, b].every((i) => Math.abs(side(P.getX(i), P.getZ(i), P.getY(i))) / l < 2e-3)).map(([a, b]) => [flat(at(a)), flat(at(b))].sort((p, q) => p[0] - q[0]));
    if (!lines.length) return;
    // How far the hole reaches on this plane, by its other sides, each a line a + b u + c v.
    const others = sides.filter((_, j) => j !== k).map((s) => { const f = (u: number, v: number): number => { const p = place(u, v); return s(p[0], p[2], p[1]); }, a = f(0, 0); return [a, f(1, 0) - a, f(0, 1) - a]; });
    const ends = (u: number): [number, number] => { let lo = -1e3, hi = 1e3; for (const [a, b, c] of others) { if (Math.abs(c) < 1e-9) { if (a + b * u < -1e-6) return [0, 0]; } else if (c > 0) lo = Math.max(lo, -(a + b * u) / c); else hi = Math.min(hi, -(a + b * u) / c); } return [lo, Math.max(lo, hi)]; };
    const stops = lines.flatMap((q) => [q[0][0], q[1][0]]);
    for (let i = 0; i < others.length; i++) { const [a, b, c] = others[i]; if (Math.abs(b) > 1e-9 && Math.abs(c) < 1e-9) stops.push(-a / b); for (let j = 0; j < i; j++) { const [d, e, f] = others[j], w = b * f - e * c; if (Math.abs(w) > 1e-9) stops.push((c * d - f * a) / w); } }
    const on = (q: [number, number][], u: number): number => q[0][1] + ((q[1][1] - q[0][1]) * (u - q[0][0])) / Math.max(1e-9, q[1][0] - q[0][0]);
    for (let i = 0; i < lines.length; i++) for (let j = 0; j < i; j++) { const [p, q] = [lines[i], lines[j]], a = Math.max(p[0][0], q[0][0]), b = Math.min(p[1][0], q[1][0]); if (b - a < 1e-6) continue; const f = on(p, a) - on(q, a), h = on(p, b) - on(q, b); if (f * h < 0) stops.push(a + ((b - a) * f) / (f - h)); }
    // Strip by strip between those places, and in each from line to line.
    const all = [...new Set(stops.map((v) => +v.toFixed(5)))].filter((u) => u > -1e3 && u < 1e3).sort((a, b) => a - b);
    const corner = (u: number, v: number): number => { const p = place(u, v); pos.push(...p); nrm.push(...n); onPlane.push([u, v]); return pos.length / 3 - 1; };
    for (let i = 0; i + 1 < all.length; i++) {
      const [a, b] = [all[i], all[i + 1]], mid = (a + b) / 2, [lo, hi] = ends(mid); if (hi - lo < 1e-4 || b - a < 1e-4) continue;
      const across = lines.filter((q) => q[0][0] <= a + 2e-5 && q[1][0] >= b - 2e-5).map((q) => (u: number): number => Math.min(ends(u)[1], Math.max(ends(u)[0], on(q, u)))).sort((p, q) => p(mid) - q(mid));
      const rungs = [(u: number): number => ends(u)[0], ...across, (u: number): number => ends(u)[1]];
      for (let r = 0; r + 1 < rungs.length; r++) {
        const [f, h] = [rungs[r], rungs[r + 1]]; if (h(mid) - f(mid) < 1e-4 || !inside(place(mid, (f(mid) + h(mid)) / 2))) continue;
        const A = a + 1e-7, B = b - 1e-7, [p, q, s, t] = [corner(a, f(A)), corner(b, f(B)), corner(b, h(B)), corner(a, h(A))];
        if (h(B) - f(B) > 1e-5) { idx.push(p, q, s); made++; } if (h(A) - f(A) > 1e-5) { idx.push(p, s, t); made++; }
      }
    }
  });
  // What else a point has it takes from the nearest one on the cut; pictures lie flat on the wall, two metres wide.
  const near = onPlane.map((_, i) => { let best = 0, far = Infinity; for (const e of cut) for (const v of [e[0], e[1]]) { const d = (P.getX(v) - pos[(had + i) * 3]) ** 2 + (P.getY(v) - pos[(had + i) * 3 + 1]) ** 2 + (P.getZ(v) - pos[(had + i) * 3 + 2]) ** 2; if (d < far) { far = d; best = v; } } return best; });
  for (const [n, a] of Object.entries(g.attributes)) {
    if (n === 'position' || n === 'normal') continue;
    const size = a.itemSize, out = new (a.array.constructor as Float32ArrayConstructor)(a.array.length + near.length * size); out.set(a.array as Float32Array);
    near.forEach((v, i) => { for (let k = 0; k < size; k++) out[(had + i) * size + k] = n === 'uv' && k < 2 ? onPlane[i][k] / 2 : (a.array as Float32Array)[v * size + k]; });
    g.setAttribute(n, new BufferAttribute(out, size, a.normalized));
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setIndex(idx);
  return made;
}
