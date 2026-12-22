// Turns what the room built into what the engine can carry: the room's metres become the zone's, the light it kept in
// volumes and lamp lists goes into the points, and every shape gets the shader that draws its stuff.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, SRGBColorSpace, type Material, type Object3D, type Texture } from 'three';
import { kind, surface, type Shader, type SurfaceMaterial } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import { SIDES, cutsOf, walls, type Cut, type Side } from './edge.ts';
import { airPicture, cliffShade, lampLight, skyAt, table } from './light.ts';
import { cloudTexture, detailTexture } from './room/base/detail.ts';
import { noiseTexture } from './room/render/noiseTex.ts';
import { strataTexture } from './room/world/terrain.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
interface Bins { name: string; g: BufferGeometry; plant: boolean; wind: number; wrap: number; at: Matrix4[]; tints: Color[] }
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
  clip(): this {
    const W = this.width, cut = new Map<string, number>();
    for (const [axis, side] of [[0, 1], [0, -1], [2, 1], [2, -1]] as const) {
      cut.clear(); const from = this.index.splice(0), out = (i: number): number => side * this.row[i * W + axis] - MIDDLE;
      for (let t = 0; t < from.length; t += 3) {
        const tri = [from[t], from[t + 1], from[t + 2]], d = tri.map(out);
        if (d.every((v) => v <= 0)) { this.index.push(...tri); continue; } if (d.every((v) => v >= 0)) continue;
        const poly: number[] = [];
        for (let k = 0; k < 3; k++) {
          const a = tri[k], b = tri[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3]; if (da <= 0) poly.push(a);
          if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
            const id = a < b ? `${a} ${b}` : `${b} ${a}`; let i = cut.get(id);
            if (i === undefined) { const [p, q, s] = a < b ? [a, b, da / (da - db)] : [b, a, db / (db - da)], row = Array.from({ length: W }, (_, c) => this.row[p * W + c] * (1 - s) + this.row[q * W + c] * s); row[axis] = side * MIDDLE; cut.set(id, (i = this.loose(row))); }
            poly.push(i);
          }
        }
        for (let k = 2; k < poly.length; k++) this.index.push(poly[0], poly[k - 1], poly[k]);
      }
    }
    return this;
  }
  geometry(): BufferGeometry {
    const g = new BufferGeometry(), n = this.count; let at = 0;
    for (const [name, size] of this.parts) { const d = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) d[i * size + k] = this.row[i * this.width + at + k]; g.setAttribute(name, new BufferAttribute(d, size)); at += size; }
    g.setIndex(new BufferAttribute(Uint32Array.from(this.index), 1)); return g;
  }
}
const PLACE = [['position', 3], ['normal', 3]] as const;

/** Faces of a room shape, one by one: corners, the face's normal, and the grain laid flat on it as metres along and across. */
function faces(g: BufferGeometry, each: (corner: [number, number, number], n: number[], lay: (x: number, y: number, z: number) => [number, number], kind: number, end: number) => void): void {
  const P = g.attributes.position, G = g.attributes.grain, I = g.index!.array;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]], ux = P.getX(b) - P.getX(a), uy = P.getY(b) - P.getY(a), uz = P.getZ(b) - P.getZ(a), vx = P.getX(c) - P.getX(a), vy = P.getY(c) - P.getY(a), vz = P.getZ(c) - P.getZ(a);
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = Math.hypot(...n); if (l < 1e-9) continue; for (let k = 0; k < 3; k++) n[k] /= l;
    const w = G ? G.getW(a) : 0;
    if (w > 0) {
      const x = [G.getX(a), G.getY(a) + 1e-4, G.getZ(a)], m = Math.hypot(...x); for (let k = 0; k < 3; k++) x[k] /= m;
      const y = [x[1] * n[2] - x[2] * n[1], x[2] * n[0] - x[0] * n[2], x[0] * n[1] - x[1] * n[0]], e = Math.abs(x[0] * n[0] + x[1] * n[1] + x[2] * n[2]), s = Math.min(1, Math.max(0, (e - .75) / .2));
      each([a, b, c], n, (px, py, pz) => [px * x[0] + py * x[1] + pz * x[2], px * y[0] + py * y[1] + pz * y[2]], w, s * s * (3 - 2 * s));
    } else each([a, b, c], n, Math.abs(n[1]) > .7 ? (px, _py, pz) => [px, pz] : Math.abs(n[0]) > Math.abs(n[2]) ? (_px, py, pz) => [pz, py] : (px, py) => [px, py], w, 0);
  }
}
const near = (v: number, by = 1000): number => Math.round(v * by);

