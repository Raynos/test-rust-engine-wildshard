// Turns what the room built into what the engine can carry: the room's metres become the zone's, the light it kept in
// volumes and lamp lists goes into the points, and every shape gets the shader that draws its stuff.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Box3, BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, SRGBColorSpace, Vector3, type Material, type Object3D, type Texture } from 'three';
import { apart, castsShadow, exact, far, kind, solid, surface, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import { there, type Room } from './build-room.ts';
import { patch } from './notch.ts';
import { buried } from './buried.ts';
import { strays } from './strays.ts';
import { unseen } from './unseen.ts';
import { isSoft } from './cuts/soft.ts';
import { SIDES, cutsOf, walls, type Cut, type Side } from './edge.ts';
import { KEPT, STONE, way, whole } from './grain.ts';
import { hueOf, strength } from './hues.ts';
import { airPicture, cliffShade, groundPictures, lampLight, skyAt, table, thrownBack, thrownOnto, thrownPicture } from './light.ts';
import { LAYER_SHADOW_FAR, LAYER_SHADOW_NEAR } from './room/render/shadows.ts';
import { cloudTexture, detailTexture } from './room/base/detail.ts';
import { noiseTexture } from './room/render/noiseTex.ts';
import { shapeOf as pieceOf } from './room/world/props/packs.ts';
import { strataTexture } from './room/world/terrain.ts';

interface Bins { /** How far each point's paint is drawn in, as @pale in shaders/things.ts does it. */ drawn: number[]; /** Whether it throws a shadow in the room. */ casts: boolean; name: string; g: BufferGeometry; plant: boolean; wind: number; wrap: number; past: number; /** Metres by which it is gone, for what nobody bumps into: the contests' small things. */ gone?: number; at: Matrix4[]; tints: Color[] }
export interface Report { [what: string]: { shapes: number; copies: number; stored: number; placed: number } }
export const pictures = (): Record<string, Texture> => ({ noise: noiseTexture(), detail: detailTexture(), cloud: cloudTexture(), strata: strataTexture() });

/** Points gathered one by one, each a row of numbers: place, normal, then whatever the shader reads. */
class Shape {
  readonly row: number[] = []; readonly index: number[] = []; private known = new Map<string, number>(); private count = 0;
  readonly parts: readonly (readonly [string, number])[];
  readonly width: number;
  constructor(parts: readonly (readonly [string, number])[]) { this.parts = parts; this.width = parts.reduce((s, p) => s + p[1], 0); }
  point(key: string, make: () => number[]): number { let i = this.known.get(key); if (i === undefined) { this.known.set(key, (i = this.count++)); for (const v of make()) this.row.push(v); } return i; }
  loose(row: readonly number[]): number { for (const v of row) this.row.push(v); return this.count++; }
  /** Cuts the shape off at the zone's edge, sharing the new points of an edge between its two triangles. */
  clip(end = MIDDLE): this {
    const W = this.width, cut = new Map<string, number>();
    for (const [axis, side] of [[0, 1], [0, -1], [2, 1], [2, -1]] as const) {
      cut.clear(); const from = this.index.splice(0), out = (i: number): number => side * this.row[i * W + axis] - end;
      for (let t = 0; t < from.length; t += 3) {
        const tri = [from[t], from[t + 1], from[t + 2]], d = tri.map(out);
        if (d.every((v) => v <= 0)) { this.index.push(...tri); continue; } if (d.every((v) => v >= 0)) continue;
        const poly: number[] = [];
        for (let k = 0; k < 3; k++) {
          const a = tri[k], b = tri[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3]; if (da <= 0) poly.push(a);
          if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
            const id = a < b ? `${a} ${b}` : `${b} ${a}`; let i = cut.get(id);
            if (i === undefined) { const [p, q, s] = a < b ? [a, b, da / (da - db)] : [b, a, db / (db - da)], row = Array.from({ length: W }, (_, c) => this.row[p * W + c] * (1 - s) + this.row[q * W + c] * s); row[axis] = side * end; cut.set(id, (i = this.loose(row))); }
            poly.push(i);
          }
        }
        for (let k = 2; k < poly.length; k++) this.index.push(poly[0], poly[k - 1], poly[k]);
      }
    }
    return this;
  }
  /** Takes out what sees no sky, in blocks this wide. */
  split(size: number): [Shape, Shape[]] {
    const W = this.width, SKY = this.parts.slice(0, this.parts.findIndex((p) => p[0] === 'aSky')).reduce((s, p) => s + p[1], 0), seen = new Shape(this.parts), deep = new Map<string, Shape>();
    for (let t = 0; t < this.index.length; t += 3) {
      const tri = this.index.slice(t, t + 3), dark = tri.every((i) => this.row[i * W + SKY] < .01), cell = [0, 1, 2].map((k) => Math.floor(this.row[tri[0] * W + k] / size)).join(' ');
      const to = dark ? deep.get(cell) ?? deep.set(cell, new Shape(this.parts)).get(cell)! : seen; to.index.push(...tri.map((i) => to.point(String(i), () => this.row.slice(i * W, i * W + W))));
    }
    return [seen, [...deep.values()]];
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(), n = this.count; let at = 0;
    for (const [name, size] of this.parts) { const d = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) d[i * size + k] = this.row[i * this.width + at + k]; g.setAttribute(name, new BufferAttribute(d, size)); at += size; }
    g.setIndex(new BufferAttribute(Uint32Array.from(this.index), 1)); return g;
  }
}
const PLACE = [['position', 3], ['normal', 3]] as const;
/** What masonry is, by the marks on its grain (the room: base/mat.ts `built`): 1 masonry, 2 hay, 3 a loose rock, 4 the railway's bed, 5 dust the wind has heaped. Told as a number below 0. */
const stoneOf = (x: number, y: number): number => -(y > .75 ? 4 : y > .25 ? 5 : x > .5 ? 2 : x < -.5 ? 3 : 1);

