// Gives a zone its own half of the roads round it: half of each strip, a quarter of each roundabout, and its cliffs.
//
// zones/roads/bend.ts makes a verge, a corner and a cliff from the edge of one square alone, and the middle of every road
// is level at 0. So a zone's half never depends on its neighbour: any two halves meet, however the world is shuffled.
import { aside, clad, lowBank, round, wornBy } from './clad.ts';
import { facets, flankFor, type Upright } from './flank.ts';
import { Room } from './faults.ts';
import { underpass, UNDER } from './underpass.ts';
import { bare, drop, green, veil } from './drop.ts';
import { landAt, plainWear, rimOf, stairs, tongue, TONGUE, wearOf } from './tongue.ts';
import { PackData, type Pack, type Ref, type Vec3 } from '../../../packages/sdk/src/pack.ts';
import type { OpenPack } from '../../../packages/sdk/src/read.ts';
import { ashore, cornerOf, edgeAt, GAP, hollowed, needsCliff, PITCH, SIDE, slope, STEP, vergeAt, VOID, type Edge } from '../../../zones/roads/bend.ts';
import { bankFor, crossing, GATE, IN, LEAN, SPIKE } from './bank.ts';
import { cutLand, Rim, type Seg } from './rim.ts';
import { Border, gateHeight, SIDES, type Side } from './solid.ts';
import { Curtain } from './curtain.ts';

export const HALF = PITCH / 2;
export interface Pieces { strip: OpenPack; round: OpenPack; cliff: OpenPack }
export interface Land { edges: Record<Side, Edge>; /** The same for the verges, which go no lower than the shore. */ verges: Record<Side, Edge>; corners: { nw: number; ne: number; sw: number; se: number }; ground: Border['ground']; /** The same, for a zone of islands as well, whose `ground` is nowhere: its islands stand over the border as they like, and the ring takes no notice. */ isle: Border['ground']; curtain: Curtain; rim: Rim; /** Bridges hang out of its gates: nothing drives in, and the verge lies under them. */ barred: boolean }
export type Colours = Record<Side, Vec3>;

/** What a zone's sides look like to a road. `shore`: how far down a verge runs where the zone ends in water. `hollow`: how
 * deep the verge lies at the gates of a zone whose own bridges hang out of them over the strip. */
export function landOf(open: OpenPack, shore?: number, hollow?: number): Land {
  // A zone whose bridges hang out of its gates is a zone of islands. Nothing of the ring goes in under them or up to them: the bank stands on the border and falls from there into the air.
  const border = new Border(open), air = hollow !== undefined, bare = air ? { ...open, pack: { ...open.pack, instances: [] } } : open, edges = Object.fromEntries(SIDES.map((s) => [s, air ? border.edge(s).map(() => VOID) : border.edge(s)])) as Record<Side, Edge>, verges = Object.fromEntries(SIDES.map((s) => [s, hollowed(ashore(levelled(edges[s]), shore), hollow)])) as Record<Side, Edge>, { north, east, south, west } = verges;
  return { barred: air, edges, verges, ground: air ? () => null : border.ground, isle: border.ground, curtain: new Curtain(bare), rim: new Rim(bare), corners: { nw: cornerOf(west, -1, north, -1), ne: cornerOf(east, -1, north, 1), sw: cornerOf(west, 1, south, -1), se: cornerOf(east, 1, south, 1) } };
}
/** Beside a gate, only what is this much higher or lower is a wall: a verge climbs or falls to anything less, as ever. */
const WALLED = 3;
/** The verge's edge at an open gate: level as far as the road that turns in there is wide, 4.28 m to each side. The readings stand 2.5 m
 *  apart, so where the zone's own way in is a cut only 8 m wide, the next ones lay on top of its walls and pulled the road up. */
const levelled = (edge: Edge): Edge => { const { height, open } = gateHeight(edge), mid = (edge.length - 1) / 2; return open ? edge.map((y, i) => (Math.abs(i - mid) === 2 && Math.abs((y ?? VOID) - height!) > WALLED ? height : y)) : edge; };
/** The gates, by side: how high the land is there, and whether a road can go in. */
export const gatesOf = (land: Land): Record<Side, { height: number | null; open: boolean }> => Object.fromEntries(SIDES.map((s) => [s, gateHeight(land.edges[s])])) as Record<Side, { height: number | null; open: boolean }>;

const endsOf = ({ corners: c }: Land, side: Side): [number, number] => ({ north: [c.nw, c.ne], south: [c.sw, c.se], west: [c.nw, c.sw], east: [c.ne, c.se] } as Record<Side, [number, number]>)[side];
const sideAt = (x: number, z: number): Side => (Math.abs(x) > Math.abs(z) ? (x < 0 ? 'west' : 'east') : z < 0 ? 'north' : 'south');
/** How far the ground of a road piece is lifted at a place in the zone's metres. 0 all along the middle of every road. */
export function lift(land: Land, x: number, z: number): number {
  const ax = Math.abs(x), az = Math.abs(z), c = land.corners;
  if (ax > SIDE && az > SIDE) return (z < 0 ? (x < 0 ? c.nw : c.ne) : x < 0 ? c.sw : c.se) * slope(HALF - ax) * slope(HALF - az);
  const side = sideAt(x, z), along = side === 'north' || side === 'south' ? x : z;
  return vergeAt(land.verges[side], endsOf(land, side), along) * slope(HALF - Math.max(ax, az));
}

/** The readings of a land's edge stand this far apart. */
const COLUMN = 2.5;
/** Where a cliff ends at a point of the land's, the two readings of its height differ by less. */
const TOP = 3;
/** Between two readings the land may have a peak. Where it has only one edge, that is surely it. */
const PEAK = 10;
/** A cliff behind part of a wall of the zone's own stands this much further in, so that the two never share a plane. */
const BEHIND = 0.4;
/** The readings of the land's edge are off by a few centimetres. Walls are looked for this much below it. */
const UNDER_EDGE = 0.1;
/** Only so many readings in a row lean out to the land's edge, and only from so far behind it. */
const LEANS = 10, REACHES = 3;
/** Where the land falls away behind its edge, the leaning part is this much taller than the land needs to cover it, and takes at most this share of the cliff. */
const STEEPER = 3.0, SHARE = 0.7;
/**
 * The cliffs of a side, by reading: how high each ends, and how far in it stands. One is needed where the verge ends away from
 * the land and the zone has no closed wall of its own; it goes on to the next reading either way, so it leaves no gap beside one.
 */
