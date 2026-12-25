// The easy-to-cross version: the same roads kept free twice as wide, nothing standing on them, tall banners at the gates and boards to ride.
import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Zone } from '@engine2/sdk';
import { ROADS } from '../trailer/ground.js';
import { HOUSES } from '../trailer/village.js';
import { matterMaterial, plantMaterial } from '../shaders/index.ts';
import { height } from './land.ts';
import { swing } from './trees.ts';

const WIDTH = 13;
type P = [number, number];
/** Call it before anything asks for the land: it widens the roads. Returns whether a place must stay free. */
export function crossing(zone: Zone): (x: number, z: number) => boolean {
  if (!zone.travel) return () => false;
  // Free and level over 13 m, but trodden over less than half of it; the rest is lawn.
  for (const road of ROADS as { half: number; paint?: number }[]) { road.half = 6.5; road.paint = 2.7; }
  // The shelter at the end of this house would stand on the wider west road.
  const house = (HOUSES as { at: number[]; to: number[] }[])[3]; house.at[1] += 1.5; house.to[1] += 1.5;
  const [north, south, east, west] = ROADS.map((r) => (r.pts as P[]).slice(1, -1).concat([[Math.sign(r.pts.at(-1)![0]) * 250, Math.sign(r.pts.at(-1)![1]) * 250]]));
  const ways: [string, 'north' | 'west', 'south' | 'east', P[]][] = [['north-south', 'north', 'south', [...north.reverse(), [0, 0], ...south]], ['west-east', 'west', 'east', [...west.reverse(), [0, 0], ...east]]];
  const lines = ways.map(([name, from, to, pts]) => {
    const line: [number, number, number][] = [];
    pts.forEach(([x, z], i) => { const [a, b] = pts[i - 1] ?? [x, z], n = Math.max(1, Math.ceil(Math.hypot(x - a, z - b) / 4)); for (let k = i ? 1 : n; k <= n; k++) { const X = a + ((x - a) * k) / n, Z = b + ((z - b) * k) / n; line.push([X, height(X, Z), Z]); } });
    zone.route(name, { from, to, width: 12, points: line });
    return line;
  });
  furnish(zone);
  return (x, z) => lines.some((line) => line.some(([X, , Z]) => Math.hypot(X - x, Z - z) < WIDTH / 2 + 2));
}

function furnish(zone: Zone): void {
  const wood = matterMaterial('wood'), cloth = plantMaterial('banner', { through: 0.45, rough: 0.9, sway: 1 }), tan = new MeshStandardMaterial({ name: 'board', color: '#8a6a44', roughness: 0.7 });
  // Two banners at each gate, eighteen metres up, so the far gate shows from the near one.
  const banner = new Group(), sheet = new BoxGeometry(0.03, 7, 2.6, 1, 6, 4).translate(0, 14, 1.4);
  const paint = (g: BoxGeometry | CylinderGeometry, c: string): void => { const m = new Color(c).toArray(), n = g.getAttribute('position').count; g.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => m[i % 3]), 3)); };
  const pole = new CylinderGeometry(0.16, 0.26, 18, 8).translate(0, 9, 0);
  paint(sheet, '#b5281a'); paint(pole, '#7a6350');
  banner.add(new Mesh(pole, wood), new Mesh(swing(sheet, (_x, _y, z) => 0.35 * Math.max(0, z - 0.1)), cloth));
  const at: [number, number, number][] = [[-10, -244, 0], [10, -244, 0], [-10, 244, 0], [10, 244, 0], [-244, -10, 1], [-244, 10, 1], [244, -10, 1], [244, 10, 1]];
  zone.scatter('gate banners', banner, at.length, (p, i) => { const [x, z, side] = at[i]; p.position.set(x, height(x, z) - 0.3, z); p.rotation.y = side ? 0 : Math.PI / 2; });
  const spots: [string, number, number, number][] = [['north', 3.5, -236, Math.PI], ['south', 3.5, 236, 0], ['east', 236, 3.5, Math.PI / 2], ['west', -236, 3.5, -Math.PI / 2], ['middle', 5, 2, 0]];
  for (const [name, x, z, facing] of spots) { const g = new Group(), plank = new Mesh(new BoxGeometry(0.6, 0.08, 1.9), tan); plank.name = 'board'; g.add(plank); zone.ride(`board-${name}`, { kind: 'board', at: [x, height(x, z) + 0.45, z], facing, craft: g }); }
}
