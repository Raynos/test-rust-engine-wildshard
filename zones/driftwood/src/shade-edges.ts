// The cook bakes light at corners, and halfway along sides over 3 m. So where the edge of a shadow crosses a triangle, that triangle has to stay as
// it is: cut another way, the same shadow turns up in other places, or as a wide smear.
import { lightOn, type Space } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';

/** How far the light may differ within a triangle that may still be cut another way, as a share of full sunlight. */
const EVEN = .1;
export interface Lit { geometry: BufferGeometry; /** Three points for each triangle that is looked at: all of them, if it isn't given. */ triangles?: ArrayLike<number> }

/** For each shape, the points that have to stay: 1 for each corner of a triangle whose light isn't the same at its corners, the middle of its sides and its own middle. Ask once everything stands. */
export function shadeEdges(space: Space, shapes: readonly Lit[]): Uint8Array[] {
  const lists = shapes.map((s) => s.triangles ?? s.geometry.index!.array), hold = shapes.map((s) => new Uint8Array(s.geometry.attributes.position.count));
  // (the light is asked for once for all shapes: each time, everything that stands is sorted anew)
  const at: number[] = [], facing: number[] = [], number = shapes.map((s) => new Int32Array(s.geometry.attributes.position.count).fill(-1));
  const v = new Vector3(), n = new Vector3(), put = (): number => { n.normalize(); facing.push(n.x, n.y, n.z); return at.push(v.x, v.y, v.z) / 3 - 1; };
  lists.forEach((l, s) => { const { position: P, normal: N } = shapes[s].geometry.attributes; for (let t = 0; t < l.length; t++) if (number[s][l[t]] < 0) { v.fromBufferAttribute(P as BufferAttribute, l[t]); n.fromBufferAttribute(N as BufferAttribute, l[t]); number[s][l[t]] = put(); } });
  const lights = (row = 0): { sun: Float32Array; sky: Float32Array } => {
    // (between corners only the sun counts, whose shadows have the edges. Told that the points are a grid, the SDK works out the sky for one in four.)
    if (row) while (at.length / 3 % row) { at.push(...at.slice(-3)); facing.push(...facing.slice(-3)); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(at), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(facing), 3)); return lightOn(space, new Mesh(g), row);
  };
  if (!at.length) return hold;
  const first = lights(), corner = first.sun.map((sun, i) => sun + first.sky[i]), left: [number, number, number][] = [], sides = new Map<string, number>(), spots: number[][] = [];
  at.length = facing.length = 0;
  lists.forEach((l, s) => {
    const { position: P, normal: N } = shapes[s].geometry.attributes, w = new Vector3(), between = (of: number[]): number => { v.set(0, 0, 0); n.set(0, 0, 0); for (const i of of) { v.add(w.fromBufferAttribute(P as BufferAttribute, i)); n.add(w.fromBufferAttribute(N as BufferAttribute, i)); } v.divideScalar(of.length); return put(); };
    for (let t = 0; t < l.length; t += 3) {
      const c = [l[t], l[t + 1], l[t + 2]], light = c.map((i) => corner[number[s][i]]); if (Math.max(...light) - Math.min(...light) > EVEN) { for (const i of c) hold[s][i] = 1; continue; }
      left.push([s, t, c.reduce((sum, i) => sum + first.sun[number[s][i]], 0) / 3]);
      spots.push([...c.map((a, k) => { const b = c[(k + 1) % 3], key = `${s} ${Math.min(a, b)} ${Math.max(a, b)}`; let i = sides.get(key); if (i === undefined) sides.set(key, (i = between([a, b]))); return i; }), between(c)]);
    }
  });
  if (at.length) { const inner = lights(Math.max(2, Math.ceil(Math.sqrt(at.length / 3)))).sun; left.forEach(([s, t, sun], i) => { if (spots[i].some((p) => Math.abs(inner[p] - sun) > EVEN)) for (let k = 0; k < 3; k++) hold[s][lists[s][t + k]] = 1; }); }
  return hold;
}

/** The triangles with a side of `least` metres or more: on smaller ones nobody can tell where in them a shadow ends. */
export function large(g: BufferGeometry, least: number): number[] {
  const P = g.attributes.position as BufferAttribute, I = g.index!.array, p = [new Vector3(), new Vector3(), new Vector3()], out: number[] = [];
  for (let t = 0; t < I.length; t += 3) { p.forEach((v, k) => v.fromBufferAttribute(P, I[t + k])); if (Math.max(p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])) >= least) out.push(I[t], I[t + 1], I[t + 2]); }
  return out;
}