/** Faces of a room shape, one by one: corners, the face's normal, and the grain laid flat on it as metres along and across. */
function faces(g: BufferGeometry, each: (corner: [number, number, number], n: number[], lay: (x: number, y: number, z: number) => [number, number], kind: number, end: number, first: number, runs: [number, number, number] | null) => void): void {
  const P = g.attributes.position, G = g.attributes.grain, I = g.index!.array;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ux = P.getX(b) - P.getX(a), uy = P.getY(b) - P.getY(a), uz = P.getZ(b) - P.getZ(a), vx = P.getX(c) - P.getX(a), vy = P.getY(c) - P.getY(a), vz = P.getZ(c) - P.getZ(a);
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n); if (l < 1e-9) continue; for (let k = 0; k < 3; k++) n[k] /= l;
    const w = G ? G.getW(a) : 0;
    if (w > 0) {
      const x = [G.getX(a), G.getY(a) + 1e-4, G.getZ(a)], m = Math.hypot(...x); for (let k = 0; k < 3; k++) x[k] /= m;
      const y = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]], e = Math.abs(x[0] * n[0] + x[1] * n[1] + x[2] * n[2]), s = Math.min(1, Math.max(0, (e - .75) / .2));
      each([a, b, c], n, (px, py, pz) => [px * x[0] + py * x[1] + pz * x[2], px * y[0] + py * y[1] + pz * y[2]], w, s * s * (3 - 2 * s), t, x as [number, number, number]);
    } else each([a, b, c], n, Math.abs(n[1]) > .7 ? (px, _py, pz) => [px, pz] : Math.abs(n[0]) > Math.abs(n[2]) ? (_px, py, pz) => [pz, py] : (px, py) => [px, py], w < 0 ? stoneOf(G.getX(a), G.getY(a)) : w, 0, t, null);
  }
}
/**
 * The room doesn't draw everything from afar, and neither does the grid: props in the rock and guards along the drops, as in
 * the room, and pieces under half a metre or thinner than a hand (posts, rods, ropes, wires). Those are cut into small blocks,
 * which the cook thins out from 175 m, where a hand is two pixels, and drops by 500 m. Boards that make a wall or a deck
 * together stay, and so does all that glows. Says which block each triangle is in, or ''.
 */
const SMALL = 1, THIN = .2, WIRE = .03;
/** Metres a side. Smaller ones thin out more truly, but a zone may only have so many shapes. */
const BLOCK = 32;
/**
 * The things of one contest as one shape instead of one for each block they stand in, as every shape takes pages of its own. The card measures
 * from a shape's middle: the one shape is gone as many metres sooner as its middle lies from that of the furthest block, so nothing is seen
 * from further off than before. Where that would be more than a tenth of the way, as with the bottles all along the mine, the blocks stay.
 */