export function convert(room: Room, world: Object3D, T: Record<string, Texture>): { report: Report; rock: Mesh[] } {
  const rock: Mesh[] = [];
  const { terrain, scene } = room, report: Report = {}, sky = skyAt(), shade = cliffShade(room), shed = lampLight(room), light = [0, 0, 0];
  T.air = airPicture(room, sky, shade, shed); T.roads = terrain.material.uniforms.tRoads.value;
  const made = new Map<string, SurfaceMaterial>();
  const material = (s: Shader, settings: Record<string, any> = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${JSON.stringify(settings, (_k, v) => (v?.isTexture ? v.uuid : v))} ${JSON.stringify(look)}`; let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in T && !(t in settings)).map((t) => [t, T[t]])), ...settings } as any, look as any)));
    return m;
  };
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, stored: 0, placed: 0 }); r.shapes++; r.copies += copies; r.stored += tris; r.placed += tris * copies; };
  const add = (name: string, g: BufferGeometry, m: Material): Mesh | null => { if (!g.index!.count) return null; const mesh = new Mesh(g, m); mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, 1); return mesh; };

  // ---- the rock, by what it is where: the room asks the first corner of each triangle ----
  const ROCK = [...PLACE, ['color', 4], ['aOpen', 1], ['aEarth', 1], ['aSky', 1], ['aShade', 1]] as const;
  const stuff = [['land', material(land.land)], ['tunnel', material(land.mine)], ['mine', material(land.mine, { hewn: 1 })], ['lode', material(land.lode)]] as const, which = [0, 0, 1, 2, 3, 0];
  const cuts = Object.fromEntries(SIDES.map((k) => [k, []])) as unknown as Record<Side, Cut[]>;
  for (const c of terrain.chunks) {
    const A = c.mesh.geometry.attributes.att, N = c.mesh.geometry.attributes.sn, P = c.positions, I = c.indices, shapes = stuff.map(() => new Shape(ROCK));
    for (let t = 0; t < I.length; t += 3) {
      const s = shapes[which[Math.round(A.getZ(I[t]) * 255)] ?? 0], tri: number[] = [];
      for (let k = 0; k < 3; k++) {
        const i = I[t + k], [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
        tri.push(s.point(String(i), () => {
          const n = [N.getX(i), N.getY(i), N.getZ(i)], l = Math.hypot(...n) || 1; for (let q = 0; q < 3; q++) n[q] /= l;
          shed(x, y, z, n[0], n[1], n[2], light);
          return [x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, ...light, 1, A.getX(i), Math.max(1 - Math.abs(A.getZ(i) * 255 - 1), 0), sky(x, y, z), shade(x + n[0], y + n[1], z + n[2])];
        }));
      }
      s.index.push(tri[0], tri[1], tri[2]);
    }
    shapes.forEach((s, k) => { cutsOf(s.clip().row, s.width, s.index, cuts); const m = add(stuff[k][0], s.geometry(), stuff[k][1]); if (m) rock.push(m); });
  }
  // ---- the cut at the zone's edge. Outside it the room had more rock, so the light there is made up: open sky, and the sun wherever it reaches ----
  for (const side of SIDES) for (const w of walls(side, cuts[side])) {
    const g = new BufferGeometry(), n = w.points.length / 3, fill = (size: number, at: (i: number, k: number) => number): BufferAttribute => new BufferAttribute(Float32Array.from({ length: n * size }, (_, q) => at(Math.floor(q / size), q % size)), size), P = (i: number, k: number): number => w.points[i * 3 + k] + MIDDLE;
    g.setAttribute('position', new BufferAttribute(Float32Array.from(w.points), 3)); g.setIndex(new BufferAttribute(Uint32Array.from(w.index), 1)); g.computeVertexNormals();
    g.setAttribute('color', fill(4, (_, k) => (k === 3 ? 1 : 0))); g.setAttribute('aOpen', fill(1, () => 1)); g.setAttribute('aEarth', fill(1, () => 0));
    g.setAttribute('aSky', fill(1, (i) => (w.mouth ? sky(P(i, 0), P(i, 1), P(i, 2)) : .62))); g.setAttribute('aShade', fill(1, (i) => (w.mouth ? shade(P(i, 0), P(i, 1), P(i, 2)) : 0)));
    const m = add(w.mouth ? 'canyon mouth' : 'edge', g, stuff[0][1]); if (m) rock.push(m);
  }

  // ---- what stands once: every face its own points, so its normal is its own ----
  const BUILT = [...PLACE, ['color', 4], ['uv', 2], ['aKind', 1], ['aSky', 1], ['aShade', 1], ['aLamp', 1]] as const;
  const warm = material(things.built), cool = material(things.built, { lamp: [.28, .5, 1] });
  const shapes = new Map<string, { bins: Bins }>();
  const inLode = (x: number, y: number, z: number): boolean => Math.hypot(x - 394, z - 422) < 75 && y < 60;
  /** A foot set a little into the ground asks for the ground's own shade. */
  const shadeOn = (x: number, y: number, z: number): number => { const top = terrain.heightAt(x, z); return shade(x, y < top + .6 && y > top - 4 ? top + .6 : y, z); };
  const inside = (x: number, z: number): boolean => x >= 0 && z >= 0 && x <= 500 && z <= 500;
  scene.traverse((o: any) => {
    if (!o.isMesh) return;
    const g = o.geometry as BufferGeometry, P = g.attributes.position, C = g.attributes.color, u = o.material.uniforms ?? {};
    if (g.attributes.sn) return;
    if (o.isInstancedMesh) return copies(o);
    if (g.attributes.grain) {
      const tint = u.uTint.value.r, both = [new Shape(BUILT), new Shape(BUILT)];
      faces(g, (tri, n, lay, w, end) => {
        const mx = (P.getX(tri[0]) + P.getX(tri[1]) + P.getX(tri[2])) / 3, my = P.getY(tri[0]), mz = (P.getZ(tri[0]) + P.getZ(tri[1]) + P.getZ(tri[2])) / 3; if (!inside(mx, mz)) return;
        const blue = inLode(mx, my, mz), s = both[blue ? 1 : 0], face = `${near(n[0], 50)} ${near(n[1], 50)} ${near(n[2], 50)} ${w}`;
        s.index.push(...tri.map((i) => s.point(`${i} ${face}`, () => {
          const x = P.getX(i), y = P.getY(i), z = P.getZ(i), dull = 1 - Math.min(1, Math.max(0, ((C.itemSize > 3 ? C.getW(i) : 0) - .12) / .28)), k = tint * (1 - end * .22 * w * dull); shed(x, y, z, n[0], n[1], n[2], light);
          return [x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k, C.itemSize > 3 ? C.getW(i) : 0, ...lay(x, y, z), w, sky(x, y, z), shadeOn(x + n[0], y + n[1], z + n[2]), blue ? Math.max(light[2], light[0]) : light[0]];
        })));
      });
      add('props', both[0].clip().geometry(), warm); add('props of the lode', both[1].clip().geometry(), cool);
    } else if (o.name === 'river') river(o);
    else if (g.attributes.uv && u.uTint) {
      const s = new Shape([...PLACE, ['color', 4], ['uv', 2], ['aSky', 1], ['aShade', 1], ['aLamp', 1]]), U = g.attributes.uv, whole = g.index ? g : g.clone().setIndex([...Array(P.count).keys()]);
      faces(whole, (tri, n) => { if (inside(P.getX(tri[0]), P.getZ(tri[0]))) s.index.push(...tri.map((i) => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); shed(x, y, z, n[0], n[1], n[2], light); return s.loose([x - MIDDLE, y - MIDDLE, z - MIDDLE, ...n, C.getX(i), C.getY(i), C.getZ(i), 1, U.getX(i), U.getY(i), sky(x, y, z), shadeOn(x + n[0], y + n[1], z + n[2]), light[0]]); })); });
      const map = o.material.userData.map as Texture; map.colorSpace = SRGBColorSpace; add('signs', s.geometry(), material(things.sign, { map }, { side: 'double' }));
    } else throw new Error(`brasscap: nothing here draws '${o.name || o.parent?.name}'`);
  });

  // ---- what stands in many copies ----
  function copies(o: InstancedMesh): void {
    const u = (o.material as any).uniforms, wind = u.uWind.value as number, tint = u.uTint.value.r as number, name = String(o.userData.cost).replace('kind:', ''), m = new Matrix4(), c = new Color(), at: Matrix4[] = [], tints: Color[] = [];
    for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (!inside(m.elements[12], m.elements[14])) continue; at.push(m.clone().setPosition(m.elements[12] - MIDDLE, m.elements[13] - MIDDLE, m.elements[14] - MIDDLE)); if (o.instanceColor) { o.getColorAt(i, c); tints.push(c.clone()); } }
    if (!at.length) return;
    const shape = shapeOf(o.geometry, name, tint, wind > 0), bin = shape.bins;
    at.forEach((x, i) => { bin.at.push(x); if (tints.length) bin.tints[bin.at.length - 1] = tints[i]; });
  }
  // The room keeps a shape's copies in squares of ground for its own culling; here all of a shape's copies are one list.
  function shapeOf(g: BufferGeometry, name: string, tint: number, plant: boolean): { bins: Bins } {
    const P = g.attributes.position, id = `${name} ${P.count} ${P.getX(0)} ${P.getY(P.count >> 1)} ${g.index!.count}`; let e = shapes.get(id); if (e) return e;
    const C = g.attributes.color, s = new Shape(plant ? [...PLACE, ['color', 4]] : [...PLACE, ['color', 4], ['uv', 2], ['aKind', 1]]);
    faces(g, (tri, n, lay, w, end) => { const face = `${near(n[0], 50)} ${near(n[1], 50)} ${near(n[2], 50)} ${w}`; s.index.push(...tri.map((i) => s.point(`${i} ${face}`, () => { const k = tint * (1 - end * .22 * w), a = C.itemSize > 3 ? C.getW(i) : 0, x = P.getX(i), y = P.getY(i), z = P.getZ(i), base = [x, y, z, ...n, C.getX(i) * k, C.getY(i) * k, C.getZ(i) * k, a]; return plant ? base : [...base, ...lay(x, y, z), w]; }))); });
    const wind = name.startsWith('dead') ? .006 : /^(grass|bunch|sage)/.test(name) ? .5 : .035;
    shapes.set(id, (e = { bins: { name, g: s.geometry(), plant, wind, wrap: wind === .006 ? .3 : .35, at: [], tints: [] } })); return e;
  }
  for (const { bins: b } of shapes.values()) {
    const mesh = new InstancedMesh(b.g, b.plant ? material(things.plant, { wind: b.wind, wrap: b.wrap }, { side: b.wind === .006 ? 'front' : 'double' }) : material(things.copy), b.at.length);
    b.at.forEach((m, i) => { mesh.setMatrixAt(i, m); if (b.tints.length) mesh.setColorAt(i, b.tints[i] ?? new Color(1, 1, 1)); });
    mesh.name = b.name; world.add(mesh); tell(b.plant ? 'plants' : 'copies of things', b.g.index!.count / 3, b.at.length);
    if (b.plant) kind(mesh, /cottonwood|juniper|mesquite|willow/.test(b.name) ? 'tree' : 'plant'); else if (/stone|pebble/.test(b.name)) kind(mesh, 'rock');
  }

  function river(o: Mesh): void {
    const g = o.geometry, P = g.attributes.position, F = g.attributes.flow, u = (o.material as any).uniforms, box = u.uBed.value, bed = u.tBed.value.image as { data: Uint8Array; width: number; height: number }, rgba = new Uint8Array(bed.width * bed.height * 4).fill(255);
    for (let i = 0; i < bed.data.length; i++) rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = bed.data[i];
    const s = new Shape([...PLACE, ['uv', 2], ['aFlow', 2], ['aSky', 1]]), I = g.index!.array;
    // (the room draws it from both sides, and its triangles look down)
    for (const i of Array.from(I, (_, k) => I[k - (k % 3) + [0, 2, 1][k % 3]])) s.index.push(s.point(String(i), () => { const x = P.getX(i), y = P.getY(i), z = P.getZ(i); return [x - MIDDLE, y - MIDDLE, z - MIDDLE, 0, 1, 0, (x - box.x) * box.z, (z - box.y) * box.w, F.getX(i), F.getY(i), sky(x, y, z)]; }));
    add('river', s.clip().geometry(), material(things.river, { bed: table(rgba, bed.width, bed.height, 'bed') }, { alpha: 'blend' }));
  }
  return { report, rock };
}
