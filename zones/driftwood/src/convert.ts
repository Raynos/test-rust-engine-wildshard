// Turns what the room built into what the engine can carry. The room has one world and swaps its light as the player goes down; here the air,
// the sea, the Trench and the Dry Deep are four spaces, so every shape is cut at the still water and given to the space it lies in.
import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix3, Mesh, Quaternion, Vector3, Matrix4, type Material, type Object3D, type Texture } from 'three';
import { CELL, ISLES } from './room/world/layout.ts';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { castsShadow, leaves, far, keepShade, shareRepeats, solid, strands, surface, throwsShade, type Leaving, type ScatterOptions, type Shader, type Space, type SurfaceMaterial } from '@engine2/sdk';
import { CEIL, SEA, TRENCH, type Place } from '../shaders/common.ts';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import { SKIN, fringe } from '../shaders/stone.ts';
import * as sheets from '../shaders/water.ts';
import { STONE } from './room/render/cliffDraw.ts';
import type { buildRoom } from './build-room.ts';
import { kitPlace, type Shore } from './pictures.ts';
import { noiseTex } from './room/render/noiseTex.ts';
import { TILE } from './room/render/tiles.ts';
import { beachOf, outside } from './beach.ts';
import { sides } from './edge.ts';
import { hem } from './hem.ts';
import { apart, tiles, trunkAndCrown, roundOwn } from './small.ts';
import { large, shadeEdges } from './shade-edges.ts';
import { floorsOf } from './under-floors.ts';
import { HALF, inTrench, water } from './sea-mesh.ts';
import { sharePieces } from './copies.ts';
import { fewer, joinCorners, lighter } from './corners.ts';
import { slim } from './slim.ts';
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
const GROUND = [...PLACE, ['aRock', 4]] as const, ROCK = [...PLACE, ['aRk', 3]] as const, BUILT = [...PLACE, ['uv', 2], ['aTile', 1], ['aNose', 1], ['aHas', 1]] as const, LEAF = [...PLACE, ['uv', 2], ['aReach', 2], ['aTile', 1]] as const;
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
  solid: { shader: 'built', set: {} }, sway: { shader: 'plant', set: { sway: .012, rim: .5 } }, swayGrass: { shader: 'plant', set: { sway: .16, rim: .3 } }, swaySea: { shader: 'plant', set: { sway: .11, rim: .4 } }, swayKelp: { shader: 'plant', set: { sway: .09, rim: .4 } },
  leaf: { shader: 'leaf', set: { wind: .002 } }, leafMid: { shader: 'leaf', set: { wind: .012 } }, leafLow: { shader: 'leaf', set: { wind: .03 } }, blade: { shader: 'plant', set: { wind: .16, wrap: -.6, rim: .2, dab: .9 } },
};
/** Prints in the sand have faded out by 110 m (shaders/things.ts), and have to leave soon after: far out the engine draws the cook's paint, which knows nothing of that.
 * The engine measures to the middle of each thing, so they lie in blocks this many metres across: as one thing they were gone wherever the zone's middle was far.
 * They start to shrink once a block's nearest print, up to 11.3 m before its middle, has faded. */
const PRINTS: Leaving = { gone: 153, thin: 122 }, PRINTS_ACROSS = 16;
/** What is built or grows is drawn from both sides: with one state for all of it, the engine needs fewer groups of shaders. */
const BOTH: Look = { side: 'double' };
/** The boulders on the shores keep their own shader in Low too, since one arrives beside them. All that makes them stone, its cracks and layers, is in
 * their pictures: painted on their few points they are smooth lumps of one colour. (The cliffs look much the same either way and cost 2.4 % more pages.) */
const STONY: Look = { ...BOTH, painted: false };
/** The room stops drawing what is small between 60 and 320 m away, and the grid leaves it out from 500 m: what the room draws no further than this, and stones and props with a smaller radius than this. */
const NEAR = 340, SMALL = 1.4;
/** The radius of a shape's largest copy. */
const reach = (g: BufferGeometry, list: readonly Matrix4[]): number => { g.computeBoundingSphere(); return g.boundingSphere!.radius * list.reduce((most, m) => Math.max(most, m.getMaxScaleOnAxis()), 0); };
/** Water this deep is closed to who looks from above (shaders/water.ts), so what lies deeper is nothing to see from afar. */
const CLOSED = SEA - 16, OVER = 2;
/** Where the engine measures from to what is hidden in each place. From the middle nobody inside is ever 470 m away, so nothing goes while they look. */
const MIDST: Record<Exclude<Where, 'air'>, [number, number, number]> = { sea: [0, -40, 0], trench: [TRENCH.x, -160, TRENCH.z], deep: [0, -165, 0] };
/** Palms are a few pixels tall by the time they go, and the ground takes on their colour. */
const PALMS = { thin: 1500, gone: 4000 };
/** The walls under the road round the zone. On its last stretch what leaves shrinks towards its middle, so a wall 500 m long hangs below the road with a gap
 * over it. Left to its size that began 314 m from its middle, and from its corner to its middle it's 280 m already. */
const WALLS = { thin: 1600, gone: 2000 };
/** The hot air over the peak's vents is gone when the seam's simple bed is all there is of the fire. */
const AIR = { thin: 300, gone: 500 };
/** The molten seam's colour from afar: fire and dark crust together. */
const EMBER = [1.25, .8, 0];
const named = (o: Mesh, name: string): Mesh => { o.name = name; return o; };
const LOW = ' in deep water', NOWHERE = new Vector3();
/** Loose pieces no longer than this leave far away: of what is built, and the slabs of stone the room lays on its cliffs, which have the cliff's own colour. */
const BITS = 3, SLABS = 6;
/** A thing with fewer triangles is not worth a copy of its own. */
const LEAST = 40;
/** Metres from the Deep's ceiling within which a root's points count as lying in it. */
const ROOTED = .03;
/** Metres across a block of buildings in a hidden place. */
const YARD = 60;
/** The same of a wide sheet, such as the Deep's floor. */
const TILE_ACROSS = 62.5;
/** The Deep's ground lies in tiles, and a tile loads the less far the fewer lines a screen has and the lower its detail is: gone at 500 m, it came only from 93 m on in the
 * iPhone form, at a detail of .55, and a rock spire with the ground behind it was missing. So those that close the view, by rising so many metres, load further. */
