// The easy-to-cross version: the routes along both wide roads, and a camel to ride at each gate and at the crossing.
import { Group, Mesh, type BufferGeometry, type Texture } from 'three';
import type { Road, Zone } from '@engine2/sdk';
import { camelMaterial } from '../shaders/camel.ts';
import { makeCamel } from './room/render/creatures/camel.ts';
import { WIDTH, wide } from './wide.ts';
import { Float32BufferAttribute } from 'three';

/** The room's saddled camel, standing. It looks to -z. */
function camel(seed: number): BufferGeometry {
  const from = makeCamel({ seed, saddled: true }).mesh.geometry as BufferGeometry, g = from.clone(), P = g.getAttribute('position'), C = g.getAttribute('color'), F = g.getAttribute('finish'), W = g.getAttribute('weft'), n = P.count, each = (size: number, f: (i: number) => number[]): Float32BufferAttribute => new Float32BufferAttribute(Array.from({ length: n }, (_, i) => f(i)).flat(), size);
  g.setAttribute('uv', each(2, (i) => [W.getX(i), W.getY(i)])); g.setAttribute('aRest', each(4, (i) => [P.getX(i), P.getY(i), P.getZ(i), F.getX(i)])); g.setAttribute('color', each(4, (i) => [C.getX(i), C.getY(i), C.getZ(i), 1]));
  for (const k of ['skinIndex', 'skinWeight', 'aGlow', 'finish', 'weft']) g.deleteAttribute(k);
  g.userData = {}; g.name = 'camel'; return g;
}
export type CamelAt = readonly [name: string, x: number, z: number, facing: number, seed: number];
export function camels(zone: Zone, noise: Texture, height: (x: number, z: number) => number, at: readonly CamelAt[]): void {
  const skin = camelMaterial(noise);
  for (const [name, x, z, facing, seed] of at) { const body = new Mesh(camel(seed), skin), craft = new Group(); body.name = 'camel'; craft.add(body); zone.ride(`camel ${name}`, { kind: 'animal', at: [x, height(x, z), z], facing, craft }); }
}
export function travel(zone: Zone, noise: Texture, height: (x: number, z: number) => number): void {
  const line = (r: Road): [number, number, number][] => r.line.map(([x, , z]) => [x, height(x, z), z]), [ns, we] = wide.roads;
  zone.route(ns.name, { from: 'north', to: 'south', width: WIDTH, points: line(ns) }); zone.route(we.name, { from: 'west', to: 'east', width: WIDTH, points: line(we) });
  camels(zone, noise, height, [['north', 3.8, -233, Math.PI, 3], ['south', 3.8, 233, 0, 1], ['east', 231, 3.6, Math.PI / 2, 2], ['west', -233, -3.6, -Math.PI / 2, 5], ['crossing', 2, -44, -2.2, 7]]);
}