export function cliffsOf(land: Land, side: Side): ({ top: number; back: number } | null)[] {
  const wide = side === 'west' || side === 'east', d = (side === 'west' || side === 'north' ? -1 : 1) * (SIDE - 0.05);
  // Beside a reading as well: walls end anywhere. Just under the verge the lip does it.
  const closed = (s: number) => (e: number): boolean => {
    const a = Math.max(0.05 - SIDE, Math.min(SIDE - 0.05, s + e)), foot = vergeAt(land.verges[side], endsOf(land, side), a), top = (wide ? land.ground(d, a) : land.ground(a, d)) ?? edgeAt(land.edges[side], a);
    return Math.abs(top - foot) <= STEP || land.curtain.closed(side, a, top > foot ? foot : land.curtain.below(side, a, foot, 11) ?? foot, top);
  };
  const all = Array.from({ length: 2 * SIDE / COLUMN + 1 }, (_, k) => {
    const s = k * COLUMN - SIDE, foot = vergeAt(land.verges[side], endsOf(land, side), s), top = edgeAt(land.edges[side], s);
    // At the gate nothing stands up, where a road can go in.
    if (Math.abs(s) <= GATE && Math.abs(top - foot) <= STEP) return { s, foot, top, need: false };
    return { s, foot, top, need: Math.abs(top - foot) > STEP && ![-1.2, -0.6, 0, 0.6, 1.2].every(closed(s)) };
  });
  return all.map(({ s, foot, top }, k) => {
    if (!all.slice(Math.max(0, k - 1), k + 2).some((r) => r.need) || (Math.abs(s) <= GATE && Math.abs(top - foot) <= STEP)) return null;
    // Beside it the land's edge may be lower. What a level line meets above that is the land's own slope, and no wall.
    const own = [-COLUMN, 0, COLUMN].map((e) => { const edge = edgeAt(land.edges[side], Math.max(-SIDE, Math.min(SIDE, s + e))), to = top > foot ? Math.min(top, edge - UNDER_EDGE) : Math.max(top, edge + UNDER_EDGE); return (to - foot) * (top - foot) > 0 ? land.curtain.depth(side, s + e, foot, to) : null; }).filter((d) => d !== null), near = Math.min(...own.map((d) => d[0])), far = Math.max(...own.map((d) => d[1]));
    // Under the verge one looks from the land: there a cliff further in would stand before the zone's wall, inside the land. On the line it's behind it.
    if (top < foot) return { top, back: IN };
    // Where the land ends right on the line the cliff ends there too: a wall that far in is behind it, and in nobody's plane.
    const edge = land.rim.height(side, s, top);
    return { top, back: far > -BEHIND && !(near >= BEHIND && edge !== null && Math.abs(edge - top) <= TOP) ? Math.max(0, far) + BEHIND : IN };
  });
}

/** The height of the ring's own edge at a place along a side: straight between its points. */
export const vergeOf = (land: Land) => (side: Side, along: number): number => { const u = (along + SIDE) / COLUMN, k = Math.min(2 * SIDE / COLUMN - 1, Math.floor(u)), at = (i: number): number => vergeAt(land.verges[side], endsOf(land, side), i * COLUMN - SIDE); return at(k) + (at(k + 1) - at(k)) * (u - k); };

/** Quarter turns about y, as whole numbers, so that a border at 281.25 stays exactly there. */
type Turn = 0 | 1 | 2 | 3;
const turnPoint = (t: Turn, x: number, z: number): [number, number] => (t === 0 ? [x, z] : t === 1 ? [z, -x] : t === 2 ? [-x, -z] : [-z, x]);
interface Place { turn: Turn; x: number; z: number }
const STRIPS: Record<Side, Place> = { east: { turn: 0, x: HALF, z: 0 }, west: { turn: 0, x: -HALF, z: 0 }, south: { turn: 3, x: 0, z: HALF }, north: { turn: 3, x: 0, z: -HALF } };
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
/** The verge takes over the land's edge where the two are no further apart than this. */
const MEET = 0.6;
/** Where the road ends and its kerb begins, how broad a kerb is, and half of what turns in at a gate (zones/roads/parts/shape.ts). */
const ROAD = 7.5, KERB = .28, TURN = 4;
/** The part of a ground with only these triangles, and only the points they use. */
function only(points: readonly number[], uvs: readonly number[], tris: readonly number[], turned: readonly number[] = []): { points: number[]; uvs: number[]; turned: number[]; tris: number[] } {
  const known = new Map<number, number>(), out = { points: [] as number[], uvs: [] as number[], turned: [] as number[], tris: [] as number[] };
  for (const i of tris) { let k = known.get(i); if (k === undefined) { known.set(i, (k = known.size)); out.points.push(...points.slice(i * 3, i * 3 + 3)); out.uvs.push(...uvs.slice(i * 2, i * 2 + 2)); if (turned.length) out.turned.push(...turned.slice(i * 3, i * 3 + 3)); } out.tris.push(k); }
  return out;
}
/** Room between a whole copy and the edge of the cell. */
const CLEAR = 0.01;
/** A zone whose land has a material of this name wants it on its verges and cliffs too: a mist of its own must not end at the land's edge. It has to use the points' colours. */
export const DRESS = 'land-and-verges';
/** The same for a zone that wants only its verges in it, and its cliffs in stone: a material that is laid on from above has nothing to say on an upright wall. */
export const BANKS = 'land-and-banks';

