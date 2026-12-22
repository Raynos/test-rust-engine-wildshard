// Turns what the room built into what the engine can carry. The room has one world and swaps its light as the player goes down; here the air,
// the sea, the Trench and the Dry Deep are four spaces, so every shape is cut at the still water and given to the space it lies in.
import { BufferAttribute, BufferGeometry, Mesh, Quaternion, Vector3, type Matrix4, type Material, type Texture } from 'three';
import { surface, type ScatterOptions, type Shader, type Space, type SurfaceMaterial } from '@engine2/sdk';
import { CEIL, SEA, type Place } from '../shaders/common.ts';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import * as sheets from '../shaders/water.ts';
import type { buildRoom } from './build-room.ts';
import { kitPlace, type Shore } from './pictures.ts';
import { TILE } from './room/render/tiles.ts';
import { HALF, inTrench, water } from './sea-mesh.ts';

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
const PLANTS: Record<string, { shader: 'built' | 'plant' | 'leaf'; set: Look; double: boolean }> = {
  solid: { shader: 'built', set: {}, double: false }, sway: { shader: 'plant', set: { sway: .012, rim: .5 }, double: true }, swayGrass: { shader: 'plant', set: { sway: .16, rim: .3 }, double: true }, swaySea: { shader: 'plant', set: { sway: .11, rim: .4 }, double: true },
  leaf: { shader: 'leaf', set: { wind: .002 }, double: true }, leafMid: { shader: 'leaf', set: { wind: .012 }, double: true }, leafLow: { shader: 'leaf', set: { wind: .03 }, double: true }, blade: { shader: 'plant', set: { wind: .16, wrap: -.6, rim: .2, dab: .9 }, double: true },
};
const TREES = /palm|tree|kelpTree|shroomTall|banana/i, ROCKS = /rock|coralBrain|crystal/i;

/** Rows made for one place, made to wear another's tiles. */
function retile(part: Soup, from: Place, to: Place): void { if (from === to) return; const W = part.width, o = 11; for (let i = 0; i < part.n; i++) { const t = part.data[i * W + o]; if (t) part.data[i * W + o] = worn(TILE[things.WORN[from][(t & 127) - 1]] + 1 + (t > 128 ? 128 : 0), to); } }

