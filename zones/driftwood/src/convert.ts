// Turns what the room built into what the engine can carry. The room has one world and swaps its light as the player goes down; here the air,
// the sea, the Trench and the Dry Deep are four spaces, so every shape is cut at the still water and given to the space it lies in.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix3, Mesh, Quaternion, Vector3, Matrix4, type Material, type Object3D, type Texture } from 'three';
import { shareRepeats, surface, throwsShade, type ScatterOptions, type Shader, type Space, type SurfaceMaterial } from '@engine2/sdk';
import { CEIL, SEA, type Place } from '../shaders/common.ts';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import * as sheets from '../shaders/water.ts';
import type { buildRoom } from './build-room.ts';
import { kitPlace, type Shore } from './pictures.ts';
import { TILE } from './room/render/tiles.ts';
import { floor } from './causeway.ts';
import { edges } from './edge.ts';
import { HALF, inTrench, water } from './sea-mesh.ts';
import { flat } from './ways.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
export type Where = 'air' | 'sea' | 'trench' | 'deep';
export interface Report { [what: string]: { shapes: number; copies: number; stored: number; placed: number } }
const lit = (w: Where): Place => (w === 'trench' ? 'sea' : w);
const whereOf = (x: number, y: number, z: number): Where => (y > SEA ? 'air' : y > CEIL ? 'sea' : inTrench(x, z) ? 'trench' : 'deep');

/** Loose triangles: rows of numbers, place and normal first. Cut to the zone and at a height, then joined where corners are the same. */
export class Soup {
  data = new Float32Array(1 << 14); n = 0; readonly parts: readonly (readonly [string, number])[]; readonly width: number;
  constructor(parts: readonly (readonly [string, number])[]) { this.parts = parts; this.width = parts.reduce((s, p) => s + p[1], 0); }
  row(r: ArrayLike<number>): void { const o = this.n * this.width; if (o + this.width > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; } this.data.set(r, o); this.n++; }
  /** Keeps what lies on one side of a level plane; with `other`, the rest goes there. */
  cut(axis: 0 | 1 | 2, at: number, side: 1 | -1, other?: Soup): this {
    const W = this.width, old = this.data, count = this.n, r = (i: number): Float32Array => old.subarray(i * W, i * W + W), cross = new Float32Array(W);
    this.data = new Float32Array(old.length); this.n = 0;
    const lay = (to: Soup, poly: ArrayLike<number>[]): void => { for (let k = 2; k < poly.length; k++) { to.row(poly[0]); to.row(poly[k - 1]); to.row(poly[k]); } };
    for (let t = 0; t < count; t += 3) {
      const c = [r(t), r(t + 1), r(t + 2)], d = c.map((v) => (v[axis] - at) * side);
      if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) { for (const v of c) this.row(v); continue; }
      if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) { if (other) for (const v of c) other.row(v); continue; }
      const mine: ArrayLike<number>[] = [], rest: ArrayLike<number>[] = [];
      for (let k = 0; k < 3; k++) {
        const a = c[k], b = c[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3]; if (da >= 0) mine.push(a); if (da <= 0) rest.push(a);
        if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
          // (worked out the same way from both sides of an edge, so no crack opens)
          const [p, q, s] = da > 0 ? [a, b, da / (da - db)] : [b, a, db / (db - da)]; for (let e = 0; e < W; e++) cross[e] = p[e] * (1 - s) + q[e] * s; cross[axis] = at; const m = cross.slice(); mine.push(m); rest.push(m);
        }
      }
      lay(this, mine); if (other) lay(other, rest);
    }
    return this;
  }
  /** The same triangles again, facing the other way: for a sheet seen from both sides among things that aren't. */
  backs(): this { const n = this.n, W = this.width; for (let t = 0; t < n; t += 3) for (const k of [0, 2, 1]) this.row(this.data.slice((t + k) * W, (t + k + 1) * W)); return this; }
  inside(): this { return this.cut(0, HALF, -1).cut(0, -HALF, 1).cut(2, HALF, -1).cut(2, -HALF, 1); }
  geometry(): BufferGeometry {
    const W = this.width, size = 1 << Math.ceil(Math.log2(Math.max(16, this.n * 2))), heads = new Int32Array(size).fill(-1), rows: number[] = [], index = new Uint32Array(this.n), bits = new Uint32Array(this.data.buffer, this.data.byteOffset, this.n * W); let used = 0;
    for (let i = 0; i < this.n; i++) {
      let h = 2166136261; for (let k = 0; k < W; k++) h = Math.imul(h ^ bits[i * W + k], 16777619); h ^= h >>> 15; let s = h & (size - 1);
      for (;;) { const e = heads[s]; if (e < 0) { heads[s] = used; rows.push(i); index[i] = used++; break; } const o = rows[e] * W; let same = true; for (let k = 0; k < W; k++) if (bits[o + k] !== bits[i * W + k]) { same = false; break; } if (same) { index[i] = e; break; } s = (s + 1) & (size - 1); }
    }
    const keep: number[] = []; for (let t = 0; t < this.n; t += 3) if (index[t] !== index[t + 1] && index[t + 1] !== index[t + 2] && index[t] !== index[t + 2]) keep.push(index[t], index[t + 1], index[t + 2]);
    const g = new BufferGeometry(); let at = 0;
    for (const [name, wide] of this.parts) { const d = new Float32Array(used * wide); for (let i = 0; i < used; i++) for (let k = 0; k < wide; k++) d[i * wide + k] = this.data[rows[i] * W + at + k]; g.setAttribute(name, new BufferAttribute(d, wide)); at += wide; }
    g.setIndex(new BufferAttribute(Uint32Array.from(keep), 1)); return g;
  }
}
const PLACE = [['position', 3], ['normal', 3], ['color', 3]] as const;
const GROUND = [...PLACE, ['aRock', 4]] as const, BUILT = [...PLACE, ['uv', 2], ['aTile', 1], ['aNose', 1], ['aHas', 1]] as const, LEAF = [...PLACE, ['uv', 2], ['aReach', 2], ['aTile', 1]] as const;
/** For each place, the number a tile of the room has among the tiles its shader holds. */
const SLOT = Object.fromEntries((['air', 'sea', 'deep'] as const).map((p) => [p, Object.keys(TILE).map((name) => things.WORN[p].indexOf(name as never) + 1)])) as Record<Place, number[]>;
export const missing = new Map<string, number>();
const worn = (tile: number, p: Place): number => { if (!tile) return 0; const turned = tile > 128, t = SLOT[p][(tile & 127) - 1]; if (!t) { const k = `${Object.keys(TILE)[(tile & 127) - 1]} in ${p}`; missing.set(k, (missing.get(k) ?? 0) + 1); return 0; } return t + (turned ? 128 : 0); };

