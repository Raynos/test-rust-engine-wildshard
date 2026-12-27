import type { Vector3 } from 'three';
import type { Zone } from '../zone.ts';

export const OUTER_BRIDGES = [
  ['millstone', 'hollin'],
  ['northgate', 'brackenfold'],
  ['brackenfold', 'eastwatch'],
  ['eastgate', 'eastwatch'],
  ['eastmarch', 'harrowmere'],
  ['harrowmere', 'gullsrest'],
  ['gullsrest', 'thornlea'],
  ['thornlea', 'southgate'],
] as const;

/** Join the old gate roads to the inhabited middle without opening the gates. */
export function buildOuterRoads(zone: Zone): void {
  for (const [a, b] of OUTER_BRIDGES) {
    zone.bridge(a, b);
    const bridge = zone.ways.ways.find((way) => way.id === `rope:${a}-${b}`);
    if (!bridge) continue;     // travel version: a sky road goes there instead
    roadSign(zone, a, b, bridge.from.pos, bridge.to.pos);
    roadSign(zone, b, a, bridge.to.pos, bridge.from.pos);
  }
}

function roadSign(zone: Zone, from: string, to: string, here: Vector3, there: Vector3): void {
  const { x, z } = zone.isl(from).def;
  const forward = there.clone().sub(here).setY(0).normalize();
  const post = here.clone().addScaledVector(forward, -3.8);
  post.x -= forward.z * 2.25;
  post.z += forward.x * 2.25;
  zone.put(from, post.x - x, post.z - z, 0, 1.2).signpost([
    [zone.ways.placeName(to).toUpperCase(), there.x - post.x, there.z - post.z, 0x50665a],
  ]);
}
