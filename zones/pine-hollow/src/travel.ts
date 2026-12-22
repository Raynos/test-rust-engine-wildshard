// The easy-to-cross version: a road from each gate to a ring round the giant tree, with elk to ride and lanterns to follow.
// The land at the edges stands 5 to 19 m above the gates, so the roads come in through cuttings.
import { BufferAttribute, Group, Mesh } from 'three';
import { far, solid, type Road, type Zone } from '@engine2/sdk';
import { coatMaterial } from '../shaders/coat.ts';
import { convert } from './convert.ts';
import { roots as heartRoots } from './heart.ts';
import { pending } from './cuts/gfx.ts';
import { buildMount } from './room/world/beasts.ts';
import { Kit } from './room/world/kit.ts';
import { groundHeight, PATHS, POIS, waterLevel } from './room/world/layout.ts';

type P = [number, number, number];
const WIDTH = 12, VERGE = 2;
/** Where the four gates stand. */
const DOORS = [[0, -243], [0, 243], [243, 0], [-243, 0]];
/** Camps the room keeps beside its narrow track; the wide one goes round them. */
const ROUND = ['liftbase', 'camp2'];

/** The room's track round the giant tree, moved off those camps and evened out. */
function ringLine(): P[] {
  // Some roots reach right across the room's track.
  const roots = heartRoots(), out = (p: [number, number], close: () => boolean): void => { for (let k = 0; k < 80 && close(); k++) { const l = Math.hypot(...p); p[0] *= 1 + 0.5 / l; p[1] *= 1 + 0.5 / l; } };
  const track = PATHS.find((p) => p.id === 'ring')!.pts.slice(0, -1), pts = track.flatMap(([x, z], i) => { const [a, b] = track[(i + 1) % track.length]; return [[x, z], [(x + a) / 2, (z + b) / 2]] as [number, number][]; }), n = pts.length;
  for (let pass = 0; pass < 12; pass++) {
    for (const p of pts) for (const id of ROUND) { const c = POIS.find((q) => q.id === id)!, need = c.r + WIDTH / 2 + VERGE; out(p, () => Math.hypot(p[0] - c.x, p[1] - c.z) < need); }
    for (const p of pts) out(p, () => roots.some(([x, z]) => Math.hypot(p[0] - x, p[1] - z) < WIDTH / 2 + 3));
    if (pass < 11) { const old = pts.map((p) => [...p]); pts.forEach((p, i) => { for (const j of [0, 1]) p[j] = (old[(i + n - 1) % n][j] + 2 * old[i][j] + old[(i + 1) % n][j]) / 4; }); }
  }
  const y = pts.map(([x, z]) => groundHeight(x, z));
  return pts.map(([x, z], i) => [x, [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].reduce((s, d) => s + y[(i + d + n) % n], 0) / 11, z]);
}