type Look = Record<string, any>;
export type Maker = (s: Shader, settings?: Look, look?: Look) => SurfaceMaterial;
/** One material for each shader with the same settings, its pictures filled in by name. */
export function maker(T: Record<string, Texture>): Maker {
  const made = new Map<string, SurfaceMaterial>();
  return (s, settings = {}, look = {}) => {
    const key = `${s.module.name} ${JSON.stringify(settings, (_k, v) => (v?.isTexture ? v.uuid : v))} ${JSON.stringify(look)}`; let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in T && !(t in settings)).map((t) => [t, T[t]])), ...settings } as any, look as any)));
    return m;
  };
}
/** What each kind of scattered plant is drawn with (the room: scatter.ts, its materials). */
const PLANTS: Record<string, { shader: 'built' | 'plant' | 'leaf'; set: Look }> = {
  solid: { shader: 'built', set: {} }, sway: { shader: 'plant', set: { sway: .012, rim: .5 } }, swayGrass: { shader: 'plant', set: { sway: .16, rim: .3 } }, swaySea: { shader: 'plant', set: { sway: .11, rim: .4 } },
  leaf: { shader: 'leaf', set: { wind: .002 } }, leafMid: { shader: 'leaf', set: { wind: .012 } }, leafLow: { shader: 'leaf', set: { wind: .03 } }, blade: { shader: 'plant', set: { wind: .16, wrap: -.6, rim: .2, dab: .9 } },
};
/** What is built or grows is drawn from both sides: with one state for all of it, the engine needs fewer groups of shaders. */
const BOTH: Look = { side: 'double' };
const TREES = /palm|tree|kelpTree|shroomTall|banana/i, ROCKS = /rock|coralBrain|crystal/i;