/** A shape of the room as loose rows for the shader that will draw it. */
function rowsOf(g: BufferGeometry, as: 'built' | 'plant' | 'leaf', p: Place, kitHigh: number): Soup {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, A = g.attributes.aTile, K = g.attributes.aKit, E = g.attributes.aNose, L = g.attributes.aLeaf, out = new Soup(as === 'built' ? BUILT : as === 'leaf' ? LEAF : PLACE);
  const from = Number.isFinite(g.drawRange.start) ? g.drawRange.start : 0, count = g.index ? g.index.count : P.count, to = Math.min(count, from + g.drawRange.count);
  for (let k = from; k < to; k++) {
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

export function convert(room: Room, spaces: Record<Where, Space>, make: Maker, shore: Shore, kitHigh: number, calm?: (x: number, z: number) => number): { report: Report; solids: Mesh[]; gull: Mesh } {
  const report: Report = {}, solids: Mesh[] = [], v = new Vector3(), q = new Quaternion(), s = new Vector3();
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); r.shapes++; r.copies += copies; r.stored += tris; r.placed += tris * copies; };
  const add = (what: string, where: Where, g: BufferGeometry, m: Material, solid = false): Mesh | null => { if (!g.index!.count) return null; const mesh = new Mesh(g, m); mesh.name = what; spaces[where].add(mesh); tell(`${what}, ${where}`, g.index!.count / 3, 1); if (solid) solids.push(mesh); return mesh; };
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
    for (const [w, part] of Object.entries(deal(all, lower)) as [Where, Soup][]) add('ground', w, part.geometry(), ground[w], true);
  }
  for (const o of room.terrain.roots.children as Mesh[]) if (o.geometry?.attributes.aRock) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, all = new Soup(PLACE);
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; all.row([P.getX(i), P.getY(i), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i)]); }
    add('roots', 'deep', all.inside().geometry(), make(land.roots));
  }

  // ---- what is built, and the stones laid by hand
  const built = (g: BufferGeometry, lower: boolean, what: string, look: Look): void => {
    // (a tile's number depends on the place, so each place reads the shape itself)
    const parts = deal(rowsOf(g, 'built', lower ? 'deep' : 'air', kitHigh), lower);
    for (const [w, part] of Object.entries(parts) as [Where, Soup][]) {
      retile(part, lower ? 'deep' : 'air', lit(w));
      add(what, w, part.geometry(), make(things.BUILT[lit(w)], {}, look), true);
    }
  };
  for (const site of room.sites) built(site.mesh.geometry, site.layer === 'lower', 'buildings and props', { side: 'double' });
  for (const o of room.cliffs.children as Mesh[]) if (o.geometry) built(o.geometry, false, 'cliff rocks', {});
  room.shore.traverse((o: any) => {
    if (!o.isMesh) return; if (o.material.type !== 'ShaderMaterial') return built(o.geometry, false, 'shore', {});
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
    const shader = how.shader === 'built' ? things.BUILT[p] : how.shader === 'plant' ? things.PLANT[p] : things.LEAF[p === 'deep' ? 'deep' : 'air'], mesh = new Mesh(g, make(shader, how.set, { ...(how.double ? { side: 'double' } : {}), ...(how.shader === 'leaf' ? { alpha: 'mask', cutoff: .5 } : {}) })); mesh.name = b.type;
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
    for (const [w, part] of Object.entries(through(all)) as [Where, Soup][]) if (part.n) { const g2 = part.geometry(), c = g2.attributes.color, rgba = new Float32Array(c.count * 4); for (let i = 0; i < c.count; i++) rgba.set([c.getX(i), c.getY(i), c.getZ(i), THICK[t.way]], i * 4); g2.setAttribute('color', new BufferAttribute(rgba, 4)); add(t.way < 0 ? 'falls' : t.way > 1 ? 'hot air' : 'risers', w, g2, make(sheets.column, {}, { alpha: 'blend', side: 'double', fog: false })); }
  }
  { const g = room.ways.seam.toNonIndexed(), P = g.attributes.position, U = g.attributes.uv, E = g.attributes.aEnd, all = new Soup([...PLACE, ['uv', 2], ['aEnd', 1]]);
    for (let i = 0; i < P.count; i++) all.row([P.getX(i), P.getY(i), P.getZ(i), 0, 1, 0, 1, 1, 1, U.getX(i), U.getY(i), E.getX(i)]);
    add('molten seam', 'air', all.inside().geometry(), make(sheets.seam, {}, { alpha: 'blend', side: 'double' })); }
  for (const g of room.ways.timber) for (const [w, part] of Object.entries(through(rowsOf(g, 'built', 'air', kitHigh))) as [Where, Soup][]) if (part.n) { retile(part, 'air', lit(w)); add('lifts and lines', w, part.geometry(), make(things.BUILT[lit(w)], {}, { side: 'double' })); }

  // ---- the water. (Only the sea from above is seen through. The other sheets must be solid, or they would be drawn over what stands before them;
  // they should throw no shade, which the pack can't say yet: README.md, "What it needs".)
  const w = water(room.world, shore, calm);
  add('sea', 'air', w.above, make(sheets.sea, {}, { alpha: 'blend' })); add('sea from below', 'sea', w.below, make(sheets.under));
  add('open sea floor', 'sea', w.floor, make(sheets.abyss)); add('ceiling of the Deep', 'deep', w.ceiling, make(sheets.ceiling));
  const gull = new Mesh(rowsOf(room.ways.gull, 'built', 'air', kitHigh).geometry(), make(things.BUILT.air, {}, { side: 'double' })); gull.name = 'the Grinning Gull'; tell('the pirate ship', gull.geometry.index!.count / 3, 1);
  return { report, solids, gull };
}
