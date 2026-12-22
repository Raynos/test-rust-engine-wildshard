import { Vector3 } from 'three';
import type { Zone } from '../zone.ts';

type Stop = [island: string, x: number, z: number];

/** The lower isles can be explored before the Great Updraft opens. The older
 * service works lead back to Fisher’s Cove and leave Quill’s shortcut intact. */
export function buildUnderglowWays(zone: Zone): void {
  wind(zone, 'deep_driftwood', ['fisher_cove', -18, -12], ['driftwood', 5, 10], [
    [-143, 128, 43], [-149, 105, 4], [-159, 82, -38],
  ], 'Shoal current');
  vent(zone, 'deep_mushrooms', ['driftwood', 11, -12], ['mushroom_terraces', -12, 10], 38, 5.4, 'Terrace lift');
  wind(zone, 'deep_lowmere', ['mushroom_terraces', 28, -4], ['lowmere', -3, 21], [
    [-20, 170, -104], [-7, 166, -99], [10, 149, -94], [32, 121, -95], [37, 95, -108], [29, 75, -121],
  ], 'Lowmere spillway', 6.6);
  vent(zone, 'deep_hollow', ['lowmere', 19, -10], ['smugglers_hollow', -12, -6], 32, 6.5, 'Hollow lift');
  wind(zone, 'deep_rootfall', ['smugglers_hollow', -21, 11], ['rootfall', 9, -3], [
    [112, 154, -62], [85, 128, 18], [78, 115, 77], [33, 98, 119], [-4, 92, 140],
  ], 'Underglow return current');
  vent(zone, 'deep_fisher', ['rootfall', -13, -12], ['fisher_cove', 8, 17], 19, 4.7, 'Cove lift');
}

function vent(zone: Zone, id: string, from: Stop, to: Stop, height: number, seconds: number, noun: string): void {
  const target = landing(zone, to, .75);
  const p = zone.pt(...from);
  sign(zone, from, p, target, to[0]);
  zone.vent(...from, target, height, seconds, { id, from: from[0], to: to[0], noun });
}

function wind(zone: Zone, id: string, from: Stop, to: Stop, points: [number, number, number][], noun: string, radius = 5.4): void {
  const start = zone.pt(...from, 1.05);
  const target = landing(zone, to, 2.1);
  const line = [start, ...points.map((p) => new Vector3(...p)), target];
  zone.river(id, line, radius, 24, true, { from: from[0], to: to[0], noun });
  const current = zone.h.flows.river(id)!;
  current.alignedEntry = true;
  current.exitSpeed = 8;
  current.exitFade = 8;
  zone.h.world.clearFlyingRocks(current.pts, radius + 1);
  zone.h.world.addClearing(from[0], start.x, start.z, 5);
  sign(zone, from, start, line[1], to[0]);
}

function landing(zone: Zone, stop: Stop, lift: number): Vector3 {
  const p = zone.pt(...stop, lift);
  zone.h.world.addClearing(stop[0], p.x, p.z, 6);
  return p;
}

function sign(zone: Zone, [island, x, z]: Stop, start: Vector3, lead: Vector3, to: string): void {
  const fwd = lead.clone().sub(start).setY(0).normalize();
  zone.put(island, x - fwd.z * 2.9 - fwd.x * 2, z + fwd.x * 2.9 - fwd.z * 2, 0, 1.2).signpost([
    [zone.ways.placeName(to).toUpperCase(), fwd.x, fwd.z, 0x146e79],
  ]);
}
