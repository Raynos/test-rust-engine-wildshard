// The travel version: two raised roads that cross east of the middle, a bridge for the raft to pass under, and rides.
import * as THREE from 'three';
import { outsideRoads, solid, type Zone } from '@engine2/sdk';
import type { Materials } from './fen.ts';
import { channelX, fenColour, lerp, smooth, type Land } from './land.ts';

const WIDTH = 14, BRIDGE = 13, DECK = 3.2;
type P3 = readonly [number, number, number];

/** Road height: 0 at the zone's edge, just above the water inside, and up to the bridge over the channel. */
const along = (edge: number): number => 0.6 * smooth(48, 80, edge);
const westEast: P3[] = Array.from({ length: 126 }, (_, i): P3 => {
  const x = -250 + i * 4, climb = 1 - smooth(BRIDGE, 60, Math.abs(x));
  return [x, lerp(along(250 - Math.abs(x)), DECK, climb), 0];
});
/** North to south bows east, round the shrine, the channel and the spawn bank. */
const CROSS_X = 62;
const northSouth: P3[] = Array.from({ length: 126 }, (_, i): P3 => {
  const z = -250 + i * 4, away = Math.abs(z);
  return [CROSS_X * (1 - smooth(60, 195, away)), along(250 - away), z];
});

/** Lays both roads. The ground made after this follows them. */
export function layRoads(zone: Zone): void {
  const look = { width: WIDTH, verge: 2.5, slope: 8, colour: '#6d6a5a', vergeColour: '#33402f' }, middle = 250 + channelX(0);
  // The raft goes under the bridge, so there the ground stays as it was.
  zone.road('west-east', { ...look, points: westEast, from: 'west', to: 'east', bridges: [[middle - BRIDGE + 1, middle + BRIDGE - 1]] });
  zone.road('north-south', { ...look, points: northSouth, from: 'north', to: 'south' });
}
/** The live zone's land with the roads in it, for placing things. */
export const roadLand = (zone: Zone): Land => ({ height: (x, z) => zone.heightAt(x, z), colour: fenColour, toRoad: (x, z) => outsideRoads(zone.roads, x, z) + WIDTH / 2, travel: true });

export function addRoads(zone: Zone, M: Materials): void {
  zone.part('bridge', (part) => {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2 * BRIDGE + 2, 0.4, WIDTH + 1), M.plank);
    deck.name = 'deck'; deck.position.set(0, DECK - 0.2, 0);
    part.add(solid(deck, { surface: 'wood' }));
    for (const x of [-9, 9]) for (const z of [-6, 0, 6]) {
      const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 4.6, 10), M.plank);
      pile.name = 'pile'; pile.position.set(x, 0.6, z);
      part.add(solid(pile, { surface: 'wood' }));
    }
  });
  // Low glowing stones down both edges, so the road reads at night.
  const edges = zone.roads.flatMap((road) => road.beside(12, 0.7)).filter((s, i, all) => outsideRoads(zone.roads, s.x, s.z) > 0.4 && !all.some((o, k) => k < i && Math.hypot(o.x - s.x, o.z - s.z) < 3));
  zone.scatter('road-lights', new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M.capCyan), edges.length, (at, i) => { at.position.set(edges[i].x, edges[i].y - 0.05, edges[i].z); });

  // A tall lantern on each side of every gate, bright enough to see from the far one.
  const tower = new THREE.Group(), stem = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.3, 26, 8).translate(0, 13, 0), M.stone), bowl = new THREE.Mesh(new THREE.SphereGeometry(2.6, 16, 12).translate(0, 28, 0), M.lantern);
  stem.name = 'stem'; bowl.name = 'globe';
  tower.add(stem, bowl);
  const gates = [[0, -240, 0], [0, 240, Math.PI], [240, 0, Math.PI / 2], [-240, 0, -Math.PI / 2]] as const;
  zone.scatter('gate-lanterns', tower, 8, (at, i) => {
    const [x, z] = gates[i >> 1], side = i % 2 ? 11 : -11;
    at.position.set(x === 0 ? side : x, -0.5, z === 0 ? side : z);
  }, { solid: { surface: 'stone' } });

  // Boards at the four gates and where the roads cross. Each looks into the zone.
  const board = (): THREE.Group => {
    const g = new THREE.Group(), plank = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 1.9), M.plank), glow = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 1.6).translate(0, -0.07, 0), M.capCyan);
    plank.name = 'board'; glow.name = 'glow';
    g.add(plank, glow);
    return g;
  };
  const ways = [['north', 4, -236, Math.PI], ['south', 4, 236, 0], ['east', 236, 4, Math.PI / 2], ['west', -236, 4, -Math.PI / 2], ['middle', 30, 4, 0]] as const;
  for (const [name, x, z, facing] of ways) zone.ride(`board-${name}`, { kind: 'board', at: [x, zone.roads.reduce((y, r) => Math.max(y, r.at(x, z)?.y ?? 0), 0) + 0.45, z], facing, craft: board() });
  zone.loss('travel version: the mist is thinner than in the live zone (0.003, not 0.02), so the far gate shows');
}