/** The zone with its roads, as one pack. `colours` are the land's own, linear, for its verges and cliffs. */
export function addRing(zone: OpenPack, pieces: Pieces, land: Land, colours: Colours): { pack: Pack; data: PackData; notes: string[]; first: number; verge: ReturnType<typeof vergeOf> } {
  const whole = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), data = new PackData(), pack = structuredClone(zone.pack), first = pack.instances.length, notes: string[] = [];
  delete pack.zone.cliffs; // they are worn here, and nobody after this asks
  const before = new Set([...refsOf(zone.pack), ...refsOf(pack)]);
  copyArrays(pack, zone, data);
  const stand = Object.fromEntries(SIDES.map((s) => [s, cliffsOf(land, s)])) as Record<Side, ReturnType<typeof cliffsOf>>, cliffs = SIDES.filter((s) => stand[s].some(Boolean)), walled = SIDES.filter((s) => !stand[s].some(Boolean) && needsCliff(land.edges[s], endsOf(land, s), land.verges[s]));
  let low = Infinity, high = -Infinity;
  const see = (y: number): void => { low = Math.min(low, y); high = Math.max(high, y); };

  // Ground of the pieces, held back until the banks have said where its edge needs more points.
  interface Ground { mesh: string; points: number[]; uvs: number[]; turned: number[]; tris: number[]; put: (mesh: number) => void }
  const grounds: Ground[] = [];
  const lay = (from: OpenPack, places: { place: Place; name: string }[]): number[] => {
    const p = from.pack;
    if (p.textures.length || p.lights.length || p.movers.length || p.fields.length) throw new Error(`Road piece ${p.zone.slug} holds more than ground and copies, and this tool would lose it`);
    const same = <T>(list: T[], item: T): number => { const text = JSON.stringify(item), i = list.findIndex((o) => JSON.stringify(o) === text); return i < 0 ? list.push(item) - 1 : i; };
    const shaders = p.shaders.map((s) => same(pack.shaders, s)), materials = p.materials.map((m) => same(pack.materials, m.surface ? { ...m, surface: { ...m.surface, shader: shaders[m.surface.shader] } } : m));
    const shared = new Map<number, number>();
    for (const { place, name } of places) p.instances.forEach((g, gi) => {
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
      const pos = from.f32(mesh.pos, 3), uv = mesh.uv ? from.f32(mesh.uv, 2) : new Float32Array((pos.length / 3) * 2), idx = from.u32(mesh.idx), own = /kerb/.test(mesh.name) && mesh.nrm ? from.f32(mesh.nrm, 3) : null, points: number[] = [], uvs: number[] = [], turned: number[] = [], tris: number[] = [], known = new Map<string, number>();
      const at = (i: number): P => { const w = [0, 1, 2].map((r) => xf[r * 4] * pos[i * 3] + xf[r * 4 + 1] * pos[i * 3 + 1] + xf[r * 4 + 2] * pos[i * 3 + 2] + xf[r * 4 + 3]), [x, z] = turnPoint(place.turn, w[0], w[2]), n = own ? own.subarray(i * 3, i * 3 + 3) : [0, 0, 0], [nx, nz] = turnPoint(place.turn, n[0], n[2]); return [x + place.x, w[1], z + place.z, uv[i * 2], uv[i * 2 + 1], nx, n[1], nz]; };
      const number = (q: P): number => {
        const [x, y, z, u, v, ...n] = q, Y = y + lift(land, x, z), key = [x, Y, z, u, v, ...n].map((k) => Math.round(k * 4096)).join();
        let i = known.get(key); if (i === undefined) { i = points.push(x, Y, z) / 3 - 1; uvs.push(u, v); turned.push(...n); known.set(key, i); see(Y); }
        return i;
      };
      for (let t = 0; t < idx.length; t += 3) {
        let poly = [at(idx[t]), at(idx[t + 1]), at(idx[t + 2])];
        for (const axis of [0, 2] as const) for (const sign of [1, -1] as const) poly = clip(poly, axis, sign);
        for (let k = 2; k < poly.length; k++) { const tri = [number(poly[0]), number(poly[k - 1]), number(poly[k])]; if (area(points, tri) > 1e-5) tris.push(...tri); }
      }
      if (!tris.length) return;
      let colour = tint && Float32Array.from(tint);
      if (/verge/.test(mesh.name)) { const [x, , z] = middle(points, tris), sides: Side[] = Math.min(Math.abs(x), Math.abs(z)) > SIDE ? [x < 0 ? 'west' : 'east', z < 0 ? 'north' : 'south'] : [sideAt(x, z)]; colour = Float32Array.from([0, 1, 2].map((k) => sides.reduce((a, s) => a + colours[s][k], 0) / sides.length).concat(1)); }
      // No road turns in where a bridge hangs: that piece of it is grass like the rest, and has no kerbs.
      if (land.barred && /^(asphalt|kerb)$/.test(mesh.name)) {
        const mouth: number[] = [], road: number[] = [], inside = (i: number): boolean => { const ax = Math.abs(points[i * 3]), az = Math.abs(points[i * 3 + 2]); return HALF - Math.max(ax, az) > ROAD + (mesh.name === 'kerb' ? 0 : KERB) - 1e-3 && Math.min(ax, az) < TURN + KERB + 1e-3; };
        for (let t = 0; t < tris.length; t += 3) { const tri = tris.slice(t, t + 3); (tri.every(inside) ? mouth : road).push(...tri); }
        if (mouth.length && mesh.name === 'asphalt') {
          const green = p.instances.findIndex((v) => p.meshes[v.mesh].name.startsWith('verge')), m = middle(points, mouth), { points: P2, uvs: U2, tris: T2 } = only(points, uvs, mouth);
          grounds.push({ mesh: `verge mouth, ${name}`, points: P2, uvs: U2, turned: [], tris: T2, put: (k) => { const i = pack.instances.push({ mesh: k, material: materials[p.instances[green].material], space: 0, xf: data.add(whole, 12), tint: data.add(Float32Array.of(...colours[sideAt(m[0], m[2])], 1), 4), kind: p.instances[green].kind }) - 1; pack.colliders.push({ mesh: k, instances: i, surface: 'grass' }); } });
        }
        if (mouth.length) { const left = only(points, uvs, road, turned); grounds.push({ mesh: `${mesh.name}, ${name}`, points: left.points, uvs: left.uvs, turned: left.turned, tris: left.tris, put: (k) => put(k, whole, colour) }); return; }
      }
      grounds.push({ mesh: `${mesh.name}, ${name}`, points, uvs, turned, tris, put: (m) => put(m, Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0), colour) });
    });
    return materials;
  };
  const looks = lay(pieces.strip, SIDES.map((s) => ({ place: STRIPS[s], name: s })));
  lay(pieces.round, ROUNDS.map((place) => ({ place, name: `${place.z < 0 ? 'north' : 'south'}-${place.x < 0 ? 'west' : 'east'} corner` })));

  const strip = pieces.strip.pack, verge = strip.instances.find((g) => strip.meshes[g.mesh].name.startsWith('verge'));
  if (!verge) throw new Error('The strip has no verge');
  // Of the cliff piece only the rock's look is used: every bank makes its own shape.
  const rocks = pieces.cliff.pack, rock = cliffs.length ? lay(pieces.cliff, [])[rocks.instances[0].material] : -1;
  /** The points of what is made here, by mesh. */
  const shapes = new Map<number, number[]>();
  const add = (name: string, points: number[], uvs: number[], tris: number[], nrm: Float32Array): number => { const m = pack.meshes.push({ name, pos: data.add(Float32Array.from(points), 3), idx: data.add(Uint32Array.from(tris), 1), nrm: data.add(nrm, 3), uv: data.add(Float32Array.from(uvs), 2) }) - 1; shapes.set(m, points); return m; };
  const worn = cliffs.length ? wornBy(zone) : null, room = new Room(zone, land.ground), stones: string[] = [];
  const rims = {} as Record<Side, [number, number, (number | null)?][]>, wanted = new Map<Seg, Set<number>>();
  // How tall the leaning part has to be, to stay under land that falls away behind its edge.
  const neckAt = (s: Side, along: number, back: number, top: number): number | null => {
    let tall = LEAN;
    for (let d = 0.1; d <= back + 0.05; d += 0.1) for (const e of [-0.6, 0, 0.6]) {
      const a = Math.max(0.02 - SIDE, Math.min(SIDE - 0.02, along + e)), at = (SIDE - d) * (s === 'west' || s === 'north' ? -1 : 1), g = s === 'west' || s === 'east' ? land.ground(at, a) : land.ground(a, at), edge = land.rim.height(s, a, top);
      if (g === null || edge === null) return null;
      tall = Math.max(tall, (edge - g) * back / d * STEEPER + 0.5);
    }
    return tall;
  };
  // A short stretch that stands back between two that end in the land leans out to it, or it would be the one place that comes apart.
  const leans = Object.fromEntries(SIDES.map((s) => {
    const l = stand[s], yes = new Set<number>(), joins = (k: number): boolean => { const c = l[k], y = c && land.rim.height(s, k * COLUMN - SIDE, c.top); return !!c && y !== null && Math.abs(y - c.top) <= TOP; }, held = (k: number): boolean => !!l[k] && l[k].back > IN;
    // Behind the edge the land stays level or climbs away from the leaning face, and never lies along it. Or it falls, and the face falls faster.
    const steady = (k: number): boolean => [0.5, 1].every((part) => [-1, 0, 1].every((e) => { const c = l[k]!, a = k * COLUMN - SIDE + e * COLUMN, d = (SIDE - c.back * part) * (s === 'west' || s === 'north' ? -1 : 1), g = s === 'west' || s === 'east' ? land.ground(d, a) : land.ground(a, d), y = land.rim.height(s, a, edgeAt(land.edges[s], a)); return g !== null && y !== null && Math.abs(g - y) < 0.4 * part + (g > y ? 2 : 0); }));
    const falls = (k: number): boolean => [-1, -0.5, 0, 0.5, 1].every((e) => { const a = k * COLUMN - SIDE + e * COLUMN, foot = vergeAt(land.verges[s], endsOf(land, s), a), top = land.rim.height(s, a, edgeAt(land.edges[s], a)), neck = top === null ? null : neckAt(s, a, l[k]!.back, top); return neck !== null && neck <= SHARE * (top! - foot); });
    for (let k = 1; k < l.length - 1; k++) if (held(k) && !held(k - 1)) { let e = k; while (e + 1 < l.length && held(e + 1)) e++; const run = Array.from({ length: e - k + 1 }, (_, i) => k + i); if (run.length <= LEANS && [k - 1, ...run, e + 1].every((q) => q < l.length && joins(q)) && run.every((q) => l[q]!.back <= REACHES && (steady(q) || falls(q)))) run.forEach((q) => yes.add(q)); k = e; }
    return [s, yes];
  })) as Record<Side, Set<number>>;
  const cliffAt = (s: Side, along: number): { top: number; back: number; leans: boolean } | null => {
    const u = (along + SIDE) / COLUMN, k = Math.min(2 * SIDE / COLUMN, Math.floor(u + 1e-6)), at = stand[s][k], next = u - k > 1e-6 ? stand[s][k + 1] : at;
    if (!at || !next) return null;
    // Between two readings the land's real edge may lie on the other side of the verge than the line from one to the other: then it counts. And each part
    // stands as far in as the readings on its own side do: a wall of the zone's that stands over the verge says nothing about a dip under it.
    const over = (a: number, y: number): number => y - vergeAt(land.verges[s], endsOf(land, s), a), read = edgeAt(land.edges[s], along), d = (SIDE - 0.02) * (s === 'west' || s === 'north' ? -1 : 1), a = Math.max(0.02 - SIDE, Math.min(SIDE - 0.02, along)), real = s === 'west' || s === 'east' ? land.ground(d, a) : land.ground(a, d);
    const other = real !== null && [read, at.top, next.top].some((y) => Math.abs(real - y) < SPIKE) && (over(along, read) < 0 ? over(along, real) > 0 : over(along, real) < -UNDER_EDGE), top = other ? real! : read, here = over(along, top), of = (next === at ? [k] : [k, k + 1]).filter((q) => over(q * COLUMN - SIDE, stand[s][q]!.top) * here >= 0);
    return { top, back: Math.max(IN, ...of.map((q) => stand[s][q]!.back)), leans: of.every((q) => stand[s][q]!.back <= IN || leans[s].has(q)) };
  };
  // The land's own edge at a place, if the ring can end right there: the verge itself, or the top of a cliff.
  const meets = (s: Side, along: number, ring: number): { ring: number; top: number } | null => {
    const near = land.rim.height(s, along, ring); if (near !== null && Math.abs(near - ring) <= MEET) return { ring: near, top: near };
    const cliff = cliffAt(s, along); if (!cliff || (cliff.back > IN && !cliff.leans)) return null;
    const y = land.rim.height(s, along, cliff.top); return y !== null && Math.abs(y - cliff.top) <= (land.rim.single(s, along) ? PEAK : TOP) ? { ring, top: y } : null;
  };
  // Two sides share each corner, and it has one height: the land's if both can end there, or the verge's with two cliffs that end in the land's corner.
  const corner = (s: Side, along: number, ring: number): { ring: number; top: number } | null => {
    const wide = s === 'west' || s === 'east', other: Side = wide ? (along < 0 ? 'north' : 'south') : along < 0 ? 'west' : 'east', a = meets(s, along, ring), b = meets(other, s === 'west' || s === 'north' ? -SIDE : SIDE, ring);
    return a && b && a.top === b.top && a.ring === b.ring ? a : null;
  };
  for (const s of SIDES) {
    const c = s === 'east' || s === 'west' ? 0 : 2, sign = s === 'east' || s === 'south' ? 1 : -1, on = (p: number[], i: number): boolean => Math.abs(p[i * 3 + c] - sign * SIDE) < 1e-3 && Math.abs(p[i * 3 + 2 - c]) <= SIDE + 1e-3;
    // The ring's own points along the land. Where several stand above one another, the lowest is the ground.
    const own = new Map<number, number>();
    for (const g of grounds) for (let i = 0; i < g.points.length / 3; i++) if (on(g.points, i)) { const a = Math.round(g.points[i * 3 + 2 - c] * 1e4) / 1e4; own.set(a, Math.min(own.get(a) ?? Infinity, g.points[i * 3 + 1])); }
    const line = [...own].sort((a, b) => a[0] - b[0]), level = (along: number): number => { const i = Math.max(1, line.findIndex((e) => e[0] >= along - 1e-6)), [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * (along - a[0]) / (b[0] - a[0]); };
    // And the land's points, wherever the ring can end in them.
    const all = [...line.map((e) => e[0]), ...land.rim.places(s).filter((a) => Math.abs(a) < SIDE - 1e-3 && !line.some((e) => Math.abs(e[0] - a) < 2e-3) && meets(s, a, level(a)))].sort((a, b) => a - b);
    const before = new Map(all.map((a) => [a, level(a)] as const)), edge = rims[s] = all.map((a): [number, number, (number | null)?] => {
      const r = before.get(a)!; if (Math.abs(a) > SIDE - 1e-3) { const m = corner(s, a, r); return m ? [a, m.ring, m.top] : [a, r, null]; }
      const m = meets(s, a, r); return m ? [a, m.ring, m.top] : [a, r, null];
    });
    const joined = (a: readonly [number, number], b: readonly [number, number]): boolean => land.rim.between(s, a, b) !== null;
    // Where the ring ends in the land on neither side of a point, it keeps its own height there.
    const kept = edge.map(([a, , y], i) => y != null && [edge[i - 1], edge[i + 1]].some((n) => n && n[2] != null && joined(...(n[0] < a ? [[n[0], n[2]], [a, y]] : [[a, y], [n[0], n[2]]]) as [[number, number], [number, number]])));
    edge.forEach((e, i) => { if (!kept[i] && Math.abs(e[0]) < SIDE - 1e-3) { e[1] = before.get(e[0])!; e[2] = null; } });
    // Where the land's own straight edge crosses the verge's, the two share that point as well.
    for (let i = edge.length - 1; i > 0; i--) { const [a, b] = [edge[i - 1], edge[i]]; if (a[2] == null || b[2] == null || !joined([a[0], a[2]], [b[0], b[2]])) continue; const at = crossing([a[0], a[1], a[2]], [b[0], b[1], b[2]]); if (at !== null) { const y = a[2] + (b[2] - a[2]) * (at - a[0]) / (b[0] - a[0]); before.set(at, level(at)); edge.splice(i, 0, [at, y, y]); } }
    for (let i = 1; i < edge.length; i++) { const [a, b] = [edge[i - 1], edge[i]], seg = a[2] != null && b[2] != null ? land.rim.between(s, [a[0], a[2]], [b[0], b[2]]) : null; if (seg) { const l = wanted.get(seg) ?? new Set(); l.add(a[0]); l.add(b[0]); wanted.set(seg, l); } }
    // Whether the side round a corner goes on with a cliff that stands on the border as this one does.
    const turns = (end: -1 | 1): boolean => { const wide = c === 0, other: Side = wide ? (end < 0 ? 'north' : 'south') : end < 0 ? 'west' : 'east', [mine, its] = [cliffAt(s, end * SIDE), cliffAt(other, sign * SIDE)]; return !!mine && !!its && mine.back <= IN && its.back <= IN && Math.abs(mine.top - its.top) < 0.01; };
    const bank = bankFor(s, edge, {
      ground: land.ground, flat: !!worn?.pieces.length, shell: worn?.shell, ...(worn?.flank ? { shape: (ups: Upright[]) => flankFor(ups, (a) => (c === 0 ? round(sign * SIDE, a) : round(a, sign * SIDE)), turns, [zone.pack.spaces[0]!.sun!.dir[0], zone.pack.spaces[0]!.sun!.dir[2]]) } : {}), wall: (along, y) => land.curtain.meets(s, along, y).some((m) => m.out && Math.abs(m.inwards) < 0.5), below: (along, y, most) => land.curtain.below(s, along, y, most), cliff: (along) => { const c = cliffAt(s, along); return c && { ...c, neck: c.leans && c.back > IN ? neckAt(s, along, c.back, land.rim.height(s, along, c.top) ?? c.top) ?? LEAN : LEAN }; },
    }, joined);
    for (const g of grounds) {
      splitEdge(g, (i) => on(g.points, i), 2 - c, edge.map((e) => e[0]));
      for (let i = 0; i < g.points.length / 3; i++) if (on(g.points, i)) { const a = g.points[i * 3 + 2 - c], e = edge.find((x) => Math.abs(x[0] - a) < 1e-3); if (e && Math.abs(g.points[i * 3 + 1] - before.get(e[0])!) < 2e-3) g.points[i * 3 + 1] = e[1]; }
      // The bank's own points in between come last: they lie on the line that the moved ones make.
      splitEdge(g, (i) => on(g.points, i), 2 - c, bank.stops);
    }
    // Beside a mountain's flank a low bank is the foot of its meadow, not a strip of bare rock.
    const low = worn?.flank ? lowBank(bank.cliff, 2 - c) : null; if (low) bank.road = low.tall(bank.road);
    for (const [name, sheet, material] of [['cliff', bank.cliff, rock], ['lip', bank.lip, looks[verge.material]], ...(low?.sheet.tris.length ? [['lip, low bank', low.sheet, looks[verge.material]] as const] : [])] as const) {
      // Round a zone of islands the bank doesn't get as far as the border: drop.ts.
      if (!sheet.tris.length || (land.barred && rock >= 0)) continue;
      const plane = Object.assign(sheet, name === 'cliff' ? { road: bank.road } : {}), { gone, moved } = aside(`${name}, ${s}`, plane, room, c, sign);
      if (moved) notes.push(`Its ${name} on the ${s} steps aside at ${moved} points, where a wall of the zone's stands in its plane.`);
      if (gone) notes.push(`${gone} faces of its ${name} on the ${s} are left out, where a wall of the zone's hides them for good.`);
      if (name === 'cliff') bank.road = plane.road!;
      if (!sheet.tris.length) continue;
      for (let i = 1; i < sheet.pos.length; i += 3) see(sheet.pos[i]);
      // The lip is lit like the ground beside it.
      const hard = name === 'cliff' && bank.flank ? facets(sheet.pos, sheet.uv, sheet.tris) : null;
      const m = hard ? add(`${name}, ${s}`, hard.pos, hard.uv, hard.tris, Float32Array.from(hard.nrm)) : add(`${name}, ${s}`, sheet.pos, sheet.uv, sheet.tris, name !== 'cliff' ? Float32Array.from(sheet.pos, (_, i) => (i % 3 === 1 ? 1 : 0)) : normals(Float32Array.from(sheet.pos), sheet.tris));
      const own = name === 'cliff' ? worn : null, i = pack.instances.push({ mesh: m, material: own ? own.rock : material, space: 0, xf: data.add(whole, 12), ...(own ? {} : { tint: data.add(Float32Array.of(...colours[s], 1), 4) }), kind: verge.kind }) - 1;
      if (own) {
        if (hard) pack.meshes[m]!.col = data.add(bank.flank!.colour(hard.pos, hard.nrm, c === 0), 4);
        else if (own.colour) pack.meshes[m]!.col = data.add(Float32Array.from({ length: sheet.pos.length / 3 * 4 }, (_, k) => own.colour![k % 4]!), 4);
        if (own.extra) pack.meshes[m]!.extra = Object.entries(own.extra).map(([name, v]) => ({ name, size: v.length as 1 | 2 | 3 | 4, data: data.add(Float32Array.from({ length: sheet.pos.length / 3 * v.length }, (_, k) => v[k % v.length]!), v.length) }));
        if (own.paint) {
          const mesh = pack.meshes[m]!, at = hard ? hard.pos : sheet.pos, open = hard ? bank.flank!.colour(hard.pos, hard.nrm, c === 0) : null, points = Array.from({ length: at.length / 3 }, (_, k) => own.paint!(round(at[k * 3]!, at[k * 3 + 2]!), at[k * 3 + 1]!, open ? open[k * 4]! : 1));
          mesh.col = data.add(Float32Array.from(points.flatMap((q) => q.colour)), 4);
          mesh.extra = Object.keys(points[0]!.extra).map((name) => { const size = points[0]!.extra[name]!.length as 1 | 2 | 3 | 4; return { name, size, data: data.add(Float32Array.from(points.flatMap((q) => q.extra[name]!)), size) }; });
        }
        const n = clad(pack, (rows, per = 12) => data.add(Float32Array.from(rows), per), own, s, { ...sheet, tris: bank.road }, SIDES.indexOf(s) * 100, room); if (n.walls) stones.push(`${s} ${n.walls}${n.gone.length ? ` (${n.gone.length} found no place beside the zone's own: at ${n.gone.map((p) => p.map((v) => v.toFixed(0)).join(' ')).join(', ')})` : ''}`);
      }
      if (name !== 'lip') pack.colliders.push({ mesh: m, instances: i, surface: name === 'cliff' ? 'rock' : 'grass' });
    }
  }
  // A bridge that hangs out of a gate runs on into the bank: there it opens.
  if (land.barred && rock >= 0) for (const s of SIDES) {
    const g = grounds.find((o) => o.mesh === `verge mouth, ${s}`); if (!g) continue;
    const wide = s === 'west' || s === 'east', sign = s === 'east' || s === 'south' ? 1 : -1, open = underpass(g, (x, z) => sign * (wide ? x : z), (x, z) => (wide ? z : x), (u, a, y) => (wide ? [sign * u, y, a] : [a, y, sign * u]));
    for (const [name, sheet, material, tint, surface] of [['under the road', open.stone, rock, colours[s], 'rock'], ['verge under the bridge', open.floor, looks[verge.material], colours[s], 'grass'], ['dark under the road', open.dark, rock, [.004, .004, .005], 'rock']] as const) {
      const m = add(`${name}, ${s}`, sheet.pos, sheet.uv, sheet.tris, Float32Array.from(sheet.nrm)), i = pack.instances.push({ mesh: m, material, space: 0, xf: data.add(whole, 12), tint: data.add(Float32Array.of(...tint, 1), 4), kind: verge.kind }) - 1;
      pack.colliders.push({ mesh: m, instances: i, surface });
    }
    // And because it is barred, a tongue of the gate's own land leads in beside it, with stairs up to it out of the passage.
    const at = (u: number, a: number, y: number): [number, number, number] => (wide ? [sign * u, y, a] : [a, y, sign * u]), out = (x: number, z: number): number => sign * (wide ? x : z), along = (x: number, z: number): number => (wide ? z : x);
    const rim = rimOf((u, a) => { const [x, , z] = at(u, a, 0); return land.isle(x, z); }), from = landAt(zone, at(rim.u, TONGUE.s, rim.y)), wears = zone.pack.instances[from]!, like = zone.pack.meshes[wears.mesh]!, bank = (u: number, a: number): number => { const [x, , z] = at(u, a, 0); return lift(land, x, z); };
    const t = tongue(rim, bank, wearOf(zone, from, out, along), (like.extra ?? []).map(({ name, size }) => ({ name, size })), at, SIDES.indexOf(s) + 1), pos = Float32Array.from(t.pos), [over, under] = [normals(pos, t.top), normals(pos, t.under)], tops = new Set(t.top);
    const body = pack.meshes.push({ name: `tongue, ${s}`, pos: data.add(pos, 3), idx: data.add(Uint32Array.from([...t.top, ...t.under]), 1), nrm: data.add(over.map((v, i) => (tops.has(Math.floor(i / 3)) ? v : under[i]!)), 3), uv: data.add(Float32Array.from(t.uv), 2), ...(like.col && { col: data.add(Float32Array.from(t.col), 4) }), ...(like.extra && { extra: t.extra.map((e) => ({ name: e.name, size: e.size as 1, data: data.add(Float32Array.from(e.data), e.size) })) }) }) - 1;
    pack.colliders.push({ mesh: body, instances: pack.instances.push({ mesh: body, material: wears.material, space: 0, xf: data.add(whole, 12), kind: wears.kind }) - 1, surface: 'grass' });
    const sheet = { pos: [] as number[], uv: [] as number[], tris: [] as number[] }, face = (q: [number, number, number][]): void => { const b = sheet.pos.length / 3; for (const [u, a, y] of q) { sheet.pos.push(...at(u, a, y)); sheet.uv.push(u + a, y); } sheet.tris.push(...(wide === (sign > 0) ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => b + k)); };
    for (const [u0, u1, a0, a1, y0, y1] of stairs((u) => bank(u, 0))) { face([[u0, a0, y1], [u0, a1, y1], [u1, a1, y1], [u1, a0, y1]]); face([[u0, a0, y0], [u0, a0, y1], [u1, a0, y1], [u1, a0, y0]]); face([[u1, a1, y0], [u1, a1, y1], [u0, a1, y1], [u0, a1, y0]]); face([[u1, a0, y0], [u1, a0, y1], [u1, a1, y1], [u1, a1, y0]]); face([[u0, a1, y0], [u0, a1, y1], [u0, a0, y1], [u0, a0, y0]]); }
    const flat = new Float32Array(sheet.pos.length); for (let i = 0; i < sheet.pos.length; i += 12) { const p = sheet.pos, [a, b, c] = sheet.tris.slice(i / 2, i / 2 + 3).map((k) => p.slice(k * 3, k * 3 + 3)), u = b!.map((v, k) => v - a![k]!), v = c!.map((w, k) => w - a![k]!), n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], l = Math.hypot(...n); for (let k = 0; k < 12; k++) flat[i + k] = n[k % 3]! / l; }
    const step = add(`stairs under the bridge, ${s}`, sheet.pos, sheet.uv, sheet.tris, flat); pack.colliders.push({ mesh: step, instances: pack.instances.push({ mesh: step, material: rock, space: 0, xf: data.add(whole, 12), tint: data.add(Float32Array.of(...colours[s], 1), 4), kind: verge.kind }) - 1, surface: 'rock' });
    for (let i = 1; i < sheet.pos.length; i += 3) see(sheet.pos[i]!); for (let i = 1; i < t.pos.length; i += 3) see(t.pos[i]!);
    notes.push(`${s[0]!.toUpperCase()}${s.slice(1)}: a tongue of its land beside the bridge, ${rim.jump ? `up to the border; the land ends at ${rim.u.toFixed(2)} m and ${rim.y.toFixed(2)} m high, and one jumps` : `into the land's edge at ${rim.u.toFixed(2)} m`}.`);
  }
  // Round a zone of islands the bank breaks off behind the road, and rock falls from there to the clouds.
  const deep = new Map<number, number[]>(), quarter = (p: readonly number[], t: readonly number[], i: number): Side => sideAt(p[t[i]! * 3]! + p[t[i + 1]! * 3]! + p[t[i + 2]! * 3]!, p[t[i]! * 3 + 2]! + p[t[i + 1]! * 3 + 2]! + p[t[i + 2]! * 3 + 2]!);
  /** The part of a shape's triangles that lies on a side of the zone, and the numbers of the points it kept. */
  const part = (pos: readonly number[], uv: readonly number[], tris: readonly number[], s: Side): { points: number[]; uvs: number[]; tris: number[]; from: number[] } => { const known = new Map<number, number>(), out = { points: [] as number[], uvs: [] as number[], tris: [] as number[], from: [] as number[] }; for (let t = 0; t < tris.length; t += 3) if (quarter(pos, tris, t) === s) for (const i of tris.slice(t, t + 3)) { let k = known.get(i); if (k === undefined) { known.set(i, (k = known.size)); out.from.push(i); out.points.push(...pos.slice(i * 3, i * 3 + 3)); out.uvs.push(...uv.slice(i * 2, i * 2 + 2)); } out.tris.push(k); } return out; };
  if (land.barred && rock >= 0) {
    const d = drop(grounds.filter((g) => g.mesh.startsWith('verge'))); for (const p of [d.pos, d.crags.pos]) for (let i = 1; i < p.length; i += 3) see(p[i]!);
    for (const [name, l] of [['cliff, round the zone', d], ['cliff, crags on the brink', d.crags]] as const) for (const s of SIDES) { const o = part(l.pos, l.uv, l.tris, s), m = add(`${name}, ${s}`, o.points, o.uvs, o.tris, normals(Float32Array.from(o.points), o.tris)); deep.set(m, o.from.map((i) => l.deep[i]!)); pack.colliders.push({ mesh: m, instances: pack.instances.push({ mesh: m, material: rock, space: 0, xf: data.add(whole, 12), kind: verge.kind }) - 1, surface: 'rock' }); }
    notes.push(`Its bank breaks off behind the road, along ${d.long.toFixed(0)} m, and a wall of ${d.tris.length / 3} triangles falls to its clouds, with ${d.crags.count} crags on its brink.`);
  }
  const cut = cutLand(data, zone, wanted); zone.pack.meshes.forEach((m, i) => { pack.meshes[i] = cut.get(i) ?? copyMesh(m, zone, data); });
  // A corner's green belongs to two gates, half to each.
  if (land.barred && rock >= 0) for (const g of [...grounds]) if (/^verge .*corner/.test(g.mesh)) { const of = SIDES.map((s) => ({ s, ...part(g.points, g.uvs, g.tris, s) })).filter((o) => o.tris.length); grounds.splice(grounds.indexOf(g), 1, ...of.map((o) => ({ ...g, mesh: `${g.mesh}, ${o.s}`, points: o.points, uvs: o.uvs, turned: [], tris: o.tris }))); }
  for (const g of grounds) g.put(add(g.mesh, g.points, g.uvs, g.tris, /kerb/.test(g.mesh) ? Float32Array.from(g.turned) : normals(Float32Array.from(g.points), g.tris)));

  // Round a zone of islands every bank is a piece of its land as well, in the grass and rock of one of its gates.
  if (land.barred && rock >= 0) {
    // On each side the green and the rock are those of the island at its gate.
    const wears = Object.fromEntries(SIDES.map((s) => {
      const wide = s === 'west' || s === 'east', sign = s === 'east' || s === 'south' ? 1 : -1, at = (u: number, a: number): [number, number] => (wide ? [sign * u, a] : [a, sign * u]), rim = rimOf((u, a) => land.isle(...at(u, a))), [x, z] = at(rim.u, TONGUE.s), own = zone.pack.instances[landAt(zone, [x, rim.y, z])]!;
      return [s, { own, like: zone.pack.meshes[own.mesh]!, wear: plainWear(zone, zone.pack.instances.indexOf(own), (x, z) => sideAt(x, z) === s && Math.max(Math.abs(x), Math.abs(z)) > SIDE - 45 && Math.min(Math.abs(x), Math.abs(z)) < 30) }];
    })) as Record<Side, { own: Pack['instances'][number]; like: Pack['meshes'][number]; wear: ReturnType<typeof plainWear> }>;
    const cloudy = (material: number): boolean => { const f = pack.materials[material]!.surface, s = f && pack.shaders[f.shader]!; return !!s && s.name === zone.pack.zone.cliffs?.clouds; };
    for (const g of pack.instances.slice(first)) {
      const m = pack.meshes[g.mesh]!, stone = /^(cliff|under the road|stairs|dark under the road)/.test(m.name); if (!stone && !/^(verge|lip)/.test(m.name) || g.xf.n !== 1) continue;
      const p = shapes.get(g.mesh), uv: number[] = [], col: number[] = []; if (!p) continue;
      const { own, like, wear } = wears[SIDES.find((s) => m.name.endsWith(`, ${s}`)) ?? sideAt(p[0]!, p[2]!)], extra: number[][] = (like.extra ?? []).map(() => []), clouds = cloudy(own.material), dark = m.name.startsWith('dark'); if (dark && !clouds) continue;
      const passage = dark || m.name.startsWith('under the road'), down = deep.get(g.mesh);
      for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!], w = wear(stone ? 1 : 0, x, y, z, down ? down[i / 3]! : stone ? 0 : Math.min(0, y + green(x, z), -1.7 * bare(x, z))); uv.push(...w.uv); col.push(...w.col);
        // At its end the passage opens into the clouds, and its stone is lit from there.
        if (clouds && w.extra[0]![0]! > .999) w.extra[0]![1] = down || !stone ? veil(x, y, z, down?.[i / 3] ?? 0) : passage ? Math.max(0, Math.min(1, (Math.max(Math.abs(x), Math.abs(z)) - UNDER.mouth) / (UNDER.end - UNDER.mouth))) * (dark ? 1 : .7) : 0;
        w.extra.forEach((e, k) => extra[k]!.push(...e));
      }
      m.uv = data.add(Float32Array.from(uv), 2); m.col = data.add(Float32Array.from(col), 4); if (like.extra) m.extra = like.extra.map((e, k) => ({ name: e.name, size: e.size, data: data.add(Float32Array.from(extra[k]!), e.size) }));
      // (under their own names, for by those the cook tells what is solid, and as what)
      const { name, side } = pack.materials[g.material]!, dress = { ...pack.materials[own.material]!, name, side }, text = JSON.stringify(dress), known = pack.materials.findIndex((o) => JSON.stringify(o) === text); g.material = known < 0 ? pack.materials.push(dress) - 1 : known; delete g.tint;
    }
    notes.push('Its banks wear the land of the gate they lie at.');
  }
  const dress = zone.pack.materials.findIndex((m) => m.name === DRESS || m.name === BANKS);
  if (dress >= 0) {
    const banks = zone.pack.materials[dress]!.name === BANKS, own = pack.instances.slice(first).filter((g) => (banks ? /^(verge|lip)/ : /^(verge|lip|cliff)/).test(pack.meshes[g.mesh].name));
    // Under their own name and with their own sides, for by those the cook tells what is solid, and as what.
    const worn = new Map<number, number>(); for (const g of own) { if (!worn.has(g.material)) { const { name, side } = pack.materials[g.material]; worn.set(g.material, pack.materials.push({ ...pack.materials[dress], name, side }) - 1); } g.material = worn.get(g.material)!; }
    notes.push(`Its ${own.length} verges${banks ? '' : ' and cliffs'} wear the land's own material.`);
  }

  const grown = (b: readonly number[]): Pack['zone']['bounds'] => [Math.min(b[0], -HALF), Math.min(b[1], low), Math.min(b[2], -HALF), Math.max(b[3], HALF), Math.max(b[4], high), Math.max(b[5], HALF)];
  pack.zone.bounds = grown(pack.zone.bounds); pack.spaces[0].box = grown(pack.spaces[0].box);
  if (pack.zone.bounds.some((v, k) => k % 3 !== 1 && Math.abs(v) > HALF)) notes.push(`It reaches past its own cell: ${pack.zone.bounds.map((v) => v.toFixed(2)).join(', ')}.`);
  if (worn) notes.push(`Its cliffs wear the zone's own rock${stones.length ? `, with its walls on it: ${stones.join(', ')}` : ''}.`);
  if (walled.length) notes.push(`Walls of its own, so no cliffs, on the ${walled.join(', ')}.`);
  notes.push(cliffs.length ? `Cliffs on the ${cliffs.join(', ')}.` : 'No cliffs needed.');
  const gates = gatesOf(land), shut = SIDES.filter((s) => !gates[s].open);
  if (shut.length) notes.push(`No road can go in on the ${shut.map((s) => `${s} (${gates[s].height === null ? 'no ground there' : `the land is at ${gates[s].height!.toFixed(2)} m`})`).join(', ')}.`);
  // What a pack has learned to hold since would point into the old data, and nobody would hear of it.
  for (const [kind, list] of Object.entries(pack)) for (const r of refsOf(list)) if (before.has(r)) throw new Error(`The ring doesn't know how to copy an array of ${kind}, at ${r.at}`);
  const edges = rims; return { pack, data, notes, first, verge: (side, along) => { const l = edges[side], i = Math.max(1, l.findIndex((e) => e[0] >= along)), [a, b] = [l[i - 1], l[i]]; return a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (along - a[0]) / (b[0] - a[0]))); } };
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

