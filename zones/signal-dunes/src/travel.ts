// The easy-to-cross version: the routes along both wide roads, and a camel to ride at each gate and at the crossing.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, type Texture } from 'three';
import type { Road, Zone } from '@engine2/sdk';
import { camelMaterial } from '../shaders/camel.ts';
import { makeCamel } from './room/render/creatures/camel.ts';
import { slim } from './slim.ts';
import { WIDTH, wide } from './wide.ts';

/** The room's saddled camel, standing. It looks to -z. */
function camel(seed: number): BufferGeometry {
  const from = makeCamel({ seed, saddled: true }).mesh.geometry as BufferGeometry, g = from.clone(), P = g.getAttribute('position'), C = g.getAttribute('color'), F = g.getAttribute('finish'), W = g.getAttribute('weft'), n = P.count, each = (size: number, f: (i: number) => number[]): Float32BufferAttribute => new Float32BufferAttribute(Array.from({ length: n }, (_, i) => f(i)).flat(), size);
  g.setAttribute('uv', each(2, (i) => [W.getX(i), W.getY(i)])); g.setAttribute('aRest', each(4, (i) => [P.getX(i), P.getY(i), P.getZ(i), F.getX(i)])); g.setAttribute('color', each(4, (i) => [C.getX(i), C.getY(i), C.getZ(i), 1]));
  for (const k of ['skinIndex', 'skinWeight', 'aGlow', 'finish', 'weft']) g.deleteAttribute(k);
  g.userData = {}; g.name = 'camel'; return g;
}
/** Camels are one shape in other colours. Each comes back in up to three pieces, and pieces of the same colours are one: what looks alike on all of them,
 *  and the loose parts whose colour goes with the first or the second of two things, the coat and the tack. */
function sorted(all: BufferGeometry[]): BufferGeometry[][] {
  const g = all[0], P = g.getAttribute('position'), I = g.index!.array, n = P.count, up = Int32Array.from({ length: n }, (_, i) => i), first = new Map<string, number>();
  if (all.some((o) => o.getAttribute('position').count !== n || o.index!.count !== I.length || !(P.array as Float32Array).every((v, i) => v === o.getAttribute('position').array[i]))) return all.map((o) => [o]);
  const top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = (a: number, b: number): void => { up[top(a)] = top(b); };
  for (let i = 0; i < n; i++) { const k = `${P.getX(i)} ${P.getY(i)} ${P.getZ(i)}`, j = first.get(k); if (j === undefined) first.set(k, i); else join(i, j); }
  for (let t = 0; t < I.length; t += 3) { join(I[t], I[t + 1]); join(I[t], I[t + 2]); }
  // Which camels wear the same colours on a loose part: '00102' is five camels of which the third and the fifth stand out.
  const C = all.map((o) => o.getAttribute('color').array), alike = all.map(() => new Map<number, number>());
  for (const [k, m] of alike.entries()) for (let j = 0; j < k; j++) { const off = new Set<number>(); for (let i = 0; i < n; i++) if ([0, 1, 2].some((c) => C[k][i * 4 + c] !== C[j][i * 4 + c])) off.add(top(i)); for (let i = 0; i < n; i++) if (top(i) === i && !off.has(i) && !m.has(i)) m.set(i, j); }
  const kind = (t: number): string => alike.map((m, k) => m.get(top(I[t])) ?? k).join(' '), kinds = new Map<string, number[]>();
  for (let t = 0; t < I.length; t += 3) { const k = kind(t); let l = kinds.get(k); if (!l) kinds.set(k, (l = [])); l.push(I[t], I[t + 1], I[t + 2]); }
  const made = new Map<string, BufferGeometry>();
  return all.map((o, k) => [...kinds].map(([key, index]) => {
    const id = `${key}: ${key.split(' ')[k]}`; let part = made.get(id); if (part) return part;
    const to = new Map<number, number>(), I = index.map((i) => { let j = to.get(i); if (j === undefined) to.set(i, (j = to.size)); return j; }); part = new BufferGeometry(); part.name = 'camel';
    for (const [name, a] of Object.entries(o.attributes)) part.setAttribute(name, new Float32BufferAttribute([...to.keys()].flatMap((i) => Array.from({ length: a.itemSize }, (_, c) => a.getComponent(i, c))), a.itemSize));
    part.setIndex(I); part = slim(part, .005); made.set(id, part); return part;
  }));
}
export type CamelAt = readonly [name: string, x: number, z: number, facing: number, seed: number];
export function camels(zone: Zone, noise: Texture, height: (x: number, z: number) => number, at: readonly CamelAt[]): void {
  const skin = camelMaterial(noise), dressed = sorted(at.map((a) => camel(a[4])));
  for (const [i, [name, x, z, facing]] of at.entries()) { const craft = new Group(); for (const g of dressed[i]) { const body = new Mesh(g, skin); body.name = 'camel'; craft.add(body); } zone.ride(`camel ${name}`, { kind: 'animal', at: [x, height(x, z), z], facing, craft }); }
}
export function travel(zone: Zone, noise: Texture, height: (x: number, z: number) => number): void {
  const line = (r: Road): [number, number, number][] => r.line.map(([x, , z]) => [x, height(x, z), z]), [ns, we] = wide.roads;
  zone.route(ns.name, { from: 'north', to: 'south', width: WIDTH, points: line(ns) }); zone.route(we.name, { from: 'west', to: 'east', width: WIDTH, points: line(we) });
  camels(zone, noise, height, [['north', 3.8, -233, Math.PI, 3], ['south', 3.8, 233, 0, 1], ['east', 231, 3.6, Math.PI / 2, 2], ['west', -233, -3.6, -Math.PI / 2, 5], ['crossing', 2, -44, -2.2, 7]]);
}
