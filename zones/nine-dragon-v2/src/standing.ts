// Drawn walls that nothing solid lies behind: shop glass, partitions, crates, carts, benches, boats beside the ways. The room's hero is led past them, here people walk everywhere, and walked through 2,000 places of them.
// One rule by shape and place, for the room's kit has no names for its things (floors have theirs in bare.ts): an upright drawn face of hard stuff is solid as it is drawn if somebody can stand right before it, it reaches in between their knees and
// their chest, and on a step forward nothing stops them yet. It stops them from its front alone, so nobody is shut in. Cloth, awnings, leaves, wires, bars and whatever hangs overhead stay open.

import { InstancedMesh, Matrix4, type BufferGeometry, type Mesh, type Object3D } from 'three';

/** m over the floor on which somebody stands: what is lower they step over, what is higher they pass under */
const KNEE = .5, CHEST = 1.3, TALL = 1.65;
/** m: from the face to the middle of who stands before it; how far behind it something solid stops them early enough; how far a main way's middle stays open; and how far beside one all this counts */
const BEFORE = .4, BEHIND = .3, WAY = .75, ASIDE = 8;
/** m: a face is no narrower, so wires and bars don't count; and m2 that hang together */
const NARROW = .12, LEAST = .25;
/** m: a copy whose sides are all between these, and that is no higher than the third, counts as its box: benches, barrels, crates of planks */
const COMPACT = [.25, 2.6, 1.7] as const;
/** m between the points that are looked at, and the cells of the grid */
const GRID = .3, G = 1.5, UP = 3;