export function together(blocks: BufferGeometry[], gone: number): { shape: BufferGeometry; until: number }[] {
  const boxes = blocks.map((g) => { g.computeBoundingBox(); return g.boundingBox!; }), middle = boxes.reduce((all, b) => all.union(b), new Box3()).getCenter(new Vector3());
  const less = Math.max(0, ...boxes.map((b) => b.getCenter(new Vector3()).distanceTo(middle)));
  return blocks.length > 1 && less <= gone / 10 ? [{ shape: mergeGeometries(blocks, false)!, until: gone - less }] : blocks.map((shape) => ({ shape, until: gone }));
}
/** The mines where they see no sky, in blocks of so many metres: nobody sees them from outside. */
const DEEP = 50;
/** Rock and ground, in squares of so many metres. */
const LAND = 125;
/** Whether a face shows a part of the page of prints that has holes: paper torn at its edge, or a stencil's ink with nothing round it. The room leaves those out too. */
function holes(map: Texture): (uv: number[][]) => boolean {
  const canvas = map.image as unknown as { width: number; height: number; getContext(kind: '2d'): { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } } }, { width: W, height: H } = canvas, all = canvas.getContext('2d').getImageData(0, 0, W, H).data, known = new Map<string, boolean>();
  return (uv) => {
    const [u, v] = [0, 1].map((k) => uv.map((p) => p[k])), at = [Math.min(...u) * W, Math.min(...v) * H, Math.max(...u) * W, Math.max(...v) * H].map(Math.round), key = at.join(' '); let is = known.get(key);
    if (is === undefined) { let none = 0; for (let y = at[1]; y < at[3]; y++) for (let x = at[0]; x < at[2]; x++) if (all[(y * W + x) * 4 + 3] < 128) none++; known.set(key, (is = none > (at[2] - at[0]) * (at[3] - at[1]) * .002)); }
    return is;
  };
}
/** Which kind of ground a triangle is that people didn't dig: by how it lies (its corners' rounded normals and its own), and on the flats by the soil (the room: base/grounds.ts, whose ovals end 23 parts in a hundred further out at most). */
const OVALS: [string, number, number, number, number][] = [['soils', 268, 6, 104, 42], ['soils', 148, 228, 50, 46], ['soils', 92, 236, 80, 76], ['slabs', 442, 48, 84, 74], ['corral', 428, 250, 74, 52], ['soils', 338, 104, 82, 76]];
function lying(at: number[][], up: number[], [x, y, z]: number[], road: boolean): string {
  const u = at[1].map((v, k) => v - at[0][k]), v = at[2].map((w, k) => w - at[0][k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], level = n[1] / (Math.hypot(...n) || 1);
  if (Math.max(...up) <= .3 && level <= .4) return 'wall'; if (Math.min(...up) < .75 || level < .55) return 'slope';
  if (Math.abs(x - 228) < 12 && z > 19 && z < 119 && Math.abs(y - 250.5) < 3) return 'street';
  if (y < 39) return road ? 'flat' : 'slabs';
  const soil = y > 199 ? OVALS.find(([, ox, oz, rx, rz]) => Math.hypot((x - ox) / rx, (z - oz) / rz) < 1.24)?.[0] ?? (y > 296 && z > 290 ? 'slabs' : null) : null;
  return soil === 'slabs' && road ? 'flat' : soil ?? 'flat';
}
/** Only rock ends on the line itself. A thing's edge there would count as the top of the land, and the sky would show under it. */
const SHORT = MIDDLE - .02;
function blocks(g: BufferGeometry, rock: boolean, near: number, inner: boolean): (t: number) => string {
  const P = g.attributes.position, C = g.attributes.color, I = g.index!.array, top = Int32Array.from({ length: P.count }, (_, i) => i), same = new Map<string, number>(), root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; };
  for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else top[i] = j; }
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) { const a = root(I[t]), b = root(I[t + k]); top[Math.max(a, b)] = Math.min(a, b); }
  const box = new Map<number, number[]>(), glows = new Set<number>(), area = new Map<number, number>(), open = new Set<number>(), sides = new Map<string, number>();
  for (const i of I) { const r = root(i), p = [P.getX(i), P.getY(i), P.getZ(i)], b = box.get(r); if (!b) box.set(r, [...p, ...p]); else for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[k + 3] = Math.max(b[k + 3], p[k]); } if (Math.max(C.getX(i), C.getY(i), C.getZ(i)) > 1) glows.add(r); }
  for (let t = 0; t < I.length; t += 3) {
    const r = root(I[t]), at = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(P, I[t + k])), corner = [0, 1, 2].map((k) => same.get(at[k].toArray().map((v) => Math.round(v * 500)).join(' '))!);
    area.set(r, (area.get(r) ?? 0) + at[1].sub(at[0]).cross(at[2].sub(at[0])).length() / 2);
    for (let k = 0; k < 3; k++) { const a = corner[k], b = corner[(k + 1) % 3], side = a < b ? `${a} ${b}` : `${b} ${a}`; sides.set(side, (sides.get(side) ?? 0) + 1); }
  }
  for (const [side, n] of sides) if (n % 2) open.add(root(Number(side.split(' ')[0])));
  return (t) => {
    // (how thick it is: its skin over its length is the way round it)
    const r = root(I[t]), b = box.get(r)!, long = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]), small = !glows.has(r) && (long < SMALL || area.get(r)! / long / Math.PI < (open.has(r) ? WIRE : THIN)), size = inner ? 500 : rock || t >= near || small ? BLOCK : 0;
    return size ? [0, 1, 2].map((k) => Math.floor((b[k] + b[k + 3]) / 2 / size)).join(' ') + ` ${size}` : '';
  };
}
/** The room keeps a road's height in the green of a picture, and in its blue how far it is to the road's middle, 12 m from black to white. Both are numbers, which the shader takes to the metre and to the hand, so each gets a picture of its own that nothing rounds. */
function roadPictures(roads: Texture): { roads: Texture; roadHeight: Texture; roadMiddle: Texture } {
  const canvas = roads.image as { width: number; height: number; getContext(kind: '2d'): { getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray } } }, { width, height } = canvas;
  const look = new Uint8Array(canvas.getContext('2d').getImageData(0, 0, width, height).data);
  const alone = (channel: number, name: string): Texture => {
    const out = new Uint8Array(look.length);
    for (let i = 0; i < look.length; i += 4) { out.fill(look[i + channel], i, i + 3); out[i + 3] = 255; look[i + channel] = 0; }
    return exact(table(out, width, height, name));
  };
  const roadHeight = alone(1, 'how high the roads lie'), roadMiddle = alone(2, "how far it is to the road's middle");
  return { roads: table(look, width, height, 'roads'), roadHeight, roadMiddle };
}
/** The room's own tint of all that is built (world/dress.ts). */
const TINT = new Color(0xe5e5e5).r;
const near = (v: number, by = 1000): number => Math.round(v * by);
/** `uv.y` says nothing any more and is 1 on all rock: how loud the beds are the shader works out by place. A value at the points made the cook group the land in another way, and the south rim stood open at 195 m by up to 3.5 m. Set after the cut, which mixes what a new point says. */
const atLine = (s: Shape): Shape => { for (let i = 0; i < s.row.length; i += s.width) s.row[i + 11] = 1; return s; };

