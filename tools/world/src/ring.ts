// Gives a zone its own half of the roads round it: half of each strip, a quarter of each roundabout, and its cliffs.
//
// zones/roads/bend.ts makes a verge, a corner and a cliff from the edge of one square alone, and the middle of every road
// is level at 0. So a zone's half never depends on its neighbour: any two halves meet, however the world is shuffled.
import { PackData, type Pack, type Ref, type Vec3 } from '../../../packages/sdk/src/pack.ts';
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { cornerOf, edgeAt, GAP, needsCliff, PITCH, SIDE, slope, STEP, vergeAt, type Edge } from '../../../zones/roads/bend.ts';
import { lipFor } from './lip.ts';
import { Border, gateHeight, SIDES, type Side } from './solid.ts';

export const HALF = PITCH / 2;
export interface Pieces { strip: OpenPack; round: OpenPack; cliff: OpenPack }
export interface Land { edges: Record<Side, Edge>; corners: { nw: number; ne: number; sw: number; se: number }; ground: Border['ground'] }
export type Colours = Record<Side, Vec3>;

/** What a zone's sides look like to a road. */
export function landOf(open: OpenPack): Land {
  const border = new Border(open), edges = Object.fromEntries(SIDES.map((s) => [s, border.edge(s)])) as Record<Side, Edge>, { north, east, south, west } = edges;
  return { edges, ground: border.ground, corners: { nw: cornerOf(west, -1, north, -1), ne: cornerOf(east, -1, north, 1), sw: cornerOf(west, 1, south, -1), se: cornerOf(east, 1, south, 1) } };
}
/** The gates, by side: how high the land is there, and whether a road can go in. */
export const gatesOf = (land: Land): Record<Side, { height: number | null; open: boolean }> => Object.fromEntries(SIDES.map((s) => [s, gateHeight(land.edges[s])])) as Record<Side, { height: number | null; open: boolean }>;

const endsOf = ({ corners: c }: Land, side: Side): [number, number] => ({ north: [c.nw, c.ne], south: [c.sw, c.se], west: [c.nw, c.sw], east: [c.ne, c.se] } as Record<Side, [number, number]>)[side];
const sideAt = (x: number, z: number): Side => (Math.abs(x) > Math.abs(z) ? (x < 0 ? 'west' : 'east') : z < 0 ? 'north' : 'south');
/** How far the ground of a road piece is lifted at a place in the zone's metres. 0 all along the middle of every road. */
export function lift(land: Land, x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), c = land.corners;
  if (ax > SIDE && az > SIDE) return (z < 0 ? (x < 0 ? c.nw : c.ne) : x < 0 ? c.sw : c.se) * slope(HALF - ax) * slope(HALF - az);
  const side = sideAt(x, z), along = side === 'north' || side === 'south' ? x : z;
  return vergeAt(land.edges[side], endsOf(land, side), along) * slope(HALF - Math.max(ax, az));
}

/** The columns of a cliff piece, in metres along the border. */
const COLUMN = 2.5;
/** How far a cliff would have to climb or fall at a place along a side. */
const climb = (land: Land, side: Side, along: number): number => edgeAt(land.edges[side], along) - vergeAt(land.edges[side], endsOf(land, side), along);
/** Whether a cliff stands at a place: only in the columns that need one. Elsewhere the lip hides what is left. */
function cliffAt(land: Land, side: Side, along: number): boolean {
  const i = Math.floor((along + SIDE) / COLUMN), tall = (k: number): boolean => Math.abs(climb(land, side, k * COLUMN - SIDE)) > STEP;
  return tall(i) || tall(i + 1);
}
/** Where there is a cliff, it is the cliff that ends at the land. The edge of the road piece at a place along a side, straight between its points as the mesh is. */
function ringEdge(land: Land, side: Side, along: number): number {
  if (cliffAt(land, side, along - 0.01) && cliffAt(land, side, along + 0.01)) return edgeAt(land.edges[side], along);
  const i = Math.min(2 * SIDE / COLUMN - 1, Math.floor((along + SIDE) / COLUMN)), t = (along + SIDE) / COLUMN - i, at = (k: number): number => vergeAt(land.edges[side], endsOf(land, side), k * COLUMN - SIDE);
  return at(i) + (at(i + 1) - at(i)) * t;
}
/** A cliff this tall bulges as much as its piece does; a lower one less, or it would lie across the land. */
const BULGE = 4;