/** A mesh with one of its places, twelve numbers, row by row; none: as it is */
export interface Drawn { pos: ArrayLike<number>; idx: ArrayLike<number>; at?: ArrayLike<number> }
export type Line = readonly (readonly [number, number, number])[];
type P = readonly [number, number, number];
const SIDES = [0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6];
const cell = (x: number, y: number, z: number): number => ((x + 512) * 1024 + z + 512) * 1024 + y + 512, flat = (x: number, z: number): number => cell(Math.floor(x / G), 0, Math.floor(z / G));
const corner = (pos: ArrayLike<number>, j: number, M?: ArrayLike<number>): P => { const x = pos[j]!, y = pos[j + 1]!, z = pos[j + 2]!; return M ? [M[0]! * x + M[1]! * y + M[2]! * z + M[3]!, M[4]! * x + M[5]! * y + M[6]! * z + M[7]!, M[8]! * x + M[9]! * y + M[10]! * z + M[11]!] : [x, y, z]; };
/** All solid faces, by where they lie: a, b, c and their normal */
export class Held {
  private readonly cells = new Map<number, number[]>(); private readonly all: number[] = [];
  constructor(meshes: Iterable<Drawn>) {
    for (const { pos, idx, at } of meshes) for (let i = 0; i < idx.length; i += 3) {
      const a = corner(pos, idx[i]! * 3, at), b = corner(pos, idx[i + 1]! * 3, at), c = corner(pos, idx[i + 2]! * 3, at), n = [0, 1, 2].map((k) => (b[(k + 1) % 3]! - a[(k + 1) % 3]!) * (c[(k + 2) % 3]! - a[(k + 2) % 3]!) - (b[(k + 2) % 3]! - a[(k + 2) % 3]!) * (c[(k + 1) % 3]! - a[(k + 1) % 3]!)), me = this.all.length; this.all.push(...a, ...b, ...c, ...n);
      const [x0, y0, z0] = [0, 1, 2].map((k) => Math.floor(Math.min(a[k]!, b[k]!, c[k]!) / (k === 1 ? UP : G))) as [number, number, number], [x1, y1, z1] = [0, 1, 2].map((k) => Math.floor(Math.max(a[k]!, b[k]!, c[k]!) / (k === 1 ? UP : G))) as [number, number, number], l = Math.hypot(...n) || 1;
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
        // (a large face lies in few of the cells of its box)
        const off = Math.abs(((x + .5) * G - a[0]) * n[0]! + ((y + .5) * UP - a[1]) * n[1]! + ((z + .5) * G - a[2]) * n[2]!), half = (Math.abs(n[0]!) + Math.abs(n[2]!)) * G / 2 + Math.abs(n[1]!) * UP / 2; if (off > half + l * .01) continue;
        const k = cell(x, y, z), q = this.cells.get(k); if (q) q.push(me); else this.cells.set(k, [me]);
      }
    }
  }
  /** the heights of all solid faces over and under a place, between two heights; `up`: only those that look up */
  floors(x: number, z: number, low: number, high: number, up: boolean): number[] {
    const out: number[] = [], t = this.all; for (let y = Math.floor(low / UP); y <= Math.floor(high / UP); y++) for (const i of this.cells.get(cell(Math.floor(x / G), y, Math.floor(z / G))) ?? []) {
      const ny = t[i + 10]!; if (up ? ny <= 0 || ny < .6 * Math.hypot(t[i + 9]!, ny, t[i + 11]!) : Math.abs(ny) < 1e-9) continue; let s = 0; for (let k = 0; k < 9; k += 3) { const m = i + k, o = i + (k + 3) % 9, e = (t[o]! - t[m]!) * (z - t[m + 2]!) - (t[o + 2]! - t[m + 2]!) * (x - t[m]!); s |= e > 1e-7 ? 1 : e < -1e-7 ? 2 : 0; } if (s === 3) continue;
      const h = t[i + 1]! - ((x - t[i]!) * t[i + 9]! + (z - t[i + 2]!) * t[i + 11]!) / ny; if (h >= low && h <= high) out.push(h);
    } return out;
  }
  /** whether a solid face stops somebody on the level way from a to a + d */
  stops(ax: number, y: number, az: number, dx: number, dz: number): boolean {
    const t = this.all, cy = Math.floor(y / UP), k0 = cell(Math.floor(ax / G), cy, Math.floor(az / G)), k1 = cell(Math.floor((ax + dx) / G), cy, Math.floor((az + dz) / G)), k2 = cell(Math.floor((ax + dx) / G), cy, Math.floor(az / G)), k3 = cell(Math.floor(ax / G), cy, Math.floor((az + dz) / G));
    for (const k of new Set([k0, k1, k2, k3])) for (const i of this.cells.get(k) ?? []) {
      const nx = t[i + 9]!, ny = t[i + 10]!, nz = t[i + 11]!, along = nx * dx + nz * dz; if (along >= 0) continue; const part = ((t[i]! - ax) * nx + (t[i + 1]! - y) * ny + (t[i + 2]! - az) * nz) / along; if (part < 0 || part > 1) continue;
      const x = ax + dx * part, z = az + dz * part; let is = true; for (let e = 0; e < 9 && is; e += 3) { const m = i + e, o = i + (e + 3) % 9, ux = t[o]! - t[m]!, uy = t[o + 1]! - t[m + 1]!, uz = t[o + 2]! - t[m + 2]!, wx = x - t[m]!, wy = y - t[m + 1]!, wz = z - t[m + 2]!; is = (uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz >= -1e-6; } if (is) return true;
    } return false;
  }
}
/** `held`: all that is solid already. `ways`: the middles of the main ways. Out come triangles, nine numbers each. All in the same metres. */
export function standing(drawn: Iterable<Drawn>, held: Iterable<Drawn>, ways: readonly Line[], told: Record<string, number> = {}): Float32Array {
  const solid = new Held(held), near = new Map<number, P[]>(), kept: number[] = [], say = (k: string, n = 1): void => { told[k] = (told[k] ?? 0) + n; };
  for (const w of ways) for (let i = 1; i < w.length; i++) { const a = w[i - 1]!, b = w[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / .25)); for (let k = 0; k <= n; k++) { const at = [0, 1, 2].map((q) => a[q]! + (b[q]! - a[q]!) * k / n) as unknown as P; put(at); const floor = Math.max(...solid.floors(at[0], at[2], at[1] - 4, at[1] + .5, true)); if (at[1] - floor > .05 && Number.isFinite(floor)) put([at[0], floor, at[2]]); } }
  function put(at: P): void { for (const c of new Set([-WAY, WAY].flatMap((dx) => [-WAY, WAY].map((dz) => flat(at[0] + dx, at[2] + dz))))) { const l = near.get(c); if (l) l.push(at); else near.set(c, [at]); } }
  // Whether somebody on the middle of a main way would touch it: by how near its closest point comes to them from their knees to their head. (A top counts from under their feet on: with the edge of one somebody hung on a stair. And between two of its points a way
  // is a straight line in the air, while the floor goes down in steps, so the floor under it counts as well)
  const blocks = (T: readonly [P, P, P], from = .05): boolean => {
    const at = (k: 0 | 2, f: (...v: number[]) => number): number => f(T[0][k], T[1][k], T[2][k]), low = Math.min(T[0][1], T[1][1], T[2][1]), high = Math.max(T[0][1], T[1][1], T[2][1]);
    for (let x = Math.floor((at(0, Math.min) - WAY) / G); x <= Math.floor((at(0, Math.max) + WAY) / G); x++) for (let z = Math.floor((at(2, Math.min) - WAY) / G); z <= Math.floor((at(2, Math.max) + WAY) / G); z++) for (const v of near.get(cell(x, 0, z)) ?? []) {
      if (high < v[1] + from || low > v[1] + TALL) continue; for (const up of [from, 0, .15, .3, .75, 1.2, TALL]) if (up >= from) if (nearest([v[0], v[1] + up, v[2]], T) < WAY) return true; } return false; };
  // What people climb onto or step into, a boat, a table, a crate: its top carries them too, if the next solid floor lies under it by more than a step's edge and less than a man's height. (Whole roofs and ledges are found in bare.ts)
  const tops: number[] = [], carries = (T: readonly P[]): boolean => [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]].some((w) => {
    const all = w[0]! + w[1]! + w[2]!, [x, y, z] = [0, 1, 2].map((q) => (T[0]![q]! * w[0]! + T[1]![q]! * w[1]! + T[2]![q]! * w[2]!) / all) as [number, number, number], under = solid.floors(x, z, y - TALL, y + .3, true); if (!under.length || Math.max(...under) > y - .3 || solid.floors(x, z, y + .3, y + TALL, false).length) return false;
    return true; });
  // (squares of ASIDE in which a main way runs, with those round them)
  const about = (v: number): number => Math.floor(v / ASIDE), beside = new Set<number>(); for (const w of ways) for (let i = 1; i < w.length; i++) { const a = w[i - 1]!, b = w[i]!, n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2)); for (let k = 0; k <= n; k++) { const [x, y, z] = [0, 1, 2].map((q) => about(a[q]! + (b[q]! - a[q]!) * k / n)) as [number, number, number]; for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) beside.add(cell(x + dx, y + dy, z + dz)); } }
  const isBeside = (v: P): boolean => { const x = about(v[0]), z = about(v[2]); return beside.has(cell(x, about(v[1]), z)); };
  // (a model's narrow faces are sorted out once and not for each of its copies)
  const broad = new WeakMap<object, number[]>(), broadOf = (pos: ArrayLike<number>, idx: ArrayLike<number>, big: number): number[] => {
    let l = broad.get(idx); if (l) return l; l = []; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [0, 1, 2].map((v) => corner(pos, idx[i + v]! * 3)) as [P, P, P], long = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])); if (Math.hypot(...cross(a, b, c)) * big >= NARROW * long) l.push(i); } broad.set(idx, l); return l; };
  const boxes = new WeakMap<object, Drawn | null>(), whole = (d: Drawn): Drawn => {
    if (!d.at) return d; let b = boxes.get(d.idx); if (b === undefined) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let n = 0; n < d.idx.length; n++) for (let k = 0; k < 3; k++) { const v = d.pos[d.idx[n]! * 3 + k]!; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); } b = boxOf(lo, hi); boxes.set(d.idx, b); }
    if (!b) return d; const M = d.at, s = [0, 1, 2].map((k) => (b.pos[21 + k]! - b.pos[k]!) * Math.hypot(M[k]!, M[4 + k]!, M[8 + k]!)), high = [0, 1, 2].reduce((h, k) => h + Math.abs(M[4 + k]!) * (b.pos[21 + k]! - b.pos[k]!), 0); return Math.min(...s) >= COMPACT[0] && Math.max(...s) <= COMPACT[1] && high <= COMPACT[2] ? { ...b, at: M } : d; };
  for (const d of drawn) { const { pos, idx, at: M } = whole(d); for (const i of broadOf(pos, idx, M ? Math.max(Math.hypot(M[0]!, M[4]!, M[8]!), Math.hypot(M[1]!, M[5]!, M[9]!), Math.hypot(M[2]!, M[6]!, M[10]!)) : 1)) {
    const T = [0, 1, 2].map((v) => corner(pos, idx[i + v]! * 3, M)) as [P, P, P], n = cross(...T), l = Math.hypot(...n); if (l < 1e-6 || Math.abs(n[1]) > l * .5 && n[1] < l * .64 || !(T.some(isBeside) || isBeside([0, 1, 2].map((q) => (T[0][q]! + T[1][q]! + T[2][q]!) / 3) as unknown as P))) continue; if (n[1] > 0 && n[1] >= l * .64) { if (carries(T) && !blocks(T, -.6)) for (const v of T) tops.push(...v); continue; } say('upright faces');
    // from one end to the other, as one walks along it: from which height to which it is there, and who can stand before it
    const level = Math.hypot(n[0], n[2]), nx = n[0] / level, nz = n[2] / level, along = T.map((v) => v[2] * nx - v[0] * nz), from = Math.min(...along), wide = Math.max(...along) - from, steps = Math.max(1, Math.ceil(wide / GRID)); let is = false;
    for (let k = 0; k < steps; k++) {
      const s = from + wide * (k + .5) / steps; let low: P | null = null, high: P | null = null;
      for (let e = 0; e < 3; e++) { const f = (e + 1) % 3, d = along[f]! - along[e]!, r = (s - along[e]!) / d; if (!(r >= 0 && r <= 1)) continue; const v = [0, 1, 2].map((q) => T[e]![q]! + (T[f]![q]! - T[e]![q]!) * r) as unknown as P; if (!low || v[1] < low[1]) low = v; if (!high || v[1] > high[1]) high = v; }
      if (!low || !high) continue; const put = (y: number): [number, number] => { const r = high![1] - low![1] < 1e-6 ? 0 : (y - low![1]) / (high![1] - low![1]); return [low![0] + (high![0] - low![0]) * r, low![2] + (high![2] - low![2]) * r]; };
      if (is) break;
      const [fx, fz] = put((low[1] + high[1]) / 2);
      for (const top of solid.floors(fx + nx * BEFORE, fz + nz * BEFORE, low[1] - CHEST, high[1] - KNEE, true)) {
        const y = Math.min(high[1], Math.max(low[1], top + .95)); if (y < top + KNEE || y > top + CHEST) continue; const [x, z] = put(y);
        if (solid.floors(x + nx * BEFORE, z + nz * BEFORE, top + .3, top + TALL, false).length || solid.stops(x + nx * BEFORE, y, z + nz * BEFORE, -nx * (BEFORE + BEHIND), -nz * (BEFORE + BEHIND))) continue; is = true; break;
      }
    }
    if (!is) continue; if (blocks(T)) say('on a main way'); else for (const v of T) kept.push(...v);
  } }
  // what hangs together, by corners within 10 cm: little things are left
  say('tops', tops.length / 9); for (const v of tops) kept.push(v);
  const n = kept.length / 9, root = Int32Array.from({ length: n }, (_, i) => i), of = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]!]!; return i; }, corners = new Map<string, number>(), area = new Float64Array(n), out: number[] = [];
  for (let i = 0; i < n * 3; i++) { const k = [0, 1, 2].map((v) => Math.round(kept[i * 3 + v]! * 10)).join(), f = corners.get(k); if (f === undefined) corners.set(k, Math.floor(i / 3)); else root[of(Math.floor(i / 3))] = of(f); }
  for (let i = 0; i < n; i++) area[of(i)]! += Math.hypot(...cross(corner(kept, i * 9), corner(kept, i * 9 + 3), corner(kept, i * 9 + 6))) / 2; for (let i = 0; i < n; i++) if (area[of(i)]! >= LEAST) for (let v = 0; v < 9; v++) out.push(kept[i * 9 + v]!);
  say('stop nobody yet', n); say('made solid', out.length / 9); return new Float32Array(out);
}
function cross(a: P, b: P, c: P): [number, number, number] { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const; return [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; }
/** Its triangles where it stands, nine numbers each */
export function facesOf({ pos, idx, at }: Drawn): Float32Array { const out = new Float32Array(idx.length * 3); for (let i = 0; i < idx.length; i++) out.set(corner(pos, idx[i]! * 3, at), i * 3); return out; }
/** its corners go through x first, then y, then z; each face looks out */
function boxOf(lo: readonly number[], hi: readonly number[]): Drawn { return { pos: Array.from({ length: 24 }, (_, i) => (Math.floor(i / 3) >> (i % 3) & 1 ? hi : lo)[i % 3]!), idx: [...SIDES] }; }

const SOFT = /^(solid |land|water|deep|city|mid|towers|front |flat front|moves )|\bfar\b/, HARD = /^(stuff|outer|paved|prop|pane|print|front|tower|rock|bars|lantern)$/;
/** All of a world that stands hard and drawn, and all that is solid in it: one group each, in the world's own metres */
export function shapes(world: Object3D, solidAsDrawn: RegExp): { drawn: Drawn[]; held: Drawn[] } {
  const drawn: Drawn[] = [], held: Drawn[] = [], put = new Matrix4(), one = new Matrix4(); world.updateMatrixWorld(true); const back = world.matrixWorld.clone().invert(), rows = (m: Matrix4): number[] => { const e = m.elements; return [0, 1, 2].flatMap((r) => [e[r]!, e[r + 4]!, e[r + 8]!, e[r + 12]!]); };
  for (const top of world.children) top.traverse((o) => {
    const mesh = o as Mesh, g = mesh.geometry as BufferGeometry | undefined; if (!mesh.isMesh || !g?.index) return; const is = top.name.startsWith('solid ') || solidAsDrawn.test(top.name), name = o.name || top.name; const skin = Array.isArray(mesh.material) ? '' : mesh.material.name;
    const list = is ? held : !SOFT.test(name) && HARD.test(skin) ? drawn : null; if (!list) return; const pos = g.getAttribute('position').array, idx = g.index.array; put.multiplyMatrices(back, o.matrixWorld);
    if (o instanceof InstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, one); list.push({ pos, idx, at: rows(one.premultiply(put)) }); } else list.push({ pos, idx, at: rows(put) });
  }); return { drawn, held };
}
/** m from a point to a triangle */
function nearest(p: P, [a, b, c]: readonly [P, P, P]): number {
  const sub = (u: P, v: P): P => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], dot = (u: P, v: P): number => u[0] * v[0] + u[1] * v[1] + u[2] * v[2], n = cross(a, b, c), l = Math.hypot(...n); let inside = true, least = Infinity;
  for (const [s, e] of [[a, b], [b, c], [c, a]] as const) { const u = sub(e, s), w = sub(p, s), t = Math.max(0, Math.min(1, dot(w, u) / (dot(u, u) || 1))); if (dot([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], n) < 0) inside = false; least = Math.min(least, Math.hypot(w[0] - u[0] * t, w[1] - u[1] * t, w[2] - u[2] * t)); }
  return inside && l > 0 ? Math.abs(dot(sub(p, a), n)) / l : least;
}