/** Lay it before the ground. `clear(x, z, more)`: whether a place is within `more` metres of a road and has to stay free. */
export function roads(zone: Zone): (x: number, z: number, more?: number) => boolean {
  const ring = ringLine(), n = ring.length, nearest = (x: number, z: number): number => ring.reduce((b, p, i) => (Math.hypot(p[0] - x, p[2] - z) < Math.hypot(ring[b][0] - x, ring[b][2] - z) ? i : b), 0);
  const at = { north: nearest(0, -75), south: nearest(0, 82), east: nearest(75, 0), west: nearest(-83, 0) };
  // From the gate inwards. Heights follow the land, but rise slowly from the gate and pass well over the river.
  const spokes: Record<keyof typeof at, { slope: number; points: P[] }> = {
    north: { slope: 10, points: [[0, 0, -250], [0, 0.6, -230], [-1, 3.4, -204], [0, 5.6, -176], [-1, 5.6, -150], [0, 5, -112]] },
    south: { slope: 18, points: [[0, 0, 250], [0, 0.4, 230], [-3, 1.4, 206], [-5, 2.7, 186], [-4, 3.5, 172], [-3, 3.8, 160], [-1, 4.2, 148], [3, 5.4, 132], [8, 6.3, 110], [8, 6.3, 97]] },
    east: { slope: 12, points: [[250, 0, 0], [231, 0.7, 0], [206, 3.8, 0], [182, 6.2, 0], [158, 6.8, 0], [142, 7.5, 0], [126, 8.3, -3], [111, 7.6, -4], [102, 7.3, -3]] },
    west: { slope: 12, points: [[-250, 0, 0], [-232, 0.8, 1], [-216, 3, 3], [-198, 5.8, 5], [-180, 8.6, 6], [-160, 9.9, 4], [-125, 8.6, 0], [-103, 9, 0]] },
  };
  const common = { width: WIDTH, verge: VERGE, surface: 'dirt' }, laid = {} as Record<keyof typeof at, Road>;
  for (const side of ['north', 'south', 'east', 'west'] as const) {
    const { slope, points } = spokes[side], line = [...points, ring[at[side]]];
    laid[side] = zone.road(`${side} road`, { ...common, slope, points: line, bridges: overWater(line) });
  }
  const start = at.north, loop = Array.from({ length: n + 1 }, (_, i) => ring[(start + i) % n]);
  const round = zone.road('ring road', { ...common, slope: 6, points: loop });
  const arc = (from: number, to: number, step: 1 | -1): P[] => { const out: P[] = []; for (let i = from; ; i = (i + step + n) % n) { out.push(ring[i]); if (i === to) return out; } };
  const west = ring[(at.north + 6) % n][0] < 0 ? 1 : -1, inwards = (r: Road): P[] => r.line.slice(0, -1) as unknown as P[];
  zone.route('north-south', { from: 'north', to: 'south', width: WIDTH, points: [...inwards(laid.north), ...arc(at.north, at.south, west), ...inwards(laid.south).reverse()] });
  zone.route('west-east', { from: 'west', to: 'east', width: WIDTH, points: [...inwards(laid.west), ...arc(at.west, at.east, west === 1 ? -1 : 1), ...inwards(laid.east).reverse()] });
  const all = [...Object.values(laid), round];
  return (x, z, more = 1) => DOORS.some(([a, b]) => Math.hypot(Math.abs(a - x) - (a ? 0 : 8.4), Math.abs(b - z) - (b ? 0 : 8.4)) < 5) || all.some((r) => { const s = r.at(x, z); return !!s && s.far < r.half + more; });
}

/** Where a line of points needs a bridge, in metres along it: over water, from where the bank has dropped below the road on one side to the other. */
function overWater(points: P[]): [number, number][] {
  const spots: { m: number; wet: boolean; low: boolean }[] = []; let along = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]], long = Math.hypot(b[0] - a[0], b[2] - a[2]);
    for (let s = 0; s < long; s += 0.5) {
      const t = s / long, y = a[1] + (b[1] - a[1]) * t, across = [-7, -3.5, 0, 3.5, 7].map((d) => [a[0] + (b[0] - a[0]) * t - (b[2] - a[2]) / long * d, a[2] + (b[2] - a[2]) * t + (b[0] - a[0]) / long * d]);
      spots.push({ m: along + s, wet: across.some(([x, z]) => waterLevel(x, z) > groundHeight(x, z)), low: across.every(([x, z]) => groundHeight(x, z) < y - 0.3) });
    }
    along += long;
  }
  const out: [number, number][] = [];
  for (let i = 0; i < spots.length; i++) {
    if (!spots[i].wet) continue;
    let j = i; while (j + 1 < spots.length && spots.slice(j + 1, j + 24).some((s) => s.wet)) j++;
    const near = spots.filter((s) => s.low && s.m > spots[i].m - 8 && s.m < spots[j].m + 8);
    if (near.length) out.push([near[0].m, near.at(-1)!.m]);
    i = j;
  }
  return out;
}