/** Quarter turns about y, as whole numbers, so that a border at 281.25 stays exactly there. */
type Turn = 0 | 1 | 2 | 3;
const turnPoint = (t: Turn, x: number, z: number): [number, number] => (t === 0 ? [x, z] : t === 1 ? [z, -x] : t === 2 ? [-x, -z] : [-z, x]);
interface Place { turn: Turn; x: number; z: number }
const STRIPS: Record<Side, Place> = { east: { turn: 0, x: HALF, z: 0 }, west: { turn: 0, x: -HALF, z: 0 }, south: { turn: 3, x: 0, z: HALF }, north: { turn: 3, x: 0, z: -HALF } };
/** The face stands at +31.25 of its piece; here at the border of the zone itself. */
const CLIFFS: Record<Side, Place> = { west: { turn: 0, x: -HALF, z: 0 }, east: { turn: 2, x: HALF, z: 0 }, north: { turn: 3, x: 0, z: -HALF }, south: { turn: 1, x: 0, z: HALF } };
const ROUNDS = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]): Place => ({ turn: 0, x: x * HALF, z: z * HALF }));

/** One corner of a triangle: place, normal, uv. */
type P = number[];
/** Keeps what lies within the zone's own cell. */
function clip(poly: P[], axis: 0 | 2, sign: 1 | -1): P[] {
  const out: P[] = [], over = (p: P): number => sign * p[axis] - HALF;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = over(a), db = over(b);
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), c = a.map((v, k) => v + (b[k] - v) * t); c[axis] = sign * HALF; out.push(c); }
  });
  return out;
}
/** Room between a whole copy and the edge of the cell. */
const CLEAR = 0.01;