const GROUND_LOADS = 650, CLOSES = 70;
const closing = (g: BufferGeometry): Partial<Leaving> => { g.computeBoundingBox(); return g.boundingBox!.max.y - g.boundingBox!.min.y > CLOSES ? { gone: 500, thin: 400, loads: GROUND_LOADS } : {}; };
/** How far the grounds nobody sees from afar may move where points go, in metres. */
const SLIM = .08;
/** The same for the islands' own ground. */
const SLIM_DRY = .03;
/** Metres. On what is built, only triangles with a side this long are looked at for the edges of shadows. */
const SHADED = 1;
/** The Deep, the Trench and the sheets of the sea go all at once, measured from their space's middle: nobody inside may lose a part of them. The cook leaves
 * wide things whole until just before 500 m. Smaller ones, and the two sheets as wide as the zone, would begin at 87 to 290 m, and the Deep's corner is 363 m from its middle. */
const together = (where: string, g: BufferGeometry): Leaving => { g.computeBoundingSphere(); const r = g.boundingSphere!.radius; return { shares: `all that stands at the middle of the ${where}`, ...(r < 12 || r > 200 ? { gone: 500, thin: 400 } : {}) }; };
/** The walls round the sea and the Deep (edge.ts). Each stays one thing and isn't cut into tiles: a phone in Low draws 390 rows, so it loads a tile that is gone at 500 m only
 * from 100 m on. Without the wall over there one saw the neighbours' land from below. Whoever is inside the ring has no way to it, so it is always loaded.
 * The open sea's floor is the same case: from the Deep one looks up at it through the gaps in the ceiling, from 118 m and more. */
const RING = /^(ground at the edge of the sea|edge of the zone)$/, LID = /^(open sea floor|brim of the bed)$/, WHOLE = new RegExp(`${RING.source}|${LID.source}`);
/** Jetties and the like end this side of the zone's edge: the road starts there, and nothing may hang over the line. */
const clampTo = (v: number): number => Math.max(1.6 - HALF, Math.min(HALF - 1.6, v));
const TREES = /palm|tree|kelpTree|shroomTall|banana/i, ROCKS = /rock|coralBrain|crystal/i;

/** Rows made for one place, made to wear another's tiles. */
function retile(part: Soup, from: Place, to: Place): void { if (from === to) return; const W = part.width, o = 11; for (let i = 0; i < part.n; i++) { const t = part.data[i * W + o]; if (t) part.data[i * W + o] = worn(TILE[things.WORN[from][(t & 127) - 1]] + 1 + (t > 128 ? 128 : 0), to); } }