/** Bridges, lanterns, gates and elk. Call it after the ground. */
export async function furnish(zone: Zone): Promise<void> {
  const free = (x: number, z: number): boolean => zone.roads.every((r) => { const s = r.at(x, z); return !s || s.far > r.half + 1.3; });
  const made = async (k: Kit, name: string): Promise<Group> => { const g = k.finish(null, name); await Promise.all(pending); const meshes: Mesh[] = []; g.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); }); convert(meshes); g.userData = {}; return g; };

  const deck = new Kit(0, 0, 0, 0); deck.box('planks', 0, 0, 0, 1, 1, 1, { solid: false }); const boards = (await made(deck, 'boards')).children[0] as Mesh;
  for (const road of zone.roads) for (const [from, to] of road.options.bridges ?? []) {
    const top = road.slab(boards.material as never, { from: from - 1, to: to + 1, thick: 0.35, wider: 0.9 }), uv = top.geometry.getAttribute('uv');
    // The planks of the photograph lie across the road, 2.2 m to a picture.
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) / 2.2, uv.getX(i) / 2.2);
    convertLit(top); zone.add(solid(top, { surface: 'wood' }));
    const k = new Kit(0, 0, 0, 0), steps = Math.max(2, Math.round((to - from) / 3));
    for (const side of [-1, 1]) for (let i = 0; i <= steps; i++) {
      const a = road.place(from + (to - from) * i / steps, side * (road.half + 0.7)), b = road.place(from + (to - from) * Math.min(steps, i + 1) / steps, side * (road.half + 0.7)), bed = groundHeight(a.x, a.z);
      k.log('logs', a.x, i % 2 ? a.y - 0.6 : Math.min(bed - 0.5, a.y - 0.6), a.z, a.x, a.y + 1.15, a.z, i % 2 ? 0.1 : 0.2);
      if (i < steps) for (const up of [0.55, 1.1]) k.log('logs', a.x, a.y + up, a.z, b.x, b.y + up, b.z, 0.07);
    }
    zone.add(solid(await made(k, `${road.name} bridge`), { surface: 'wood' }));
  }

  const post = new Kit(0, 0, 0, 0);
  post.log('logs', 0, -0.6, 0, 0, 3.1, 0, 0.11, { r2: 0.085 }); post.beam('old', -0.15, 2.92, 0, 0.75, 2.98, 0, 0.09, 0.09); post.beam('old', 0, 2.4, 0, 0.45, 2.92, 0, 0.06, 0.06); post.lantern(0.62, 2.62, 0, { size: 0.24 });
  const spots = zone.roads.flatMap((r) => r.beside(44, 1.6).map((s, i) => ({ ...s, i, r }))).filter((s) => (s.i % 4 === 0 || s.i % 4 === 3) && free(s.x, s.z) && !(s.r.options.bridges ?? []).some(([a, b]) => s.along > a - 3 && s.along < b + 3) && Math.max(Math.abs(s.x), Math.abs(s.z)) < 236);
  zone.scatter('road lanterns', await made(post, 'road lantern'), spots.length, (p, i) => { const s = spots[i]; p.position.set(s.x, zone.heightAt(s.x, s.z), s.z); p.rotation.y = s.facing + (s.side > 0 ? Math.PI : 0); });
  for (const s of spots) { const q = s.r.place(s.along, s.side * (s.r.half + 1)); zone.light({ at: [q.x, zone.heightAt(s.x, s.z) + 2.6, q.z], colour: '#ffa040', intensity: 9, range: 13 }); }

  // Two tall trunks and a beam at each gate, high enough to fly under, with lanterns that show from far off.
  const gate = new Kit(0, 0, 0, 0);
  for (const x of [-8.4, 8.4]) { gate.log('bark', x, -1, 0, x * 0.97, 17, 0, 0.62, { r2: 0.42, seg: 12 }); gate.log('logs', x * 0.6, 15, 0, x * 0.97, 11.6, 0, 0.16); gate.lantern(x * 0.78, 12.2, 0, { size: 1.1 }); }
  gate.log('bark', -10.6, 15.1, 0, 10.6, 15.1, 0, 0.5, { seg: 12 }); gate.log('logs', -9.4, 13.7, 0, 9.4, 13.7, 0, 0.26);
  zone.scatter('gates', await made(gate, 'gate'), 4, (p, i) => { const [x, z] = DOORS[i]; p.position.set(x, zone.heightAt(x, z), z); p.rotation.y = x ? Math.PI / 2 : 0; }, { solid: { surface: 'wood' } });

  // The room's own canopy elk, standing. It looks to +z there and has to look to -z here.
  const body = buildMount('elk').mesh.geometry.clone(), coat = coatMaterial();
  for (const a of ['skinIndex', 'skinWeight', 'aGlow', 'uv']) body.deleteAttribute(a);
  body.rotateY(Math.PI); body.name = 'canopy elk';
  // In the gate's mouth, and at Elk Meadow inside the ring.
  const elk: [string, number, number, number][] = [['north', 4.2, -232, Math.PI], ['south', 4.2, 232, 0], ['east', 232, 4.2, Math.PI / 2], ['west', -232, 5.2, -Math.PI / 2], ['meadow', -42, 41, 0.6]];
  for (const [name, x, z, facing] of elk) { const one = far(new Mesh(body, coat), 'none'); one.name = 'canopy elk'; const craft = new Group(); craft.add(one); zone.ride(`elk-${name}`, { kind: 'animal', at: [x, zone.heightAt(x, z), z], facing, craft }); }
  zone.spawn([0, zone.heightAt(0, 236) + 0.1, 236], 0);
}
function convertLit(m: Mesh): void { const n = m.geometry.getAttribute('position').count; m.geometry.setAttribute('aLampLit', new BufferAttribute(new Float32Array(n * 3), 3)); }