/** The zone with its roads, as one pack. `colours` are the land's own, linear, for its verges and cliffs. */
export function addRing(zone: OpenPack, pieces: Pieces, land: Land, colours: Colours): { pack: Pack; data: PackData; notes: string[] } {
  const data = new PackData(), pack = structuredClone(zone.pack), notes: string[] = [];
  copyArrays(pack, zone, data);
  const cliffs = SIDES.filter((s) => needsCliff(land.edges[s], endsOf(land, s)));
  let low = Infinity, high = -Infinity;
  const see = (y: number): void => { low = Math.min(low, y); high = Math.max(high, y); };

  const lay = (from: OpenPack, places: { place: Place; name: string; face?: Side }[]): number[] => {
    const p = from.pack;
    if (p.textures.length || p.lights.length || p.movers.length || p.fields.length) throw new Error(`Road piece ${p.zone.slug} holds more than ground and copies, and this tool would lose it`);
    const same = <T>(list: T[], item: T): number => { const text = JSON.stringify(item), i = list.findIndex((o) => JSON.stringify(o) === text); return i < 0 ? list.push(item) - 1 : i; };
    const shaders = p.shaders.map((s) => same(pack.shaders, s)), materials = p.materials.map((m) => same(pack.materials, m.surface ? { ...m, surface: { ...m.surface, shader: shaders[m.surface.shader] } } : m));
    const shared = new Map<number, number>();
    for (const { place, name, face } of places) p.instances.forEach((g, gi) => {
      const mesh = p.meshes[g.mesh], xf = from.f32(g.xf, 12), tint = g.tint && from.f32(g.tint, 4), solid = p.colliders.find((c) => c.instances === gi) ?? p.colliders.find((c) => c.mesh === g.mesh && c.instances === undefined), n = xf.length / 12;
      const put = (m: number, at: Float32Array, colour?: Float32Array): void => {
        const i = pack.instances.push({ mesh: m, material: materials[g.material], space: 0, xf: data.add(at, 12), ...(colour && { tint: data.add(colour, 4) }), kind: g.kind, ...(g.far && { far: g.far }) }) - 1;
        if (solid) pack.colliders.push({ mesh: m, instances: i, surface: solid.surface });
      };
      if (n > 1) {
        const kept: number[] = [], tints: number[] = [], pos = from.f32(mesh.pos, 3);
        for (let k = 0; k < n; k++) {
          const m = [...xf.subarray(k * 12, k * 12 + 12)], [x, z] = turnPoint(place.turn, m[3], m[11]);
          for (const c of [0, 1, 2]) [m[c], m[8 + c]] = turnPoint(place.turn, m[c], m[8 + c]);
          m[3] = x + place.x; m[11] = z + place.z;
          if (!fits(m, pos)) continue;
          m[7] += lift(land, m[3], m[11]);
          kept.push(...m); if (tint) tints.push(...tint.subarray(k * 4, k * 4 + 4));
          for (let i = 0; i < pos.length; i += 3) see(m[4] * pos[i] + m[5] * pos[i + 1] + m[6] * pos[i + 2] + m[7]);
        }
        if (!kept.length) return;
        let to = shared.get(g.mesh);
        if (to === undefined) { to = pack.meshes.push(copyMesh(mesh, from, data)) - 1; shared.set(g.mesh, to); }
        put(to, Float32Array.from(kept), tint && Float32Array.from(tints));
        return;
      }
      // Ground: laid out in the zone's metres, cut at the middle of the road, then bent.
      const pos = from.f32(mesh.pos, 3), uv = mesh.uv ? from.f32(mesh.uv, 2) : new Float32Array((pos.length / 3) * 2), idx = from.u32(mesh.idx), points: number[] = [], uvs: number[] = [], tris: number[] = [], known = new Map<string, number>();
      const at = (i: number): P => { const w = [0, 1, 2].map((r) => xf[r * 4] * pos[i * 3] + xf[r * 4 + 1] * pos[i * 3 + 1] + xf[r * 4 + 2] * pos[i * 3 + 2] + xf[r * 4 + 3]), [x, z] = turnPoint(place.turn, w[0], w[2]); return [x + place.x, w[1], z + place.z, uv[i * 2], uv[i * 2 + 1]]; };
      const number = (q: P): number => {
        const wide = face === 'west' || face === 'east', c = wide ? 0 : 2, along = q[2 - c], y = q[1], [u, v] = [q[3], q[4]];
        const flat = face ? [...q] : q; if (face) { const border = Math.sign(q[c]) * SIDE; flat[c] = border + (q[c] - border) * Math.min(1, Math.abs(climb(land, face, along)) / BULGE); }
        const x = flat[0], z = flat[2], foot = face ? vergeAt(land.edges[face], endsOf(land, face), along) : 0;
        const Y = face ? foot + y * (edgeAt(land.edges[face], along) - foot) : y + lift(land, x, z), key = [x, Y, z, u, v].map((k) => Math.round(k * 4096)).join();
        let i = known.get(key); if (i === undefined) { i = points.push(x, Y, z) / 3 - 1; uvs.push(u, v); known.set(key, i); see(Y); }
        return i;
      };
      for (let t = 0; t < idx.length; t += 3) {
        let poly = [at(idx[t]), at(idx[t + 1]), at(idx[t + 2])];
        if (face) { const c = face === 'west' || face === 'east' ? 2 : 0; if (!cliffAt(land, face, (poly[0][c] + poly[1][c] + poly[2][c]) / 3)) continue; }
        for (const axis of [0, 2] as const) for (const sign of [1, -1] as const) poly = clip(poly, axis, sign);
        for (let k = 2; k < poly.length; k++) { const tri = [number(poly[0]), number(poly[k - 1]), number(poly[k])]; if (area(points, tri) > 1e-5) tris.push(...tri); }
      }
      if (!tris.length) return;
      const pos2 = Float32Array.from(points), m = pack.meshes.push({ name: `${mesh.name}, ${name}`, pos: data.add(pos2, 3), idx: data.add(Uint32Array.from(tris), 1), nrm: data.add(normals(pos2, tris), 3), uv: data.add(Float32Array.from(uvs), 2) }) - 1;
      let colour = tint && Float32Array.from(tint);
      if (/verge|cliff/.test(mesh.name)) { const [x, , z] = middle(points, tris), sides: Side[] = face ? [face] : Math.min(Math.abs(x), Math.abs(z)) > SIDE ? [x < 0 ? 'west' : 'east', z < 0 ? 'north' : 'south'] : [sideAt(x, z)]; colour = Float32Array.from([0, 1, 2].map((k) => sides.reduce((a, s) => a + colours[s][k], 0) / sides.length).concat(1)); }
      put(m, Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), colour);
    });
    return materials;
  };
  const looks = lay(pieces.strip, SIDES.map((s) => ({ place: STRIPS[s], name: s })));
  lay(pieces.round, ROUNDS.map((place) => ({ place, name: `${place.z < 0 ? 'north' : 'south'}-${place.x < 0 ? 'west' : 'east'} corner` })));
  if (cliffs.length) lay(pieces.cliff, cliffs.map((s) => ({ place: CLIFFS[s], name: s, face: s })));

  const strip = pieces.strip.pack, verge = strip.instances.find((g) => strip.meshes[g.mesh].name.startsWith('verge'));
  if (!verge) throw new Error('The strip has no verge');
  for (const s of SIDES) {
    const lip = lipFor(s, (along) => ringEdge(land, s, along), land.ground);
    if (!lip.tris.length) continue;
    for (let i = 1; i < lip.pos.length; i += 3) see(lip.pos[i]);
    const up = Float32Array.from(lip.pos, (_, i) => (i % 3 === 1 ? 1 : 0));
    const m = pack.meshes.push({ name: `lip, ${s}`, pos: data.add(Float32Array.from(lip.pos), 3), idx: data.add(Uint32Array.from(lip.tris), 1), nrm: data.add(up, 3), uv: data.add(Float32Array.from(lip.uv), 2) }) - 1;
    pack.instances.push({ mesh: m, material: looks[verge.material], space: 0, xf: data.add(Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), 12), tint: data.add(Float32Array.of(...colours[s], 1), 4), kind: verge.kind });
  }

  const grown = (b: readonly number[]): Pack['zone']['bounds'] => [Math.min(b[0], -HALF), Math.min(b[1], low), Math.min(b[2], -HALF), Math.max(b[3], HALF), Math.max(b[4], high), Math.max(b[5], HALF)];
  pack.zone.bounds = grown(pack.zone.bounds); pack.spaces[0].box = grown(pack.spaces[0].box);
  if (pack.zone.bounds.some((v, k) => k % 3 !== 1 && Math.abs(v) > HALF)) notes.push(`It reaches past its own cell: ${pack.zone.bounds.map((v) => v.toFixed(2)).join(', ')}.`);
  notes.push(cliffs.length ? `Cliffs on the ${cliffs.join(', ')}.` : 'No cliffs needed.');
  const gates = gatesOf(land), shut = SIDES.filter((s) => !gates[s].open);
  if (shut.length) notes.push(`No road can go in on the ${shut.map((s) => `${s} (${gates[s].height === null ? 'no ground there' : `the land is at ${gates[s].height!.toFixed(2)} m`})`).join(', ')}.`);
  return { pack, data, notes };
}