/** Gives every triangle with an edge along the land the bank's points on it, so the two share all of them. */
function splitEdge(g: { points: number[]; uvs: number[]; turned: number[]; tris: number[] }, on: (i: number) => boolean, axis: number, stops: readonly number[]): void {
  const out: number[] = [], known = new Map<string, number>();
  for (let t = 0; t < g.tris.length; t += 3) {
    const tri = g.tris.slice(t, t + 3), k = [0, 1, 2].find((e) => on(tri[e]) && on(tri[(e + 1) % 3]) && !on(tri[(e + 2) % 3]));
    if (k === undefined) { out.push(...tri); continue; }
    const [a, b, c] = [tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]], from = g.points[a * 3 + axis], to = g.points[b * 3 + axis];
    const between = stops.filter((s) => s > Math.min(from, to) + 1e-3 && s < Math.max(from, to) - 1e-3); if (to < from) between.reverse();
    const chain = [a, ...between.map((s) => {
      const key = `${Math.min(a, b)},${Math.max(a, b)},${s}`; let i = known.get(key);
      if (i === undefined) { const f = (s - from) / (to - from), mix = (l: number[], n: number): void => { for (let j = 0; j < n; j++) l.push(l[a * n + j] + (l[b * n + j] - l[a * n + j]) * f); }; i = g.points.length / 3; mix(g.points, 3); mix(g.uvs, 2); mix(g.turned, 3); g.points[i * 3 + axis] = s; known.set(key, i); }
      return i;
    }), b];
    for (let i = 1; i < chain.length; i++) out.push(chain[i - 1], chain[i], c);
  }
  g.tris.length = 0; for (const i of out) g.tris.push(i);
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
  return { ...m, pos: f(m.pos, 3), idx: copyRef(m.idx, 1, 'u', from, to), ...(m.nrm && { nrm: f(m.nrm, 3) }), ...(m.uv && { uv: f(m.uv, 2) }), ...(m.col && { col: f(m.col, 4) }), ...(m.extra && { extra: m.extra.map((e) => ({ ...e, data: f(e.data, e.size) })) }),
    ...(m.foliage && { foliage: { ...m.foliage, fine: { ...m.foliage.fine, corners: f(m.foliage.fine.corners, 6) }, plain: { ...m.foliage.plain, corners: f(m.foliage.plain.corners, 6) }, rows: f(m.foliage.rows, 20) } }),
    ...(m.panels && { panels: { ...m.panels, walls: f(m.panels.walls, 5), rows: f(m.panels.rows, 13) } }) };
}
/** Every place where a pack points into its data. */
function* refsOf(of: unknown): Generator<Ref> {
  if (!of || typeof of !== 'object') return;
  const { at, n } = of as Partial<Ref>;
  if (typeof at === 'number' && typeof n === 'number') yield of as Ref; else for (const v of Object.values(of)) yield* refsOf(v);
}
/** Moves every array a pack refers to into new data, but not its shapes: the ring may still cut them. */
function copyArrays(p: Pack, from: OpenPack, to: PackData): void {
  const f = (r: Ref, per: number): Ref => copyRef(r, per, 'f', from, to), b = (r: Ref, per: number): Ref => copyRef(r, per, 'b', from, to);
  for (const t of p.textures) { t.rgba = b(t.rgba, 4); if (t.placed) t.placed.squares = f(t.placed.squares, 10); }
  for (const g of p.instances) { g.xf = f(g.xf, 12); if (g.tint) g.tint = f(g.tint, 4); }
  for (const s of p.spaces) if (s.grade) s.grade = b(s.grade, 4);
  for (const m of p.movers) m.keys = f(m.keys, 8);
  for (const x of p.fields) { x.height = f(x.height, 1); x.density = b(x.density, 1); if (x.tint) x.tint = b(x.tint, 4); if (x.tall) x.tall = b(x.tall, 1); }
  for (const r of p.routes) r.pts = f(r.pts, 3);
}