/** A shape of the room as loose rows for the shader that will draw it. */
export function rowsOf(g: BufferGeometry, as: 'built' | 'plant' | 'leaf', p: Place, kitHigh: number, only?: { from: number; to: number }, without: readonly (readonly [number, number])[] = []): Soup {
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

/** The triangles whose three corners all pass, and the others. */
function apartBy(all: Soup, passes: (x: number, y: number, z: number) => boolean): [Soup, Soup] {
  const yes = new Soup(all.parts), no = new Soup(all.parts), W = all.width;
  for (let t = 0; t < all.n; t += 3) { const c = [0, 1, 2].map((k) => all.data.subarray((t + k) * W, (t + k + 1) * W)), to = c.every((r) => passes(r[0], r[1], r[2])) ? yes : no; for (const r of c) to.row(r); }
  return [yes, no];
}
/** Whether a point is on the rope of a line, which the room hangs 12 cm over the way of its handle and 6 cm thick. */
function onCable(zips: readonly { cable: readonly Vector3[] }[]): (x: number, y: number, z: number) => boolean {
  const spans = zips.flatMap((z) => z.cable.slice(1).map((b, i) => [z.cable[i], b.clone().sub(z.cable[i])] as const)), p = new Vector3();
  return (x, y, z) => spans.some(([a, by]) => { p.set(x, y - .12, z).sub(a); const k = Math.min(1, Math.max(0, p.dot(by) / by.lengthSq())); return p.addScaledVector(by, -k).length() < .1; });
}

/** What is left of the molten seam from 500 m on: the channel alone, as wide as its shader draws it (shaders/water.ts), in one hot colour, just behind the ribbon that covers it from near by. The see-through ribbon itself doesn't get simpler, and held up the land round it. */
function seamBed(ribbon: BufferGeometry): Soup {
  const { data, width: S } = noiseTex().image as unknown as { data: Uint8Array; width: number }, P = ribbon.attributes.position, U = ribbon.attributes.uv, E = ribbon.attributes.aEnd, I = ribbon.index!, out = new Soup(BUILT);
  const noise = (u: number, v: number, k: number): number => { const x = u * S - .5, y = v * S - .5, x0 = Math.floor(x), y0 = Math.floor(y), at = (i: number, j: number): number => data[(((j % S) + S) % S * S + ((i % S) + S) % S) * 4 + k] / 255, f = x - x0, g = y - y0; return (at(x0, y0) * (1 - f) + at(x0 + 1, y0) * f) * (1 - g) + (at(x0, y0 + 1) * (1 - f) + at(x0 + 1, y0 + 1) * f) * g; };
  // each row of the ribbon has two points, one at either bank
  const row = (i: number): [number[], number[], number[]] => {
    const v = U.getY(i), mid = (noise(.13, v * .011, 0) - .5) * .7, half = (.2 + .2 * noise(.61, v * .027, 1)) * (.45 + .55 * E.getX(i)) - .04, a = [P.getX(i), P.getY(i), P.getZ(i)], b = [P.getX(i + 1), P.getY(i + 1), P.getZ(i + 1)];
    const l = Math.hypot(a[0] - b[0], a[2] - b[2]), n = [(a[2] - b[2]) / l, 0, (b[0] - a[0]) / l], on = (u: number): number[] => a.map((c, k) => c + (b[k] - c) * (u + 1) / 2 - n[k] * .12); return [on(mid - half), on(mid + half), n];
  };
  for (let t = 0; t < I.count; t += 6) { const [a, b, n] = row(I.getX(t)), [c, d] = row(I.getX(t + 2)); for (const p of [a, b, c, b, d, c]) out.row([...p, ...n, ...EMBER, 0, 0, 0, 0, 0]); }
  return out;
}

/** A boat or a beast to ride, as one shape that looks to -z. The room's look to +z. */
export function craft(root: Object3D, make: Maker, kitHigh: number, name: string): Group {
  const all = new Soup(BUILT), turn = new Matrix4().makeRotationY(Math.PI);
  for (const { shape, at } of flat(root)) { const part = rowsOf(shape.clone().applyMatrix4(turn.clone().multiply(at)), 'built', 'air', kitHigh); for (let i = 0; i < part.n; i++) all.row(part.data.slice(i * part.width, (i + 1) * part.width)); }
  const out = new Group(), mesh = new Mesh(lighter(all.geometry()), make(things.BUILT.air, {}, BOTH)); mesh.name = name; out.add(mesh); return out;
}

/** The land that a body stands on, wherever the room draws it lower because its cliffs' rock covers it. */
function landUnder(room: Room): BufferGeometry {
  const { n, upper, origin } = room.world.terrain, low = room.drawn, pos: number[] = [], index: number[] = [], known = new Map<number, number>();
  const at = (k: number): number => { let i = known.get(k); if (i === undefined) { known.set(k, (i = pos.length / 3)); pos.push(origin + (k % n) * CELL, upper[k], origin + Math.floor(k / n) * CELL); } return i; }, differs = (k: number): boolean => Math.abs(upper[k] - low[k]) > .001;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const k = j * n + i, four = [k, k + 1, k + n, k + n + 1], x = origin + (i + .5) * CELL, z = origin + (j + .5) * CELL; if (!four.some(differs) || Math.max(Math.abs(x), Math.abs(z)) > HALF || Math.max(...four.map((q) => upper[q])) < SEA - 8) continue;
    index.push(at(k), at(k + n), at(k + 1), at(k + 1), at(k + n), at(k + n + 1));
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
}

export function convert(room: Room, spaces: Record<Where, Space>, make: Maker, shore: Shore, kitHigh: number): { report: Report; solids: Object3D[]; gull: Mesh } {
  const dry: BufferGeometry[] = [], report: Report = {}, solids: Object3D[] = [], v = new Vector3(), q = new Quaternion(), s = new Vector3();
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); r.shapes++; r.copies += copies; r.stored += tris; r.placed += tris * copies; };
  /** `leaves`: nobody sees it from afar, so it is gone from 500 m on. It stands round its own middle, from which the engine measures. */
  const add = (what: string, where: Where, g: BufferGeometry, m: Material, solid = false, leaves: boolean | Leaving = false): Mesh | null => { if (!g.index!.count) return null; const mesh = new Mesh(g, m); if (leaves) { g.computeBoundingBox(); const at = g.boundingBox!.getCenter(new Vector3()); g.translate(-at.x, -at.y, -at.z); mesh.position.copy(at); far(mesh, 'none', leaves === true ? undefined : leaves); } mesh.name = what; spaces[where].add(mesh); tell(`${what}, ${where}`, g.index!.count / 3, 1); if (solid) solids.push(mesh); if (/^(roots|sea from below|open sea floor|ceiling)/.test(what)) throwsShade(mesh, false); if (SILENT.test(what)) castsShadow(mesh, false); if (THROUGH.test(what)) open(mesh); return mesh; };
  /** What throws no shadow in the room (`castShadow` in room/render): sheets, falls and light, the roots, the rocks against the cliffs, for which the land behind them does it, and what lies on the shore. */
  const SILENT = /^(small )?(roots|sea$|sea from below|the Maelstrom|open sea floor|ceiling|falls|risers|hot air|molten seam|prints|skin|fringe|shore)/;
  /** What one goes through, however whole it looks: one swims through the lower end of the sea and falls out of the Deep's ceiling, and hangs from a cable instead of walking on it. */
  const THROUGH = /^(open sea floor|ceiling of the Deep|cables of the lines|brim of the bed|lift roots)$/;
  const open = (m: Mesh): Mesh => solid(m, false);
  /** What can be seen from above through clear water, and what lies deeper. The two overlap, so no slit opens between them. */
  const add2 = (what: string, where: Where, part: Soup, m: Material, solid: boolean): void => {
    if (where === 'air') {
      // (slabs on the zone's edge stay with the ground: where one goes from afar, one would see through under the road's verge)
      const whole = part.geometry(), P = whole.attributes.position; if (what === 'buildings and props') for (let i = 0; i < P.count; i++) if (P.getY(i) > .5) { P.setX(i, clampTo(P.getX(i))); P.setZ(i, clampTo(P.getZ(i))); }
      const { rest, blocks } = apart(whole, what === 'ground' ? SLABS : BITS, what === 'buildings and props', undefined, what === 'ground' ? (b) => Math.min(b[0], b[2]) < .5 - HALF || Math.max(b[3], b[5]) > HALF - .5 : undefined);
      add(what, where, rest, m, solid); if (what === 'ground') dry.push(rest);
      for (const b of blocks) { const o = add(`small ${what}`, where, b, m, solid, true); } return;
    }
    if (where !== 'sea') { add(what, where, part.geometry(), m, solid); return; }
    const W = part.width, clear = new Soup(part.parts), low = new Soup(part.parts);
    for (let t = 0; t < part.n; t += 3) { const rows = [0, 1, 2].map((k) => part.data.subarray((t + k) * W, (t + k + 1) * W)), y = rows.map((r) => r[1]); if (Math.max(...y) > CLOSED - OVER) for (const r of rows) clear.row(r); if (Math.max(...y) <= CLOSED - OVER || Math.min(...y) < CLOSED - 2 * OVER) for (const r of rows) low.row(r); }
    add(what, where, clear.geometry(), m, solid); add(what + LOW, where, low.geometry(), m, solid);
  };
  /** Deals out loose triangles to the places they lie in, cut at the still water, and at the room's edge if they don't lie `beyond` it. */
  const deal = (from: Soup, lower: boolean, beyond = false): Partial<Record<Where, Soup>> => {
    if (!beyond) from.inside(); const out: Partial<Record<Where, Soup>> = {}, W = from.width, of = (w: Where): Soup => (out[w] ??= new Soup(from.parts)), low = new Soup(from.parts);
    if (!lower) { from.cut(1, SEA, 1, low); out.air = from; } else low.data = from.data, low.n = from.n;
    for (let t = 0; t < low.n; t += 3) { const o = t * W, d = low.data, x = (d[o] + d[o + W] + d[o + 2 * W]) / 3, y = (d[o + 1] + d[o + W + 1] + d[o + 2 * W + 1]) / 3, z = (d[o + 2] + d[o + W + 2] + d[o + 2 * W + 2]) / 3, to = of(lower && y > CEIL ? 'sea' : lower ? whereOf(x, y, z) : inTrench(x, z) && y < CEIL ? 'trench' : 'sea'); for (let k = 0; k < 3; k++) to.row(d.subarray(o + k * W, o + k * W + W)); }
    return out;
  };

  // ---- the ground: islands and the sea's bed, the Deep's floor, and the roots that hang over it
  const ground: Record<Where, SurfaceMaterial> = { air: make(land.land), sea: make(land.bed), trench: make(land.bed), deep: make(land.floor) };
  let under = 0; const floors = ['upper', 'lower'].map((layer) => floorsOf(room.sites.filter((s) => (s.layer === 'lower') === (layer === 'lower')).map((s) => s.mesh.geometry)));
  for (const [group, lower] of [[room.terrain.upper, false], [room.terrain.lower, true]] as const) for (const o of group.children as Mesh[]) {
    const g = o.geometry; if (!g?.attributes.aRock) continue; const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, R = g.attributes.aRock, all = new Soup(GROUND);
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; all.row([P.getX(i), P.getY(i), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i), R.getX(i), R.getY(i), R.getZ(i), R.getW(i)]); }
    // (more than the simplifier may take back)
    const sunk = lower ? .15 : .08; for (let i = 0; i < all.n; i++) { const o = i * all.width, d = all.data; if (floors[lower ? 1 : 0](d[o], d[o + 1], d[o + 2])) { d[o + 1] -= sunk; under++; } }
    // (where the bed runs out, its last triangles lie flat in the sea's lower end. The room draws them and lets people through: nothing stands on the water's ceiling)
    const brim = new Soup(GROUND); if (!lower) { const firm = new Soup(GROUND), W = all.width; for (let t = 0; t < all.n; t += 3) { const rows = [0, 1, 2].map((k) => all.data.subarray((t + k) * W, (t + k + 1) * W)), to = rows.every((r) => r[1] <= CEIL + .001) ? brim : firm; for (const r of rows) to.row(r); } all.data = firm.data; all.n = firm.n; }
    if (brim.n) add('brim of the bed', 'sea', brim.inside().geometry(), ground.sea);
    for (const [w, part] of Object.entries(deal(all, lower)) as [Where, Soup][]) add2('ground', w, part, ground[w], true);
  }
  for (const o of room.terrain.roots.children as Mesh[]) if (o.geometry?.attributes.aRock) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, all = new Soup(PLACE);
    // (where a root starts it lies in the ceiling's own plane: there it reaches a little into it)
    for (let i = 0; i < P.count; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; all.row([P.getX(i), P.getY(i) + (Math.abs(P.getY(i) - CEIL) < ROOTED ? .15 : 0), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i)]); }
    add('roots', 'deep', all.inside().geometry(), make(land.roots));
  }

  // ---- what is ours past the room's edge: the beach the sea ends in, and the rock under it
  const beach = beachOf(room.world.terrain), ours = (what: string, part: Soup): void => { if (part.n && !outside(part.geometry())) throw new Error(`driftwood: ${what} of ours stands inside the room's 250 m`); };
  { const sand = new Soup(GROUND), sea = new Soup(GROUND), deep = new Soup(GROUND); beach.sand((r) => sand.row(r)); sides(room.world.terrain, beach, (r) => sea.row(r), (r) => deep.row(r));
    ours('sand', sand); ours('rock in the sea', sea); ours('rock in the Deep', deep);
    for (const [w, part] of Object.entries(deal(sand, false, true)) as [Where, Soup][]) { const o = add('ground of the beach', w, part.geometry(), ground[w], true); if (o && w === 'air') dry.push(o.geometry); }
    add('ground at the edge of the sea', 'sea', sea.geometry(), ground.sea, true); add('edge of the zone', 'deep', deep.geometry(), ground.deep, true); }

  // ---- the kit's props. One that stands in several places is stored once and leaves the shapes it was built into; one that a level of water or
  // the zone's edge cuts through stays there, and so does one too small to be worth a copy of its own
  const props = new Map<string, { shape: BufferGeometry; lower: boolean; at: { m: Matrix4; from: number; to: number; of: BufferGeometry; where: Where }[] }>(), gone = new Map<BufferGeometry, [number, number][]>();
  for (const [g, lower] of [...room.sites.map((s) => [s.mesh.geometry, s.layer === 'lower'] as const), [room.ways.timber, false] as const]) for (const r of (g.userData.kit ?? []) as { name: string; tint?: number; m: Matrix4; from: number; to: number }[]) {
    const P = g.attributes.position, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = r.from; i < r.to; i++) { const q = [P.getX(i), P.getY(i), P.getZ(i)]; for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
    if (r.to - r.from < 48 * 3 || lo[0] < -HALF || lo[2] < -HALF || hi[0] > HALF || hi[2] > HALF || [SEA, CEIL].some((y) => lo[1] < y && hi[1] > y)) continue;
    const where = whereOf((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2), key = `${r.name} ${r.tint ?? ''} ${lit(where)} ${lower}`; let p = props.get(key); if (!p) props.set(key, (p = { shape: g, lower, at: [] })); p.at.push({ m: r.m, from: r.from, to: r.to, of: g, where });
  }
  let plugged = false; const boulders = beach.boulders(), strewn = new Set<string>();
  for (const [key, p] of props) {
    if (p.at.length < 2) continue; const w = lit(p.at[0].where), rows = rowsOf(p.at[0].of, 'built', p.lower ? 'deep' : 'air', kitHigh, p.at[0]), back = p.at[0].m.clone().invert(), W = rows.width, turn = new Matrix3().getNormalMatrix(back);
    for (let i = 0; i < rows.n; i++) { v.fromArray(rows.data, i * W).applyMatrix4(back).toArray(rows.data, i * W); v.fromArray(rows.data, i * W + 3).applyMatrix3(turn).normalize().toArray(rows.data, i * W + 3); }
    if (back.determinant() < 0) for (let t = 0; t < rows.n; t += 3) { const a = rows.data.slice((t + 1) * W, (t + 2) * W); rows.data.copyWithin((t + 1) * W, (t + 2) * W, (t + 3) * W); rows.data.set(a, (t + 2) * W); }
    // (the hut's cloth lies 0 to 12 cm over two dark boards: from afar and in the low graphics the coarser cloth let them through as blotches. And it has a lining 2 cm under it that faces down: coarser, the two cross and the shaded one shows. Cloth is
    // drawn from both sides, so from below one sees its underside without the lining. The cords along its edges are darker than .85 red and keep theirs)
    if (key.startsWith('nana-hut ')) for (let t = 0; t < rows.n; t += 3) { const under = [0, 1, 2].every((k) => Math.abs(Math.abs(rows.data[(t + k) * W]) - 2.7) < .01 && rows.data[(t + k) * W + 1] > 2.2); if (under) for (let k = 0; k < 3; k++) rows.data[(t + k) * W + 1] -= .12; }
    if (key.startsWith('nana-hut ')) { const D = rows.data, lining = (t: number): boolean => [0, 1, 2].every((k) => { const o = (t + k) * W; return D[o + 1] > 2.2 && D[o + 4] < -.3 && D[o + 6] > .85; }); let kept = 0;
      for (let t = 0; t < rows.n; t += 3) if (!lining(t)) { D.copyWithin(kept * W, t * W, (t + 3) * W); kept += 3; } rows.n = kept; }
    retile(rows, p.lower ? 'deep' : 'air', w); const g = lighter(rows.geometry(), w !== 'air'), look = make(things.BUILT[w], {}, key.startsWith('shore-boulder-') ? STONY : BOTH), by = new Map<Where, Matrix4[]>();
    for (const c of p.at) { let l = by.get(c.where); if (!l) by.set(c.where, (l = [])); l.push(c.m); let cut = gone.get(c.of); if (!cut) gone.set(c.of, (cut = [])); cut.push([c.from, c.to]); }
    // (one more boulder: it fills a corner between two of Mossback's cliff rocks that a walker could squeeze into)
    if (!plugged && key.startsWith('shore-boulder-b ') && w === 'air') plugged = !!by.get(p.at[0].where)!.push(new Matrix4().makeRotationY(.7).multiply(new Matrix4().makeScale(1.7, 1.7, 1.7)).setPosition(ISLES.mossback.x + 45.1, 1.9, ISLES.mossback.z + 1.6));
    if (key.startsWith('shore-boulder-') && w === 'air') { const mine = boulders.filter((_, i) => i % 3 === 'abc'.indexOf(key[14]) && outside(g, boulders[i])); if (mine.length && !strewn.has(key[14])) { strewn.add(key[14]); const l = by.get('air') ?? []; by.set('air', l); l.push(...mine); } }
    // (what is small on a big prop, such as the ironwork of a lantern, leaves by itself; a prop made of small pieces only, such as a lantern post, leaves as a whole)
    const { rest, blocks } = apart(g, BITS), loose = !rest.index!.count, bits = blocks.length && !loose ? mergeGeometries(blocks) : null;
    for (const [where, list] of by) { for (const [shape, leaves] of bits ? [[rest, false], [bits, true]] as const : [[g, loose]] as const) { const many = new InstancedMesh(shape, look, list.length); many.name = `kit/${key.split(' ')[0]}${leaves ? ' small' : ''}`; list.forEach((m, i) => many.setMatrixAt(i, m)); if (leaves || reach(shape, list) < SMALL) far(many, 'none'); spaces[where].add(many); solids.push(many); } tell(`props of the kit, ${where}`, g.index!.count / 3, list.length); }
  }

  // ---- what is built, and the stones laid by hand
  const built = (g: BufferGeometry, lower: boolean, what: string): void => {
    // (a tile's number depends on the place, so each place reads the shape itself)
    const parts = deal(rowsOf(g, 'built', lower ? 'deep' : 'air', kitHigh, undefined, gone.get(g)), lower);
    for (const [w, part] of Object.entries(parts) as [Where, Soup][]) {
      retile(part, lower ? 'deep' : 'air', lit(w));
      add2(what, w, part, make(things.BUILT[lit(w)], {}, BOTH), true);
    }
  };
  for (const site of room.sites) built(site.mesh.geometry, site.layer === 'lower', 'buildings and props');
  // the cliffs' own skin, and the turf that hangs from its lips. What a body walks into there is the land as the room has it, which it draws
  // let down out of the rock's way, and the walls of the two bedded coasts
  for (const o of room.cliffs.children as Mesh[]) if (o.geometry) {
    const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, K = g.attributes.aRk, rock = new Soup(ROCK), turf = new Soup(ROCK);
    for (let t = 0; t < P.count; t += 3) { const to = K.getZ(t) > STONE.fringe - .5 ? turf : rock; for (let i = t; i < t + 3; i++) { const l = Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1; to.row([P.getX(i), P.getY(i), P.getZ(i), N.getX(i) / l, N.getY(i) / l, N.getZ(i) / l, C.getX(i), C.getY(i), C.getZ(i), K.getX(i), K.getY(i), K.getZ(i)]); } }
    for (const [w, part] of Object.entries(deal(rock, false)) as [Where, Soup][]) if (part.n && w !== 'deep') add(o.castShadow ? 'the sea arch' : 'skin of the cliffs', w, part.geometry(), make(SKIN[w === 'air' ? 'air' : 'sea'], {}, BOTH), o.castShadow);
    const { air } = deal(turf, false); if (air?.n) for (const b of apart(air.geometry(), Infinity, false, 48).blocks) add('fringe of the cliffs', 'air', b, make(fringe, {}, { ...BOTH, alpha: 'mask', cutoff: .5 }), false, true);
  }
  { const strips = new Soup(GROUND), shown = (['air', 'sea'] as const).flatMap((w) => (spaces[w].scene.children as Mesh[]).filter((o) => /^(ground|ground in deep water|skin of the cliffs)$/.test(o.name))), solid = [...shown.filter((o) => o.name !== 'skin of the cliffs').map((o) => o.geometry), landUnder(room), room.walls], { metres, strips: many } = hem(shown.map((o) => o.geometry), solid, room.world.terrain, beach, (r) => strips.row(r)); ours('stone under the peaks', strips);
    add('ground under the peaks at the edge', 'air', strips.geometry(), ground.air, true); report['stone hung under peaks at the edge, metres'] = { shapes: many, copies: Math.round(metres), stored: 0, placed: 0 }; }
  for (const [what, g] of [['the land under the cliffs', landUnder(room)], ['walls of the coast', room.walls]] as const) { const m = new Mesh(g); m.name = what; m.visible = false; spaces.air.add(m); solids.push(m); }
  room.shore.traverse((o: any) => {
    if (!o.isMesh) return; if (o.material.type !== 'ShaderMaterial') return built(o.geometry, false, 'shore');
    const { air } = deal(rowsOf(o.geometry, 'plant', 'air', kitHigh), false); if (air) for (const b of apart(air.geometry(), Infinity, false, PRINTS_ACROSS).blocks) add('prints in the sand', 'air', b, make(things.print, {}, { alpha: 'blend', fog: false }), false, PRINTS);
  });

  // ---- what the room sows: each shape once, its copies by the space they stand in
  const bins = new Map<string, { type: string; variant: number; where: Where; land: boolean; at: { m: Matrix4; c: { r: number; g: number; b: number }; ours?: true }[] }>();
  for (const L of room.scatter.lists.values()) L.m.forEach((m, i) => {
    const x = m.elements[12], y = m.elements[13], z = m.elements[14]; if (Math.abs(x) > HALF || Math.abs(z) > HALF) return;
    const where: Where = L.layer === 'upper' ? (y > SEA - .3 ? 'air' : y < CEIL && inTrench(x, z) ? 'trench' : 'sea') : L.layer === 'root' ? 'deep' : y > CEIL ? 'sea' : whereOf(x, y, z), key = `${L.type} ${L.variant} ${where}`; let b = bins.get(key);
    if (!b) bins.set(key, (b = { type: L.type, variant: L.variant, where, land: L.layer === 'upper', at: [] })); b.at.push({ m, c: L.c[i] ?? { r: 1, g: 1, b: 1 } });
  });
  for (const s of beach.sow(room.scatter.lists.values())) { const where: Where = s.m.elements[13] > SEA - .3 ? 'air' : 'sea', key = `${s.type} ${s.variant} ${where}`; let b = bins.get(key); if (!b) bins.set(key, (b = { type: s.type, variant: s.variant, where, land: true, at: [] })); b.at.push(s); }
  /** Only some kinds throw a shadow, and of the stones on land only the big ones. */
  const byShadow = <T extends { m: Matrix4 }>(all: T[], td: { cast: boolean; sized?: number }, land: boolean): [T[], boolean][] => {
    if (!td.cast || td.sized === undefined || !land) return [[all, td.cast]];
    const does = (a: T): boolean => { const e = a.m.elements; return Math.hypot(e[0], e[1], e[2]) >= td.sized!; }; return [[all.filter(does), true], [all.filter((a) => !does(a)), false]];
  };
  const shapes = new Map<string, BufferGeometry>();
  for (const b of bins.values()) {
    const td = room.scatter.types[b.type], how = PLANTS[td.mat], p = lit(b.where), id = `${b.type} ${b.variant} ${how.shader === 'built' ? p : ''}`; let g = shapes.get(id);
    if (!g) shapes.set(id, (g = rowsOf(td.geos[b.variant], how.shader, p, kitHigh).geometry()));
    // (what we sow on the beach stands wholly outside the room, to the last leaf)
    b.at = b.at.filter((a) => !a.ours || outside(g!, a.m)); if (!b.at.length) continue;
    const shader = how.shader === 'built' ? things.BUILT[p] : how.shader === 'plant' ? things.PLANT[p] : things.LEAF[p === 'deep' ? 'deep' : 'air'], look = make(shader, how.set, { ...BOTH, ...(how.shader === 'leaf' ? { alpha: 'mask', cutoff: .5 } : {}) });
    const options: ScatterOptions = TREES.test(b.type) ? { kind: 'tree' } : ROCKS.test(b.type) ? { kind: 'rock' } : how.shader === 'built' ? {} : { kind: 'plant' };
    const as = (m: Mesh): Mesh => (b.type === 'hangVine' ? strands(m) : m);
    const big = b.at.filter(({ m }) => td.cull >= NEAR && reach(g!, [m]) >= SMALL), little = td.cull < NEAR ? b.at : b.at.filter((a) => !big.includes(a));
    // (a tree seen from afar is a trunk and a crown, which the cook makes one simple shape of; a palm is one piece and gets simpler as it is)
    const halves = how.shader === 'leaf' && b.type !== 'palm' && big.length ? trunkAndCrown(g) : null; if (halves) leaves(halves.crown, { islands: true });
    for (const [all, how2, shape, part] of [...halves ? [[big, options, halves.trunk, ' trunk'], [big, options, halves.crown, ' crown']] as const : [[big, options, g, '']] as const, [little, { ...options, far: 'none' }, g, '']] as const) for (const [list, casts] of byShadow(all, td, b.land)) if (list.length && shape.index!.count) castsShadow(spaces[b.where].scatter(`${b.type}${part}`, b.type === 'palm' && all === big ? far(named(new Mesh(shape, look), b.type), 'none', PALMS) : as(named(new Mesh(shape, look), `${b.type}${part}`)), list.length, (at, i) => {
      list[i].m.decompose(v, q, s); at.position.copy(v); at.quaternion.copy(q); at.scale.copy(s); const c = list[i].c; at.tint.setRGB(c.r, c.g, c.b); at.alpha = how.shader === 'leaf' ? s.x : how.shader === 'plant' ? s.x / s.y : 1;
    }, how2), casts);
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
    // (rings, mist and spray at a foot are holes in a sheet, which only the shader knows: painted they were white cones. So their points have no opacity)
    all.backs(); for (const [w, part] of Object.entries(through(all)) as [Where, Soup][]) if (part.n) { const g2 = part.geometry(), c = g2.attributes.color, along = g2.attributes.uv, rgba = new Float32Array(c.count * 4); for (let i = 0; i < c.count; i++) rgba.set([c.getX(i), c.getY(i), c.getZ(i), along.getY(i) > 1.5 ? 0 : THICK[t.way]], i * 4); g2.setAttribute('color', new BufferAttribute(rgba, 4)); add(t.way < 0 ? 'falls' : t.way > 1 ? 'hot air' : 'risers', w, g2, make(sheets.column, {}, { alpha: 'blend', fog: false, painted: false }), false, t.way > 1 && w === 'air' && AIR); }
  }
  { const g = room.ways.seam.toNonIndexed(), P = g.attributes.position, U = g.attributes.uv, E = g.attributes.aEnd, all = new Soup([...PLACE, ['uv', 2], ['aEnd', 1]]);
    for (let i = 0; i < P.count; i++) all.row([P.getX(i), P.getY(i), P.getZ(i), 0, 1, 0, 1, 1, 1, U.getX(i), U.getY(i), E.getX(i)]);
    all.backs(); add('molten seam', 'air', all.inside().geometry(), make(sheets.seam, {}, { alpha: 'blend' }), false, true);
    const bed = add('bed of the molten seam', 'air', seamBed(room.ways.seam).geometry(), make(things.BUILT.air, {}, BOTH)); if (bed) throwsShade(bed, false); }
  for (const [w, part] of Object.entries(through(rowsOf(room.ways.timber, 'built', 'air', kitHigh, undefined, gone.get(room.ways.timber)))) as [Where, Soup][]) if (part.n) {
    retile(part, 'air', lit(w)); const [cables, rest] = apartBy(part, onCable(room.ways.travel.zips)); if (w === 'air') add('lifts and lines', w, rest.geometry(), make(things.BUILT[lit(w)], {}, BOTH));
    // (the root that a lift goes along is solid for nobody in the room. With us it pushed people off the lift's way, and the Lighthouse's lost them)
    else add('lift roots', w, lighter(rest.geometry(), true), make(things.BUILT[lit(w)], {}, BOTH));
    // (one hangs from a cable and doesn't walk along it, as in the room)
    add('cables of the lines', w, cables.geometry(), make(things.BUILT[lit(w)], {}, BOTH));
  }

  // ---- the water. (Only the sea from above is seen through. The other sheets must be solid, or they would be drawn over what stands before them;
  // they and the roots throw no shade, as in the room: the light of the Deep comes through them.)
  const w = water(room.world, shore);
  // (the two sheets seen from below keep their own look in Low: painted on their points they would be one flat colour)
  add('sea', 'air', w.above, make(sheets.sea, {}, { alpha: 'blend' })); add('sea from below', 'sea', w.below, make(sheets.under, {}, { painted: false }));
  const throat = (place: number): SurfaceMaterial => make(sheets.throat, { place }, { ...BOTH, alpha: 'mask' });
  if (w.throat) { add('the Maelstrom', 'air', w.throat.inside, throat(0)); add('the Maelstrom from the sea', 'sea', w.throat.sea, throat(1)); add('the Maelstrom from the Deep', 'deep', w.throat.deep, throat(2)); }
  add('open sea floor', 'sea', w.floor, make(sheets.abyss)); add('ceiling of the Deep', 'deep', w.ceiling, make(sheets.ceiling, {}, { painted: false, far: { look: 'ceiling', turns: { noise: .0035, caustic: 1 / 150, mood: 1 / 4480 } } }));
  const gull = new Mesh(lighter(rowsOf(room.ways.gull, 'built', 'air', kitHigh).geometry()), make(things.BUILT.air, {}, BOTH)); gull.name = 'the Grinning Gull'; tell('the pirate ship', gull.geometry.index!.count / 3, 1);
  // what the code built plank by plank, and the parts inside a prop: whole things that stand in three places or more are stored once
  // (the cliffs' kit rocks throw no shade in the room either: the land behind them does)
  // (small things and all that lies under water leave far away in any case, so there a copy pays from a few triangles on. The room tints every
  // triangle by chance, 6% either way, so two copies may differ by 13%: each then wears the first one's chance.)
  for (const [where, s] of Object.entries(spaces)) for (const [name, which] of [['built', /^(buildings|lifts)/], ['shore', /^shore/], ['small things', /^small (buildings|lifts)/], ['small shore', /^small shore/]] as const) {
    const own = new Group(); own.name = name === 'shore' ? 'built' : name === 'small shore' ? 'small things' : name; if (/^(small )?shore$/.test(name)) { own.userData.silent = true; castsShadow(own, false); } for (const o of [...s.scene.children]) if (which.test(o.name)) { own.add(o); const i = solids.indexOf(o as Mesh); if (i >= 0) solids.splice(i, 1); }
    if (!own.children.length) continue; const goes = where !== 'air' || name.startsWith('small');
    s.add(own); solids.push(own); const found = shareRepeats(own, { least: 150 }), pieces = goes ? sharePieces(own, LEAST, .13) : null, done = new Map<BufferGeometry, BufferGeometry>(), single: BufferGeometry[] = [];
    own.traverse((o: any) => { if (!o.isMesh) return; let g = done.get(o.geometry); if (!g) { done.set(o.geometry, (g = joinCorners(o.geometry))); if (!o.isInstancedMesh) single.push(g); } o.geometry = g; });
    // (copies have one light each, so no shadow's edge lies on them)
    const hold = shadeEdges(s, single.map((g) => ({ geometry: g, triangles: large(g, SHADED) }))); for (const g of done.values()) fewer(g, where !== 'air', hold[single.indexOf(g)]);
    own.traverse((o: any) => { if (o.isInstancedMesh) { const m = Array.from({ length: o.count }, (_, i) => { const at = new Matrix4(); o.getMatrixAt(i, at); return at; }); if (goes || reach(o.geometry, m) < SMALL) far(o, 'none'); } });
    if (found.things) report[`${name}, shared again, ${where}`] = { shapes: found.things, copies: found.copies, stored: found.after - found.before, placed: 0 };
  }
  // (a copy has one light for all of it: those with the edge of a shadow across them are welded again, and the small ones go into blocks with their neighbours)
  for (const [where, s] of Object.entries(spaces) as [Where, Space][]) {
    const told = keepShade(s, { only: (m) => /^piece |copies$/.test(m.name) });
    const by = new Map<Material, BufferGeometry[]>(), out: Mesh[] = [];
    s.scene.traverse((o: any) => { if (o.isMesh && !o.isInstancedMesh && /(^piece |copies ).*welded$/.test(o.name)) out.push(o); });
    for (const { geometry: g } of out) { const C = g.attributes.color; if (C.itemSize === 4) g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: C.count * 3 }, (_, i) => C.getComponent(Math.floor(i / 3), i % 3)), 3)); }
    if (where !== 'air') { for (const o of out) o.name = 'buildings and props'; continue; }
    roundOwn(s.scene);
    const quiet = new Map<Material, BufferGeometry[]>(), silent = (o: Object3D | null): boolean => o !== null && (!!o.userData.silent || silent(o.parent));
    for (const o of out) if (o.name.startsWith('piece ')) { const to = silent(o.parent) ? quiet : by; let l = to.get(o.material as Material); if (!l) to.set(o.material as Material, (l = [])); l.push(o.geometry); o.removeFromParent(); }
    for (const [some, casts] of [[by, true], [quiet, false]] as const) for (const [m, l] of some) for (const b of apart(mergeGeometries(l)!, Infinity).blocks) { const o = add('small things in half shade', where, b, m, true, true); if (o) castsShadow(o, casts); }
  }
  // the land's points go last, when all that throws a shadow on it stands
  shadeEdges(spaces.air, dry.map((geometry) => ({ geometry }))).forEach((hold, i) => slim(dry[i], SLIM_DRY, { normal: .05, color: .3, aRock: .15 }, hold));

  // nobody outside sees the Deep, the Trench, the bed under deep water or the sheets that face down: all that is gone from 500 m on
  // (each thing is simplified by itself, so what wears one material is one thing: slits could open between its parts)
  for (const where of ['sea', 'trench', 'deep'] as const) {
    const by = new Map<Material, Mesh[]>(), airy = new Map<Material, Mesh[]>(), rings = new Map<Material, Mesh[]>(), lids = new Map<Material, Mesh[]>(), [x, y, z] = MIDST[where];
    spaces[where].scene.traverse((o: any) => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh) { far(o, 'none'); return; }
      if (!o.position.equals(NOWHERE)) throw new Error(`${o.name} doesn't stand at the zone's middle`); const kin = THROUGH.test(o.name) ? airy : RING.test(o.name) ? rings : LID.test(o.name) ? lids : by, list = kin.get(o.material); if (list) list.push(o); else kin.set(o.material, [o]);
    });
    for (const [m, list] of [...by, ...airy, ...rings, ...lids]) {
      const ring = WHOLE.test(list[0].name), joined = mergeGeometries(list.map((o) => o.geometry)); if (!joined) throw new Error(`${list[0].name} can't be joined`);
      // (the ground's corners are joined across its squares, then points go that nobody misses)
      const land = list.some((o) => /^(ground|roots|edge of the zone)/.test(o.name)), g = land ? mergeVertices(joined, 1e-4) : joined;
      if (land) slim(g, SLIM, g.attributes.aRock ? { normal: .1, color: .3, aRock: .15 } : { normal: .1, color: .3 }, shadeEdges(spaces[where], [{ geometry: g }])[0]);
      // (each thing has to end in one group of about 2,500 triangles, so loose pieces come in blocks, and wide solid sheets in tiles that overlap)
      const loose = list.some((o) => /^(buildings|shore|lift|cliff)/.test(o.name)), wide = !m.transparent && !ring && list.some((o) => /^(ground|roots)/.test(o.name)), { rest, blocks } = loose ? apart(g, YARD / 2) : { rest: g, blocks: [] }, all = [...wide ? tiles(rest, TILE_ACROSS, 1.5) : [rest], ...blocks].filter((p) => p.index!.count);
      // (from beside the zone the shoals are near when its middle is far, so what lies in the sea goes by its own middle: the water over it is closed by then)
      const own = where === 'sea' && !m.transparent && !ring && !list.some((o) => /^sea from below/.test(o.name));
      const ones = all.map((p) => { if (own) { p.computeBoundingBox(); p.boundingBox!.getCenter(v); } else v.set(x, y, z); const one = new Mesh(p.translate(-v.x, -v.y, -v.z), m); one.name = `${where}: ${[...new Set(list.map((o) => o.name.replace(LOW, '')))].join(', ')}`; one.position.copy(v); far(one, 'none', own ? undefined : where === 'deep' && wide && /^ground/.test(list[0].name) ? { ...together(where, one.geometry), ...closing(one.geometry) } : together(where, one.geometry)); if (list.some((o) => /^(roots|sea from below|open sea floor|ceiling)/.test(o.name))) throwsShade(one, false); if (list.every((o) => SILENT.test(o.name))) castsShadow(one, false); if (list.every((o) => THROUGH.test(o.name))) open(one); return one; });
      let solid = false; for (const o of list) { const i = solids.indexOf(o); if (i >= 0) { solids.splice(i, 1); solid = true; } else if (solids.includes(o.parent as Object3D)) solid = true; o.removeFromParent(); } if (solid) solids.push(...ones); spaces[where].add(...ones);
    }
  }
  report["the land's points sunk under floors in its plane"] = { shapes: 0, copies: under, stored: 0, placed: 0 };
  return { report, solids, gull };
}