/** Whether a copy belongs to this cell. One that would cross the middle of the road is cut short, or moved a little. */
function fits(m: number[], pos: Float32Array): boolean {
  if (Math.abs(m[3]) > HALF + 1e-3 || Math.abs(m[11]) > HALF + 1e-3) return false;
  let lx = 0, lz = 0; for (let i = 0; i < pos.length; i += 3) { lx = Math.max(lx, Math.abs(pos[i])); lz = Math.max(lz, Math.abs(pos[i + 2])); }
  // A post in the very middle of a roundabout has an arm to each corner: its own zone is the one it points into.
  if (Math.abs(m[3]) > HALF - 1e-3 && Math.abs(m[11]) > HALF - 1e-3) {
    if (m[0] * Math.sign(m[3]) > 0 || m[8] * Math.sign(m[11]) > 0) return false;
    // The foot is 0.13 m round, and the cook measures its box, corners and all.
    const foot = 0.13 * Math.SQRT2 + CLEAR; m[3] -= Math.sign(m[3]) * foot; m[11] -= Math.sign(m[11]) * foot;
    return true;
  }
  for (const r of [0, 8]) {
    const c = m[r + 3], sign = Math.sign(c) || 1, reach = Math.abs(m[r]) * lx + Math.abs(m[r + 2]) * lz, over = Math.abs(c) + reach - (HALF - CLEAR);
    if (over <= 0) continue;
    // Shorten it along its own z by what sticks out, and move its middle back by half of that.
    const step = m[r + 2] * sign, cut = Math.abs(step) * lz * 2;
    if (cut > over) { const keep = 1 - over / cut, back = ((1 - keep) * lz * (step > 0 ? -1 : 1)); m[3] += m[2] * back; m[11] += m[10] * back; for (const k of [2, 6, 10]) m[k] *= keep; if (keep < 0.1) return false; }
    else m[r + 3] -= sign * over;
  }
  return true;
}

