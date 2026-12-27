// The country past the square, which the room has as land: the far rampart in the north, the outer islands in the salt and the dunes out to the
// horizon. Other zones stand there in this world, so here it is two pictures round the sky (shaders/sky.ts), seen only by who is in this zone: the land up to
// 400 m from the middle with the rampart on a wall at 360 m, and behind it the rest with the islands on one at 487 m. The sky moves them as one walks.
// Calculated from the room's own land, the skyline is then 0.3 to 2 degrees off in the mean, by where one stands; one wall alone, at 350 m, was up to 9 off
// in the zone's corners. A rock is in one picture whole, by its mean distance: cut open, its inside would show.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { around, type Around, type Sight, type Space } from '@engine2/sdk';
import { EDGE } from './edge.ts';
import { room as roomAir } from './haze.ts';
import type { Room } from './build-room.ts';

type V3 = [number, number, number];
/** How high the pictures are seen from: somebody standing on the road in the middle. And where the near one ends, in metres from the middle. */
const EYE = 6, NEAR = 400;
const outside = (p: Vector3): boolean => Math.max(Math.abs(p.x), Math.abs(p.z)) > EDGE + 1;
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const air = (c: V3, { at, way, far }: Sight): V3 => roomAir(c, { e: EYE, y: at.y, d: far, dir: [way.x, way.y, way.z] }) as V3;

/** The room's survey of the dunes round the square as two meshes, up to `NEAR` and whole. The square's own land is in both: it is left out of the pictures, and hides. */
function farLand(room: Room): { near: Mesh; whole: Mesh } {
  const { image } = room.ground.textures.far, N = image.width as number, data = image.data as unknown as Float32Array, half = 1536, cell = 2 * half / (N - 1);
  const read = (x: number, z: number): number => {
    const u = Math.min(N - 1.001, Math.max(0, (x + half) / cell)), v = Math.min(N - 1.001, Math.max(0, (z + half) / cell)), i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, q = (a: number, b: number): number => data[(j + b) * N + i + a];
    return (q(0, 0) * (1 - s) + q(1, 0) * s) * (1 - t) + (q(0, 1) * (1 - s) + q(1, 1) * s) * t;
  };
  const side = (v: number): number => Math.min(EDGE, Math.max(-EDGE, v)), high = (x: number, z: number): number => {
    const out = Math.max(Math.abs(x), Math.abs(z)) - EDGE; if (out >= 40) return read(x, z);
    const own = room.terrain.heightAt(side(x), side(z)); return out <= 0 ? own : own + (read(x, z) - own) * smooth(0, 40, out);
  };
  const step = 12, wide = 1500, n = Math.floor(2 * wide / step) + 1, P = new Float32Array(n * n * 3), parts = { near: [] as number[], far: [] as number[] };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * step - wide, z = j * step - wide, a = j * n + i; P.set([x, high(x, z), z], a * 3);
    if (i && j) parts[Math.hypot(x - step / 2, z - step / 2) < NEAR ? 'near' : 'far'].push(a - n - 1, a - 1, a - n, a - n, a - 1, a);
  }
  const all = new BufferGeometry(), at = new BufferAttribute(P, 3); all.setAttribute('position', at); all.setIndex([...parts.near, ...parts.far]); all.computeVertexNormals();
  const wear = new MeshLambertMaterial({ color: new Color(0xc69a6a).lerp(new Color(0xdcb888), .55) }), part = (what: 'near' | 'whole', list: number[]): Mesh => {
    const g = new BufferGeometry(); g.setAttribute('position', at); g.setAttribute('normal', all.attributes.normal!); g.setIndex(list); return Object.assign(new Mesh(g, wear), { name: `dunes past the square, ${what}` });
  };
  return { near: part('near', parts.near), whole: part('whole', [...parts.near, ...parts.far]) };
}
/** How far off a rock's points stand in the mean. */
function away(m: Mesh): number { const P = m.geometry.attributes.position!, p = new Vector3(); let sum = 0; for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); sum += Math.hypot(p.x, p.z); } return sum / P.count; }

export function beyond(space: Space, room: Room, rock: readonly Mesh[]): { near: Around; far: Around } {
  // (what reaches only a few metres past the square is the zone's own rock)
  const sand = farLand(room), rocks = rock.filter((m) => away(m) > EDGE + 20), shared = { from: [0, EYE, 0] as V3, width: 4096, smooth: 3, near: 1, air, outline: true, land: () => true };
  return {
    near: around(space, [...rocks.filter((m) => away(m) < NEAR), sand.near], { ...shared, name: 'the country just past the square', where: outside, radius: 360, low: -30, high: 181, height: 288, reach: 1000 }),
    far: around(space, [...rocks.filter((m) => away(m) >= NEAR), sand.whole], { ...shared, name: 'the country behind it', where: (p, m) => outside(p) && (m !== sand.whole || Math.hypot(p.x, p.z) >= NEAR), radius: 487, low: -60, high: 200, height: 320, reach: 1600 }),
  };
}