export function convert(room: Room, world: Object3D, T: Record<string, Texture>): { report: Report; rock: Mesh[] } {
  const rock: Mesh[] = [];
  const { terrain, scene } = room, report: Report = {}, sky = skyAt(), shade = cliffShade(room), under = buried(room), shed = lampLight(room), light = [0, 0, 0];
  const thrown = thrownOnto(); T.air = airPicture(room, sky, shade, shed); T.thrown = thrownPicture(); Object.assign(T, groundPictures(), roadPictures(terrain.material.uniforms.tRoads.value));
  const made = new Map<string, SurfaceMaterial>();
  const material = (s: Shader, settings: Record<string, any> = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${JSON.stringify(settings, (_k, v) => (v?.isTexture ? v.uuid : v))} ${JSON.stringify(look)}`; let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in T && !(t in settings)).map((t) => [t, T[t]])), ...settings } as any, look as any)));
    return m;
  };
  /** The rock that stands and slopes keeps its beds far away (`far_` in shaders/land.ts); `turns`: the picture of the beds is 512 m high. What stands steep, cliffs and needles, wears its shader in Low graphics
   *  too: with one colour a point they look like melted wax there. Slopes, slabs and soil stay as they were. */
  const rockOf = (what: string): SurfaceMaterial => material(land.lands[what], {}, what === 'wall' || what === 'slope' ? { far: { look: 'mesa', turns: { strata: 1 / 512 } }, ...(what === 'wall' ? { painted: false } : {}) } : {});
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); r.shapes++; r.copies += copies; r.stored += tris; r.placed += tris * copies; };
  /** Whether the mesh at hand throws a shadow in the room, which says so by layers (room/render/shadows.ts), and not at all for low plants, small stones and what stands in the mines. The rock inside
   *  the mines throws one here all the same: it lies under rock that does. */
  const throws = (o: Object3D): boolean => o.layers.isEnabled(LAYER_SHADOW_NEAR) || o.layers.isEnabled(LAYER_SHADOW_FAR);
  let casts = true;
  const add = (name: string, g: BufferGeometry, m: Material): Mesh | null => { if (!g.index!.count) return null; const mesh = new Mesh(g, m); mesh.name = name; if (!casts) castsShadow(mesh, false); world.add(mesh); tell(name, g.index!.count / 3, 1); return mesh; };
  /** Something that is gone from 500 m on. It shrinks into its own middle as it goes. */
  const fading = (name: string, g: BufferGeometry, m: Material): Mesh | null => { g.computeBoundingBox(); const at = g.boundingBox!.getCenter(new Vector3()), mesh = add(name, g.translate(-at.x, -at.y, -at.z), m); if (mesh) { mesh.position.copy(at); far(mesh, 'none'); } return mesh; };

  // ---- the rock, by what it is and how it lies: each kind of ground has a shader of its own (shaders/rock.ts) ----
  const ROCK = [...PLACE, ['color', 4], ['uv', 2], ['aTone', 1], ['aWest', 1], ['aSky', 1], ['aShade', 1]] as const;
  const cuts = Object.fromEntries(SIDES.map((k) => [k, []])) as unknown as Record<Side, Cut[]>, grounds = new Map<string, Shape>(), roads = T.roads.image as unknown as { data: Uint8Array; width: number };
  const road = (x: number, z: number): boolean => { const at = (v: number): number => Math.min(roads.width - 1, Math.max(0, Math.floor(v / 500 * roads.width))); return roads.data[(at(z) * roads.width + at(x)) * 4] > 5; };
  for (const [nth, c] of room.chunks.entries()) {
    const A = c.mesh.geometry.attributes.att, N = c.mesh.geometry.attributes.sn, P = c.positions, I = c.indices;
    for (let t = 0; t < I.length; t += 3) {
      const at = [0, 1, 2].map((k) => { const i = I[t + k] * 3; return [P[i], P[i + 1], P[i + 2]]; }), mid = [0, 1, 2].map((k) => (at[0][k] + at[1][k] + at[2][k]) / 3), made = Math.round(A.getZ(I[t]) * 255);
      const what = made === 5 ? 'channel' : made >= 2 && made <= 4 ? 'under' : lying(at, [0, 1, 2].map((k) => { const i = I[t + k]; return N.getY(i) / (Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) || 1); }), mid, road(mid[0], mid[2]));
      const dark = what === 'under' && [0, 1, 2].every((k) => sky(at[k][0], at[k][1], at[k][2]) < .01), cell = dark ? DEEP : LAND, key = `${what}|${dark ? 'deep' : ''}|${[0, 1, 2].map((k) => (k === 1 && !dark ? 0 : Math.floor(mid[k] / cell))).join()}`;
      let s = grounds.get(key); if (!s) grounds.set(key, (s = new Shape(ROCK)));
      s.index.push(...at.map(([x, y, z], k) => { const i = I[t + k]; return s.point(`${nth} ${i}`, () => {
        const n = [N.getX(i), N.getY(i), N.getZ(i)], l = Math.hypot(...n) || 1; for (let q = 0; q < 3; q++) n[q] /= l;
        shed(x, y, z, n[0], n[1], n[2], light); const back = thrownBack(y, n, A.getY(i), A.getX(i)), stuff = Math.round(A.getZ(i) * 255);
        return [x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, light[0] + back[0], light[1] + back[1], light[2] + back[2], A.getX(i), stuff === 7 ? 0 : stuff, 1, A.getW(i), N.getW(i), sky(x, y, z), shade(x + n[0], y + n[1], z + n[2])];
      }); }));
    }
  }
  for (const [key, s] of grounds) {
    const [what, deep] = key.split('|'); cutsOf(atLine(s.clip()).row, s.width, s.index, cuts);
    const m = (deep ? fading : add)(`${deep ? 'deep ' : ''}${what === 'under' ? 'mine' : 'land'}`, s.geometry(), rockOf(what)); if (m) rock.push(m);
  }
  // ---- the cut at the zone's edge. Outside it the room had more rock, so the light there is made up: open sky, and the sun wherever it reaches ----
  for (const side of SIDES) for (const w of walls(side, cuts[side])) {
    const g = new BufferGeometry(), n = w.points.length / 3, fill = (size: number, at: (i: number, k: number) => number): BufferAttribute => new BufferAttribute(Float32Array.from({ length: n * size }, (_, q) => at(Math.floor(q / size), q % size)), size), P = (i: number, k: number): number => w.points[i * 3 + k] + MIDDLE;
    g.setAttribute('position', new BufferAttribute(Float32Array.from(w.points), 3)); g.setIndex(new BufferAttribute(Uint32Array.from(w.index), 1)); g.computeVertexNormals();
    g.setAttribute('color', fill(4, (_, k) => (k === 3 ? 1 : 0))); g.setAttribute('uv', fill(2, (_, k) => k)); g.setAttribute('aTone', fill(1, () => .5)); g.setAttribute('aWest', fill(1, () => 0));
    g.setAttribute('aSky', fill(1, (i) => (w.mouth ? sky(P(i, 0), P(i, 1), P(i, 2)) : .62))); g.setAttribute('aShade', fill(1, (i) => (w.mouth ? shade(P(i, 0), P(i, 1), P(i, 2)) : 0)));
    // The road ring takes a wall of the zone's for a reason to end its own bank there. It passes over what is called a leaf (tools/world/src/solid.ts).
    const m = add(w.leaf ? 'rock leaf' : w.mouth ? 'canyon mouth' : 'edge', g, rockOf('wall')); if (m) rock.push(m);
  }
  // Not solid: it hangs 61 m up in the cliff, and nobody may stand on it.
  const notch = add('notch', patch(rock.filter((m) => m.name === 'land')), rockOf('wall')); if (notch) solid(notch, false);

  // ---- what stands once: every face its own points, so its normal is its own ----
  const BUILT = [...PLACE, ['color', 4], ['uv', 2], ['aKind', 1], ['aSky', 1], ['aShade', 1], ['aLamp', 1], ['aHue', 1]] as const;
  const painted = material(things.built), limp = apart(painted, 'water and cloth');
  const shapes = new Map<string, { bins: Bins }>();
  const inLode = (x: number, y: number, z: number): boolean => Math.hypot(x - 394, z - 422) < 75 && y < 60;
  /** A foot set a little into the ground asks for the ground's own shade. */
  const shadeOn = (x: number, y: number, z: number): number => { const top = terrain.heightAt(x, z); return shade(x, y < top + .6 && y > top - 4 ? top + .6 : y, z); };
  const inside = (x: number, z: number): boolean => x >= 0 && z >= 0 && x <= 500 && z <= 500;
  /** Shade and lamp light of the faces round one corner: a face takes a neighbour's if nobody could tell them apart. */
  const alike = (known: Map<string, [number, number][]>, at: string, shade: number, lamp: number): [number, number] => {
    const list = known.get(at) ?? known.set(at, []).get(at)!, same = list.find(([s, l]) => Math.abs(s - shade) < .03 && Math.abs(Math.sqrt(l) - Math.sqrt(lamp)) < .02); if (same) return same;
    list.push([shade, lamp]); return [shade, lamp];
  };
  /** Small things stand in one shape for each block of the zone, whatever mesh of the room they come from: a zone may only have so many shapes. */
  const heaps = new Map<string, { name: string; casts: boolean; shape: Shape; sight: number }>(); let nth = 0;
  scene.traverse((o: any) => {
    // (the pieces of the packs come below, each once with a list of its places; here is only what the room draws of them near the eye)
    if (!o.isMesh || !there(o) || o.userData.twin || o.userData.cost === 'packs') return;
    if (o.isSkinnedMesh) return herd(o);
    if (o.matrixWorld.elements[13]) o.geometry = o.geometry.clone().applyMatrix4(o.matrixWorld);
    const g = o.geometry as BufferGeometry, P = g.attributes.position, C = g.attributes.color, u = o.material.uniforms ?? {};
    if (g.attributes.sn) return;
    casts = throws(o);
    if (o.isInstancedMesh) return copies(o);
    if (g.attributes.grain) {
      const tint = u.uTint.value.r, me = nth++, both = new Map<string, Shape>(), hues = new Map<string, Set<number>>(), of = blocks(g, o.userData.rock, o.userData.near, o.userData.sight > 0), known = new Map<string, [number, number][]>(), stray = strays(g, inside);
      faces(g, (tri, n, lay, w, end, first, runs) => {
        const mx = (P.getX(tri[0]) + P.getX(tri[1]) + P.getX(tri[2])) / 3, my = P.getY(tri[0]), mz = (P.getZ(tri[0]) + P.getZ(tri[1]) + P.getZ(tri[2])) / 3; if (!inside(mx, mz) || stray(tri[0])) return;
        const corners = tri.map((i) => [P.getX(i), P.getY(i), P.getZ(i)] as const); if (!/^sump/.test(o.name) && under(corners)) return; // (what floats in a sump rises and falls)
        const soft = o.userData.through?.(corners) ?? isSoft(corners);
        const grain = way(corners, n as [number, number, number], runs, lay), blue = inLode(mx, my, mz), id = soft ? `soft|${of(first)}` : `${blue ? 'lode' : ''}|${of(first)}`, s = both.get(id) ?? both.set(id, heapFor(o, id, me)).get(id)!;
        // the colour of the lamps' light on this face, and at each corner how strong it is
        const lit = corners.map(([x, y, z]) => [...thrown(x, y, z, n, shed(x, y, z, n[0], n[1], n[2], light))]), about = corners.map((c) => hues.get(c.join(' ')) ?? hues.set(c.join(' '), new Set()).get(c.join(' '))!), hue = hueOf([0, 1, 2].map((c) => (lit[0][c] + lit[1][c] + lit[2][c]) / 3), about.flatMap((h) => [...h])); for (const h of about) h.add(hue);
        const face = `${near(n[0], 50)} ${near(n[1], 50)} ${near(n[2], 50)} ${w} ${hue} ${grain ?? 'kept'}`;
        s.index.push(...tri.map((i, q) => s.point(`${me} ${i} ${face}`, () => {
          const x = P.getX(i), y = P.getY(i), z = P.getZ(i), dull = 1 - Math.min(1, Math.max(0, ((C.itemSize > 3 ? C.getW(i) : 0) - .12) / .28)), k = tint * (grain ? 1 : 1 - end * .22 * w * dull);
          return [x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k, C.itemSize > 3 ? C.getW(i) : 0, ...(grain ?? lay(x, y, z)), Math.max(w, -1) + (grain ? 0 : KEPT) + STONE * Math.max(-w - 1, 0), sky(x, y, z), ...alike(known, `${x} ${y} ${z} ${hue}`, shadeOn(x + n[0], y + n[1], z + n[2]), strength(lit[q])), hue];
        })));
      });
      const gone = o.userData.gone as number | undefined, stands: BufferGeometry[] = [];
      for (const [id, s] of both) {
        const [lode, block] = id.split('|'); if (block && lode !== 'soft') continue; const shape = whole(s.clip(SHORT).geometry()); if (lode === 'soft') { if (!block) add('water and cloth', shape, limp); else if (gone) stands.push(shape); else { const m = fading('water and cloth', shape, limp), sight = o.userData.sight as number | undefined; if (m && sight) far(m, 'none', { thin: sight + 20, gone: sight + 45 }); } continue; } add(lode ? 'props of the lode' : 'props', shape, painted);
      }
      if (gone) for (const { shape, until } of together(stands.filter((g) => g.index!.count), gone)) { const m = fading('water and cloth', shape, limp); if (m) far(m, 'none', { thin: until * .7, gone: until }); }
    } else if (o.name === 'river') river(o);
    else if (g.attributes.uv && u.uTint) {
      const map = o.material.userData.map as Texture, cut = holes(map), [s, torn] = [0, 1].map(() => new Shape([...PLACE, ['color', 4], ['uv', 2], ['aSky', 1], ['aShade', 1], ['aLamp', 1], ['aHue', 1]])), U = g.attributes.uv, whole = g.index ? g : g.clone().setIndex([...Array(P.count).keys()]);
      faces(whole, (tri, n) => { if (!inside(P.getX(tri[0]), P.getZ(tri[0]))) return; const lit = tri.map((i) => [...thrown(P.getX(i), P.getY(i), P.getZ(i), n, shed(P.getX(i), P.getY(i), P.getZ(i), n[0], n[1], n[2], light), true)]), hue = hueOf([0, 1, 2].map((c) => (lit[0][c] + lit[1][c] + lit[2][c]) / 3), []), to = cut(tri.map((i) => [U.getX(i), U.getY(i)])) ? torn : s; to.index.push(...tri.map((i, q) => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); return to.loose([x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, C.getX(i), C.getY(i), C.getZ(i), 1, U.getX(i), U.getY(i), sky(x, y, z), shadeOn(x + n[0], y + n[1], z + n[2]), strength(lit[q]), hue]); })); });
      map.colorSpace = SRGBColorSpace; const page = map.image as { width: number; height: number }, size = [page.width, page.height];
      // (Low keeps the words on them: painted on their points they would be blank boards. The bills, which are cut out, wear the same shader and picture there already)
      add('signs', s.geometry(), material(things.sign, { map, size }, { side: 'double', painted: false })); add('bills and stencils', torn.geometry(), material(things.sign, { map, size }, { side: 'double', alpha: 'mask', cutoff: .5 }));
    } else throw new Error(`brasscap: nothing here draws '${o.name || o.parent?.name}'`);
  });
  function heapFor(o: any, id: string, me: number): Shape {
    const [lode, block] = id.split('|'); if (!block || lode === 'soft') return new Shape(BUILT);
    const sight = o.userData.sight > 0 ? o.userData.sight as number : 0, name = sight ? 'rooms to enter' : o.userData.rock ? 'mine props' : 'small props', key = `${name}|${id}|${casts}|${sight ? me : ''}`;
    let h = heaps.get(key); if (!h) heaps.set(key, (h = { name, casts, shape: new Shape(BUILT), sight })); return h.shape;
  }
  for (const h of heaps.values()) {
    casts = h.casts; const m = fading(h.name, whole(h.shape.clip(SHORT).geometry()), painted);
    // (a shop's shelves are seen from its door and its windows, and the room draws them from as near as that)
    if (m && h.sight) far(m, 'none', { thin: h.sight + 20, gone: h.sight + 45 });
  }

  // ---- what stands in many copies ----
  function copies(o: InstancedMesh): void {
    const u = (o.material as any).uniforms, wind = u.uWind.value as number, tint = u.uTint.value.r as number, name = String(o.userData.cost).replace('kind:', ''), m = new Matrix4(), c = new Color(), at: Matrix4[] = [], tints: Color[] = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (!inside(m.elements[12], m.elements[14])) continue; at.push(m.clone().setPosition(m.elements[12] - MIDDLE, m.elements[13] - MIDDLE, m.elements[14] - MIDDLE)); if (o.instanceColor) { o.getColorAt(i, c); tints.push(c.clone()); } }
    if (!at.length) return;
    const shape = shapeOf(o.geometry, name, tint, wind > 0, o.userData.past), bin = shape.bins; bin.casts ||= casts; bin.gone = o.userData.gone;
    at.forEach((x, i) => { bin.at.push(x); if (tints.length) bin.tints[bin.at.length - 1] = tints[i]; });
  }
  for (const p of room.placed) {
    const e = p.m.elements; if (!inside(e[12], e[14])) continue;
    const g = pieceOf(p.name, 0, true); if (!g) throw new Error(`brasscap: no shape for '${p.name}'`);
    const bin = shapeOf(g, p.name, TINT, false, 0).bins; bin.casts ||= !p.low; bin.at.push(p.m.clone().setPosition(e[12] - MIDDLE, e[13] - MIDDLE, e[14] - MIDDLE)); bin.tints[bin.at.length - 1] = new Color(...p.tint);
  }
  /** The cattle at the Lazy K, as they stand when nobody is near. (They nod and switch their tails in the room.) */
  function herd(o: any): void {
    const g = o.geometry as BufferGeometry, all = o.parent.cattle as { indices: Uint16Array[]; feet: Object3D }[], v = new Vector3(), C = g.attributes.color;
    for (const c of all) {
      const at = c.feet.getWorldPosition(new Vector3()); if (!inside(at.x, at.z)) continue;
      const s = new Shape([...PLACE, ['color', 4]]), P = new Map<number, number[]>(), place = (i: number): number[] => { let p = P.get(i); if (!p) { v.fromBufferAttribute(g.attributes.position, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); P.set(i, (p = v.toArray())); } return p; }, I = c.indices[0];
      for (let t = 0; t < I.length; t += 3) { const [a, b, d] = [0, 1, 2].map((k) => new Vector3(...place(I[t + k])) ), n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); if (!n.lengthSq()) continue; for (const k of [0, 1, 2]) { const i = I[t + k], p = place(i); s.index.push(s.loose([p[0] - at.x, p[1] - at.y, p[2] - at.z, ...n.toArray(), C.getX(i), C.getY(i), C.getZ(i), C.itemSize > 3 ? C.getW(i) : 0])); } }
      casts = true; const m = add('longhorn', s.geometry(), material(things.mover, {}, { side: 'double' }))!; m.position.set(at.x - MIDDLE, at.y - MIDDLE, at.z - MIDDLE); far(m, 'none');
    }
  }
  // The room keeps a shape's copies in squares of ground for its own culling; here all of a shape's copies are one list.
  function shapeOf(g: BufferGeometry, name: string, tint: number, plant: boolean, past: number): { bins: Bins } {
    const P = g.attributes.position, id = `${name} ${P.count} ${P.getX(0)} ${P.getY(P.count >> 1)} ${g.index!.count}`; let e = shapes.get(id); if (e) return e;
    const drawn: number[] = [], C = g.attributes.color, s = new Shape(plant ? [...PLACE, ['color', 4]] : [...PLACE, ['color', 4], ['uv', 2], ['aKind', 1]]);
    faces(g, (tri, n, lay, w, end) => { const face = `${near(n[0], 50)} ${near(n[1], 50)} ${near(n[2], 50)} ${w}`; s.index.push(...tri.map((i) => s.point(`${i} ${face}`, () => { const k = tint * (1 - end * .22 * w), a = C.itemSize > 3 ? C.getW(i) : 0, x = P.getX(i), y = P.getY(i), z = P.getZ(i), base = [x, y, z, ...n, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k, a];
      drawn.push(1 / (Math.max([.2126, .7152, .0722].reduce((l, w, c) => l + w * Math.min(1, C.getComponent(i, c) * tint), 0) - .3, 0) * 2 + 1)); return plant ? base : [...base, ...lay(x, y, z), w]; }))); });
    const wind = name.startsWith('dead') ? .006 : /^(grass|bunch|sage)/.test(name) ? .5 : .035;
    shapes.set(id, (e = { bins: { drawn, casts: false, name, g: s.geometry(), plant, wind, wrap: wind === .006 ? .3 : .35, past, at: [], tints: [] } })); return e;
  }
  for (const { bins: b } of shapes.values()) {
    // What is a light, or is made far brighter than its paint, stays as it was.
    const paint = b.g.attributes.color, calm = !b.plant && !(paint.array as Float32Array).some((v) => v > 1) && b.tints.every((t) => t.r <= 2);
    if (calm) b.drawn.forEach((k, i) => paint.setXYZ(i, paint.getX(i) * k, paint.getY(i) * k, paint.getZ(i) * k));
    const mesh = new InstancedMesh(b.g, b.plant ? material(things.plant, { wind: b.wind, wrap: b.wrap }, { side: b.wind === .006 ? 'front' : 'double' }) : material(things.copy, { drawn: calm ? 1 : 0 }), b.at.length);
    b.at.forEach((m, i) => { mesh.setMatrixAt(i, m); if (b.tints.length) mesh.setColorAt(i, b.tints[i] ?? new Color(1, 1, 1)); });
    mesh.name = b.name; if (!b.casts) castsShadow(mesh, false); world.add(mesh); tell(b.plant ? 'plants' : 'copies of things', b.g.index!.count / 3, b.at.length);
    if (b.gone) { far(mesh, 'none', { thin: b.gone * .7, gone: b.gone }); solid(mesh, false); } else if (!b.plant && b.past < 1e8) far(mesh, 'none');
    if (b.plant) kind(mesh, /cottonwood|juniper|mesquite|willow/.test(b.name) ? 'tree' : 'plant'); else if (/stone|pebble/.test(b.name)) kind(mesh, 'rock');
    // Pebbles of 8 cm. In the room nobody bumps into them; as solid things they wedged somebody who fell between a cliff's foot and those lying over it.
    if (b.name === 'stones') solid(mesh, false);
  }

  function river(o: Mesh): void {
    const g = o.geometry, P = g.attributes.position, F = g.attributes.flow, U = g.attributes.uv, u = (o.material as any).uniforms, box = u.uBed.value, bed = u.tBed.value.image as { data: Uint8Array; width: number; height: number }, rgba = new Uint8Array(bed.width * bed.height * 4).fill(255);
    for (let i = 0; i < bed.data.length; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = bed.data[i];
    const s = new Shape([...PLACE, ['uv', 2], ['aFlow', 2], ['aSky', 1]]), I = g.index!.array, ACROSS = 13;     // corners in a row of the room's river
    // (the room draws it from both sides, and its triangles look down)
    for (const i of Array.from(I, (_, k) => I[k - (k % 3) + [0, 2, 1][k % 3]])) s.index.push(s.point(String(i), () => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); 
      // uv: the room counts metres against the current, and across it from -1 to 1. The middle of each row is halfway between its ends.
      const row = i - (i % ACROSS), wide = Math.hypot(P.getX(row + ACROSS - 1) - P.getX(row), P.getZ(row + ACROSS - 1) - P.getZ(row)) / 2;
      return [x - MIDDLE, y - MIDDLE, z - MIDDLE, 0, 1, 0, -U.getY(i), -U.getX(i) * wide, F.getX(i), F.getY(i), sky(x, y, z)]; }));
    add('river', s.clip().geometry(), material(things.river, { bed: table(rgba, bed.width, bed.height, 'bed'), bedAt: [box.x - MIDDLE, box.y - MIDDLE, box.z, box.w] }, { alpha: 'blend' }));
  }
  // What the built things hide of each other and of themselves. The rooms one enters stay as they are, and nothing that leaves by distance hides anything but itself.
  const built = world.children.filter((m): m is Mesh => m instanceof Mesh && !(m instanceof InstancedMesh) && (HIDES.has(m.name) || TRIMS.has(m.name)));
  const houses = world.children.filter((m): m is Mesh => m instanceof Mesh && m.name === 'rooms to enter').map((m) => { const b = new Box3().setFromBufferAttribute(m.geometry.attributes.position as BufferAttribute).translate(m.position.clone().addScalar(MIDDLE)).expandByScalar(.5); return [...b.min.toArray(), ...b.max.toArray()]; }), hidden: number[] = [];
  unseen(built.map((m) => ({ faces: corners(m), stays: HIDES.has(m.name), trim: TRIMS.has(m.name) })), houses).forEach((less, k) => {
    if (!less.size) return; const all = corners(built[k]); for (const t of less) for (let c = 0; c < 9; c++) hidden.push(all[t * 9 + c] - MIDDLE);
    without(built[k].geometry, less); const row = (report['left out, as nobody sees it'] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); row.shapes++; row.stored -= less.size; row.placed -= less.size;
  });
  // (the cook makes solid what is drawn; so that what is solid stays as it was, those faces are one hidden shape that always holds)
  if (hidden.length) { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(hidden), 3)); g.setIndex(Array.from({ length: hidden.length / 3 }, (_, i) => i)); g.computeVertexNormals(); const m = solid(new Mesh(g), { always: true }); m.name = 'solid faces nobody sees'; m.visible = false; world.add(m); }
  return { report, rock };
}
/** What never goes by distance and is closed: it may hide things. And the things of which it is asked whether anybody sees a face. */
const HIDES = new Set(['land', 'mine', 'edge', 'canyon mouth', 'props', 'props of the lode']), TRIMS = new Set(['props', 'props of the lode', 'small props', 'mine props']);
/** Nine numbers a face, in the room's metres. */
function corners(m: Mesh): Float64Array { const P = m.geometry.attributes.position, I = m.geometry.index!.array, at = m.position.toArray(), out = new Float64Array(I.length * 3); for (let i = 0; i < I.length; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = P.getComponent(I[i], c) + at[c] + MIDDLE; return out; }
/** Takes faces out of a shape, by their numbers, and the points only they had. */
function without(g: BufferGeometry, less: Set<number>): void {
  const I = Array.from(g.index!.array).filter((_, i) => !less.has(Math.floor(i / 3))), to = new Map<number, number>(), index = I.map((i) => to.get(i) ?? to.set(i, to.size).get(i)!), from = [...to.keys()];
  for (const [name, a] of Object.entries(g.attributes) as [string, BufferAttribute][]) { const d = new Float32Array(from.length * a.itemSize); from.forEach((i, k) => { for (let c = 0; c < a.itemSize; c++) d[k * a.itemSize + c] = a.getComponent(i, c); }); g.setAttribute(name, new BufferAttribute(d, a.itemSize)); }
  g.setIndex(index);
}