function area(p: number[], [a, b, c]: number[]): number {
  const u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]);
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
}
function middle(p: number[], tris: number[]): number[] { const s = [0, 0, 0]; for (const i of tris) for (const k of [0, 1, 2]) s[k] += p[i * 3 + k] / tris.length; return s; }
/** Smooth normals, shared by points in one place whatever their uv. */
function normals(p: Float32Array, tris: number[]): Float32Array {
  const sums = new Map<string, number[]>(), key = (i: number): string => [0, 1, 2].map((k) => Math.round(p[i * 3 + k] * 1024)).join(), out = new Float32Array(p.length);
  for (let t = 0; t < tris.length; t += 3) {
    const [a, b, c] = tris.slice(t, t + 3), u = [0, 1, 2].map((k) => p[b * 3 + k] - p[a * 3 + k]), v = [0, 1, 2].map((k) => p[c * 3 + k] - p[a * 3 + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c]) { const s = sums.get(key(i)); if (s) n.forEach((x, k) => { s[k] += x; }); else sums.set(key(i), [...n]); }
  }
  for (let i = 0; i < p.length / 3; i++) { const n = sums.get(key(i)) ?? [0, 1, 0], l = Math.hypot(...n) || 1; for (const k of [0, 1, 2]) out[i * 3 + k] = n[k] / l; }
  return out;
}

const copyRef = (r: Ref, per: number, kind: 'f' | 'u' | 'b', from: OpenPack, to: PackData): Ref => (kind === 'f' ? to.add(from.f32(r, per), per) : kind === 'u' ? to.add(from.u32(r), 1) : to.add(from.u8(r, per), per));
function copyMesh(m: Pack['meshes'][number], from: OpenPack, to: PackData): Pack['meshes'][number] {
  const f = (r: Ref, per: number): Ref => copyRef(r, per, 'f', from, to);
  return { ...m, pos: f(m.pos, 3), idx: copyRef(m.idx, 1, 'u', from, to), ...(m.nrm && { nrm: f(m.nrm, 3) }), ...(m.uv && { uv: f(m.uv, 2) }), ...(m.col && { col: f(m.col, 4) }), ...(m.extra && { extra: m.extra.map((e) => ({ ...e, data: f(e.data, e.size) })) }) };
}
/** Moves every array a pack refers to into new data. */
function copyArrays(p: Pack, from: OpenPack, to: PackData): void {
  const f = (r: Ref, per: number): Ref => copyRef(r, per, 'f', from, to), b = (r: Ref, per: number): Ref => copyRef(r, per, 'b', from, to);
  p.meshes = p.meshes.map((m) => copyMesh(m, from, to));
  for (const t of p.textures) t.rgba = b(t.rgba, 4);
  for (const g of p.instances) { g.xf = f(g.xf, 12); if (g.tint) g.tint = f(g.tint, 4); }
  for (const s of p.spaces) if (s.grade) s.grade = b(s.grade, 4);
  for (const m of p.movers) m.keys = f(m.keys, 8);
  for (const x of p.fields) { x.height = f(x.height, 1); x.density = b(x.density, 1); if (x.tint) x.tint = b(x.tint, 4); if (x.tall) x.tall = b(x.tall, 1); }
  for (const r of p.routes) r.pts = f(r.pts, 3);
}