/** Rows made for one place, made to wear another's tiles. */
function retile(part: Soup, from: Place, to: Place): void { if (from === to) return; const W = part.width, o = 11; for (let i = 0; i < part.n; i++) { const t = part.data[i * W + o]; if (t) part.data[i * W + o] = worn(TILE[things.WORN[from][(t & 127) - 1]] + 1 + (t > 128 ? 128 : 0), to); } }

/** A shape of the room as loose rows for the shader that will draw it. */
function rowsOf(g: BufferGeometry, as: 'built' | 'plant' | 'leaf', p: Place, kitHigh: number, only?: { from: number; to: number }, without: readonly (readonly [number, number])[] = []): Soup {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, A = g.attributes.aTile, K = g.attributes.aKit, E = g.attributes.aNose, L = g.attributes.aLeaf, out = new Soup(as === 'built' ? BUILT : as === 'leaf' ? LEAF : PLACE);
  const count = g.index ? g.index.count : P.count, from = only?.from ?? (Number.isFinite(g.drawRange.start) ? g.drawRange.start : 0), to = only?.to ?? Math.min(count, from + g.drawRange.count), skip = [...without].sort((a, b) => a[0] - b[0]); let next = 0;
  for (let k = from; k < to; k++) {
    while (next < skip.length && k >= skip[next][0]) k = skip[next++][1]; if (k >= to) break;
    const i = g.index ? g.index.getX(k) : k, l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1, n = [N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l], pos = [P.getX(i), P.getY(i), P.getZ(i)], col = C ? [C.getX(i), C.getY(i), C.getZ(i)] : [1, 1, 1];
    if (as === 'plant') { out.row([...pos, ...n, ...col]); continue; }
    if (as === 'built') { const has = K ? K.getZ(i) : 0; out.row([...pos, ...n, ...col, ...(has > .5 ? kitPlace(K.getX(i), K.getY(i), Math.floor(has - .5), kitHigh) : [0, 0]), worn(A ? A.getX(i) : 0, p), E ? E.getX(i) : 0, has > .5 ? 1 : 0]); continue; }
    const rx = L ? L.getX(i) : 0, ry = L ? L.getY(i) : 0, u = L ? L.getZ(i) : -1, v = L ? L.getW(i) : 0;
    // a card's corners share its middle; they are laid flat on the crown, as the shader expects to find them
    if (rx || ry) { const s = Math.hypot(n[2] + 1e-4, n[0]), sx = (n[2] + 1e-4) / s, sz = -n[0] / s, up = [n[1] * sz, n[2] * sx - n[0] * sz, -n[1] * sx]; pos[0] += sx * rx + up[0] * ry; pos[1] += up[1] * ry; pos[2] += sz * rx + up[2] * ry; }
    out.row([...pos, ...n, ...col, u, v, rx, ry, u < 0 && A && A.getX(i) ? 1 : 0]);
  }
  return out;
}

/** A boat or a beast to ride, as one shape that looks to -z. The room's look to +z. */
export function craft(root: Object3D, make: Maker, kitHigh: number, name: string): Group {
  const all = new Soup(BUILT), turn = new Matrix4().makeRotationY(Math.PI);
  for (const { shape, at } of flat(root)) { const part = rowsOf(shape.clone().applyMatrix4(turn.clone().multiply(at)), 'built', 'air', kitHigh); for (let i = 0; i < part.n; i++) all.row(part.data.slice(i * part.width, (i + 1) * part.width)); }
  const out = new Group(), mesh = new Mesh(all.geometry(), make(things.BUILT.air, {}, BOTH)); mesh.name = name; out.add(mesh); return out;
}

export function convert(room: Room, spaces: Record<Where, Space>, make: Maker, shore: Shore, kitHigh: number, calm?: (x: number, z: number) => number): { report: Report; solids: Object3D[]; gull: Mesh } {
  const report: Report = {}, solids: Object3D[] = [], v = new Vector3(), q = new Quaternion(), s = new Vector3();
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); r.shapes++; r.copies += copies; r.stored += tris; r.placed += tris * copies; };
  const add = (what: string, where: Where, g: BufferGeometry, m: Material, solid = false): Mesh | null => { if (!g.index!.count) return null; const mesh = new Mesh(g, m); mesh.name = what; spaces[where].add(mesh); tell(`${what}, ${where}`, g.index!.count / 3, 1); if (solid) solids.push(mesh); if (/^(roots|sea from below|open sea floor|ceiling)/.test(what)) throwsShade(mesh, false); return mesh; };
  /** Deals out loose triangles to the places they lie in, cut at the still water. */
  const deal = (from: Soup, lower: boolean): Partial<Record<Where, Soup>> => {
    from.inside(); const out: Partial<Record<Where, Soup>> = {}, W = from.width, of = (w: Where): Soup => (out[w] ??= new Soup(from.parts)), low = new Soup(from.parts);
    if (!lower) { from.cut(1, SEA, 1, low); out.air = from; } else low.data = from.data, low.n = from.n;
    for (let t = 0; t < low.n; t += 3) { const o = t * W, d = low.data, x = (d[o] + d[o + W] + d[o + 2 * W]) / 3, y = (d[o + 1] + d[o + W + 1] + d[o + 2 * W + 1]) / 3, z = (d[o + 2] + d[o + W + 2] + d[o + 2 * W + 2]) / 3, to = of(lower && y > CEIL ? 'sea' : lower ? whereOf(x, y, z) : inTrench(x, z) && y < CEIL ? 'trench' : 'sea'); for (let k = 0; k < 3; k++) to.row(d.subarray(o + k * W, o + k * W + W)); }
    return out;
  };

  // ---- the ground: islands and the sea's bed, the Deep's floor, and the roots that hang over it
  const ground: Record<Where, SurfaceMaterial> = { air: make(land.land), sea: make(land.bed), trench: make(land.bed), deep: make(land.floor) };
  for (const [group, lower] of [[room.terrain.upper, false], [room.terrain.lower, true]] as const) for (const o of group.children as Mesh[]) {
    const g = o.geometry; if (!g?.attributes.aRock) continue; const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, R = g.attributes.aRock, all = new Soup(GROUND);
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; all.row([P.getX(i), P.getY(i), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i), R.getX(i), R.getY(i), R.getZ(i), R.getW(i)]); }
    // (the travel version's new banks fall steeply under water: there they are the reef's stone, not sand)
    if (room.causeway && !lower) for (let i = 0; i < all.n; i++) { const o = i * all.width, d = all.data, k = Math.min(1, Math.max(0, (.8 - d[o + 4]) / .15)) * Math.min(1, Math.max(0, (SEA - 3 - d[o + 1]) / 4)); if (k > d[o + 12]) { d[o + 9] = .3; d[o + 10] = .23; d[o + 11] = .2; d[o + 12] = 2 * k; } }
    for (const [w, part] of Object.entries(deal(all, lower)) as [Where, Soup][]) add('ground', w, part.geometry(), ground[w], true);
  }
  for (const o of room.terrain.roots.children as Mesh[]) if (o.geometry?.attributes.aRock) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, all = new Soup(PLACE);
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; all.row([P.getX(i), P.getY(i), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i)]); }
    add('roots', 'deep', all.inside().geometry(), make(land.roots));
  }

  if (room.causeway) {
    const outer = new Soup(GROUND), inner = new Soup(GROUND); edges(room.world.terrain, (r) => outer.row(r), (r) => inner.row(r));
    add('edge of the zone', 'air', outer.geometry(), ground.air, true); add('edge of the zone', 'deep', inner.geometry(), ground.deep, true);
    for (const l of room.causeway.lengths) { const g = rowsOf(l.shape, 'built', 'air', kitHigh).geometry(), many = new InstancedMesh(g, make(things.BUILT.air, {}, BOTH), l.at.length); many.name = 'boardwalk'; l.at.forEach((m, i) => many.setMatrixAt(i, m)); spaces.air.add(many); const under = new InstancedMesh(floor(), many.material, l.at.length); l.at.forEach((m, i) => under.setMatrixAt(i, m)); under.name = 'boardwalk floor'; under.visible = false; spaces.air.add(under); solids.push(under); tell('boardwalk', g.index!.count / 3, l.at.length); }
  }

  // ---- the kit's props. One that stands in several places is stored once and leaves the shapes it was built into; one that a level of water or
  // the zone's edge cuts through stays there, and so does one too small to be worth a copy of its own
  const props = new Map<string, { shape: BufferGeometry; lower: boolean; at: { m: Matrix4; from: number; to: number; of: BufferGeometry; where: Where }[] }>(), gone = new Map<BufferGeometry, [number, number][]>();
  for (const [g, lower] of [...room.sites.map((s) => [s.mesh.geometry, s.layer === 'lower'] as const), [room.ways.timber, false] as const]) for (const r of (g.userData.kit ?? []) as { name: string; tint?: number; m: Matrix4; from: number; to: number }[]) {
    const P = g.attributes.position, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = r.from; i < r.to; i++) { const q = [P.getX(i), P.getY(i), P.getZ(i)]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
    if (r.to - r.from < 48 * 3 || lo[0] < -HALF || lo[2] < -HALF || hi[0] > HALF || hi[2] > HALF || [SEA, CEIL].some((y) => lo[1] < y && hi[1] > y)) continue;
    const where = whereOf((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2), key = `${r.name} ${r.tint ?? ''} ${lit(where)} ${lower}`; let p = props.get(key); if (!p) props.set(key, (p = { shape: g, lower, at: [] })); p.at.push({ m: r.m, from: r.from, to: r.to, of: g, where });
  }
  for (const [key, p] of props) {
    if (p.at.length < 2) continue; const w = lit(p.at[0].where), rows = rowsOf(p.at[0].of, 'built', p.lower ? 'deep' : 'air', kitHigh, p.at[0]), back = p.at[0].m.clone().invert(), W = rows.width, turn = new Matrix3().getNormalMatrix(back);
    for (let i = 0; i < rows.n; i++) { v.fromArray(rows.data, i * W).applyMatrix4(back).toArray(rows.data, i * W); v.fromArray(rows.data, i * W + 3).applyMatrix3(turn).normalize().toArray(rows.data, i * W + 3); }
    if (back.determinant() < 0) for (let t = 0; t < rows.n; t += 3) { const a = rows.data.slice((t + 1) * W, (t + 2) * W); rows.data.copyWithin((t + 1) * W, (t + 2) * W, (t + 3) * W); rows.data.set(a, (t + 2) * W); }
    retile(rows, p.lower ? 'deep' : 'air', w); const g = rows.geometry(), look = make(things.BUILT[w], {}, BOTH), by = new Map<Where, Matrix4[]>();
    for (const c of p.at) { let l = by.get(c.where); if (!l) by.set(c.where, (l = [])); l.push(c.m); let cut = gone.get(c.of); if (!cut) gone.set(c.of, (cut = [])); cut.push([c.from, c.to]); }
    for (const [where, list] of by) { const many = new InstancedMesh(g, look, list.length); many.name = `kit/${key.split(' ')[0]}`; list.forEach((m, i) => many.setMatrixAt(i, m)); spaces[where].add(many); solids.push(many); tell(`props of the kit, ${where}`, g.index!.count / 3, list.length); }
  }

  // ---- what is built, and the stones laid by hand
  const built = (g: BufferGeometry, lower: boolean, what: string): void => {
    // (a tile's number depends on the place, so each place reads the shape itself)
    const parts = deal(rowsOf(g, 'built', lower ? 'deep' : 'air', kitHigh, undefined, gone.get(g)), lower);
    for (const [w, part] of Object.entries(parts) as [Where, Soup][]) {
      retile(part, lower ? 'deep' : 'air', lit(w));
      add(what, w, part.geometry(), make(things.BUILT[lit(w)], {}, BOTH), true);
    }
  };
  for (const site of room.sites) built(site.mesh.geometry, site.layer === 'lower', 'buildings and props');
  for (const o of room.cliffs.children as Mesh[]) if (o.geometry) built(o.geometry, false, 'cliff rocks');
  room.shore.traverse((o: any) => {
    if (!o.isMesh) return; if (o.material.type !== 'ShaderMaterial') return built(o.geometry, false, 'shore');
    const { air } = deal(rowsOf(o.geometry, 'plant', 'air', kitHigh), false); if (air) add('prints in the sand', 'air', air.geometry(), make(things.print, {}, { alpha: 'blend', fog: false }));
  });

  // ---- what the room sows: each shape once, its copies by the space they stand in
  const bins = new Map<string, { type: string; variant: number; where: Where; at: { m: Matrix4; c: { r: number; g: number; b: number } }[] }>();
  for (const L of room.scatter.lists.values()) L.m.forEach((m, i) => {
    const x = m.elements[12], y = m.elements[13], z = m.elements[14]; if (Math.abs(x) > HALF || Math.abs(z) > HALF) return;
    const where: Where = L.layer === 'upper' ? (y > SEA - .3 ? 'air' : y < CEIL && inTrench(x, z) ? 'trench' : 'sea') : L.layer === 'root' ? 'deep' : y > CEIL ? 'sea' : whereOf(x, y, z), key = `${L.type} ${L.variant} ${where}`; let b = bins.get(key);
    if (!b) bins.set(key, (b = { type: L.type, variant: L.variant, where, at: [] })); b.at.push({ m, c: L.c[i] ?? { r: 1, g: 1, b: 1 } });
  });
  const shapes = new Map<string, BufferGeometry>();
  for (const b of bins.values()) {
    const td = room.scatter.types[b.type], how = PLANTS[td.mat], p = lit(b.where), id = `${b.type} ${b.variant} ${how.shader === 'built' ? p : ''}`; let g = shapes.get(id);
    if (!g) shapes.set(id, (g = rowsOf(td.geos[b.variant], how.shader, p, kitHigh).geometry()));
    const shader = how.shader === 'built' ? things.BUILT[p] : how.shader === 'plant' ? things.PLANT[p] : things.LEAF[p === 'deep' ? 'deep' : 'air'], mesh = new Mesh(g, make(shader, how.set, { ...BOTH, ...(how.shader === 'leaf' ? { alpha: 'mask', cutoff: .5 } : {}) })); mesh.name = b.type;
    const options: ScatterOptions = TREES.test(b.type) ? { kind: 'tree' } : ROCKS.test(b.type) ? { kind: 'rock' } : how.shader === 'built' ? {} : { kind: 'plant' };
    spaces[b.where].scatter(b.type, mesh, b.at.length, (at, i) => {
      b.at[i].m.decompose(v, q, s); at.position.copy(v); at.quaternion.copy(q); at.scale.copy(s); const c = b.at[i].c; at.tint.setRGB(c.r, c.g, c.b); at.alpha = how.shader === 'leaf' ? s.x : how.shader === 'plant' ? s.x / s.y : 1;
    }, options);
    tell(`${how.shader === 'built' ? 'stones and coral' : how.shader === 'leaf' ? 'trees and bushes' : 'grass and weeds'}, ${b.where}`, g.index!.count / 3, b.at.length);
  }

  // ---- what the game hangs in the world: falls, risers, hot air, the seam, lifts and lines
  const TUBE = [...PLACE, ['uv', 2], ['aLong', 1], ['aWay', 1]] as const, HUE = { '-1': [.0782, .5776, .8714], 1: [.2122, 1, .8714], 2: [1, .1946, .0232] } as Record<string, number[]>, THICK = { '-1': .95, 1: .5, 2: .42 } as Record<string, number>;
  /** Cuts at both levels of water, for what reaches through them. */
  const through = (all: Soup): Partial<Record<Where, Soup>> => { all.inside(); const low = new Soup(all.parts), deep = new Soup(all.parts); all.cut(1, SEA, 1, low); low.cut(1, CEIL, 1, deep); const out: Partial<Record<Where, Soup>> = { air: all, sea: low };
    for (let t = 0; t < deep.n; t += 3) { const W = deep.width, o = t * W, d = deep.data, to = (out[inTrench(d[o], d[o + 2]) ? 'trench' : 'deep'] ??= new Soup(all.parts)); for (let k = 0; k < 3; k++) to.row(d.subarray(o + k * W, o + k * W + W)); } return out; };
  for (const t of room.ways.tubes) {
    const g = t.shape.index ? t.shape.toNonIndexed() : t.shape, P = g.attributes.position, U = g.attributes.uv, all = new Soup(TUBE);
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(P.getX(i), P.getZ(i)) || 1; all.row([P.getX(i) + t.at.x, P.getY(i) + t.at.y, P.getZ(i) + t.at.z, P.getX(i) / l, 0, P.getZ(i) / l, ...HUE[t.way], U.getX(i), U.getY(i), t.long, t.way]); }
    all.backs(); for (const [w, part] of Object.entries(through(all)) as [Where, Soup][]) if (part.n) { const g2 = part.geometry(), c = g2.attributes.color, rgba = new Float32Array(c.count * 4); for (let i = 0; i < c.count; i++) rgba.set([c.getX(i), c.getY(i), c.getZ(i), THICK[t.way]], i * 4); g2.setAttribute('color', new BufferAttribute(rgba, 4)); add(t.way < 0 ? 'falls' : t.way > 1 ? 'hot air' : 'risers', w, g2, make(sheets.column, {}, { alpha: 'blend', fog: false })); }
  }
  { const g = room.ways.seam.toNonIndexed(), P = g.attributes.position, U = g.attributes.uv, E = g.attributes.aEnd, all = new Soup([...PLACE, ['uv', 2], ['aEnd', 1]]);
    for (let i = 0; i < P.count; i++) all.row([P.getX(i), P.getY(i), P.getZ(i), 0, 1, 0, 1, 1, 1, U.getX(i), U.getY(i), E.getX(i)]);
    all.backs(); add('molten seam', 'air', all.inside().geometry(), make(sheets.seam, {}, { alpha: 'blend' })); }
  for (const [w, part] of Object.entries(through(rowsOf(room.ways.timber, 'built', 'air', kitHigh, undefined, gone.get(room.ways.timber)))) as [Where, Soup][]) if (part.n) { retile(part, 'air', lit(w)); add('lifts and lines', w, part.geometry(), make(things.BUILT[lit(w)], {}, BOTH)); }

  // ---- the water. (Only the sea from above is seen through. The other sheets must be solid, or they would be drawn over what stands before them;
  // they and the roots throw no shade, as in the room: the light of the Deep comes through them.)
  const w = water(room.world, shore, calm);
  add('sea', 'air', w.above, make(sheets.sea, {}, { alpha: 'blend' })); add('sea from below', 'sea', w.below, make(sheets.under));
  add('open sea floor', 'sea', w.floor, make(sheets.abyss)); add('ceiling of the Deep', 'deep', w.ceiling, make(sheets.ceiling));
  const gull = new Mesh(rowsOf(room.ways.gull, 'built', 'air', kitHigh).geometry(), make(things.BUILT.air, {}, BOTH)); gull.name = 'the Grinning Gull'; tell('the pirate ship', gull.geometry.index!.count / 3, 1);
  // what the code built plank by plank, and the parts inside a prop: whole things that stand in three places or more are stored once
  // (the cliffs' kit rocks throw no shade in the room either: the land behind them does)
  for (const [where, s] of Object.entries(spaces)) for (const [name, which] of [['built', /^(buildings|shore|lifts)/], ['cliffs', /^cliff/]] as const) {
    const own = new Group(); own.name = name; if (name === 'cliffs') throwsShade(own, false); for (const o of [...s.scene.children]) if (which.test(o.name)) { own.add(o); const i = solids.indexOf(o as Mesh); if (i >= 0) solids.splice(i, 1); }
    s.add(own); solids.push(own); const found = shareRepeats(own, { least: 150 }); if (found.things) report[`${name}, shared again, ${where}`] = { shapes: found.things, copies: found.copies, stored: found.after - found.before, placed: 0 };
  }
  return { report, solids, gull };
}
