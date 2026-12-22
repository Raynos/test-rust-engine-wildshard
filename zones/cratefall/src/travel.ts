// The travel version: the same yard, easy to cross. Two roads 13 m wide run from gate to gate and meet round the Mainspring.
// The great wall, the town's gates, the clock tower's arch and the houses along the street stand wider for them.
// Nothing here needs three.js or the room, because the room's modules read it as they load.

/** Set before the room's modules load: they lay out the town and its roads as they load. */
export const travel = { on: false };
/** The full version's number, or the travel version's. */
export const either = <T>(full: T, wide: T): T => (travel.on ? wide : full);

/** The places under the yard that stairs lead to (src/ways.ts), and so are part of the travel version. */
export const OPEN: readonly string[] = ['vault', 'locks', 'workings', 'arena'];
/** Whether stairs stand where the room has the lift that takes you to a place, or back up from where you arrive. */
export const noLift = (place: string): boolean => travel.on && OPEN.includes(place);

/** Half of what is paved, and what a rider may count on. */
export const HALF_PAVED = 6.5, WIDTH = 12;
/** The two great gates at the wall's ends, over the north and south roads: the East Gate again, two fifths bigger. */
export const GREAT = { x: -4.2, z: 222, scale: 1.4 };
type Line = [number, number][];
const north: Line = [[0, -250], [0, -247], [-.5, -241.5], [-4.2, -234], [-4.2, -229], [-4.2, -222], [-4.2, -212], [-8, -195], [-12, -160], [-17.4, -105], [-23.4, -80], [-22, -60], [-22, -42]];
/** The four roads outside the town, where the travel version bends them otherwise. */
export const LANES: { west: Line; east: Line; north: Line; south: Line } = {
  west: [[-250, 0], [-240, 0], [-205, 5], [-155, -3], [-125, 0], [-104, 0]],
  east: [[10, 0], [34, 0], [62, 6], [96, 3], [120, 0], [150, -2], [186, -.4], [202, -2.6], [210.5, -8.2], [219, -9], [233, -2], [240, 0], [250, 0]],
  north, south: north.map(([x, z]) => [x, -z] as [number, number]).reverse(),
};
/** How each road goes round the Mainspring. */
const ROUND: { we: Line; ns: Line } = {
  we: [[-48, 0], [-42.5, .7], [-36.5, 4.9], [-31.3, 9.2], [-26.5, 11.6], [-22, 12.2], [-17.5, 11.6], [-12.7, 9.2], [-8.2, 5], [-3.8, .6], [0, 0], [4, 0]],
  ns: [[-22, -22], [-21, -17], [-18.2, -13.4], [-14.6, -10.4], [-11.2, -6.2], [-9.8, 0], [-11.2, 6.2], [-14.6, 10.4], [-18.2, 13.4], [-21, 17], [-22, 22]],
};
const smooth = (p: Line): Line => {
  const out: Line = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]], n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 3));
    for (let k = 0; k < n; k++) { const t = k / n, at = (j: 0 | 1): number => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push([at(0), at(1)]); }
  }
  out.push(p[p.length - 1]); return out;
};
/** The middle of each road, from gate to gate. */
export const ROUTES: { name: string; from: 'west' | 'north'; to: 'east' | 'south'; line: Line }[] = [
  { name: 'Brasswick road', from: 'west', to: 'east', line: [...smooth(LANES.west), ...smooth(ROUND.we), ...smooth(LANES.east)] },
  { name: 'Wall road', from: 'north', to: 'south', line: [...smooth(LANES.north), ...smooth(ROUND.ns), ...smooth(LANES.south)] },
];
/** Metres from a place to the edge of what a rider counts on; less than 0 on the road. Infinity in the full version. */
export function offRoad(x: number, z: number): number {
  if (!travel.on) return Infinity;
  let best = Infinity;
  for (const { line } of ROUTES) for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best - WIDTH / 2;
}
/** Whether nobody on a road would miss a piece this large, standing here: what the travel version leaves out, drawn and solid alike. */
export function unmissed(x: number, z: number, size: number): boolean {
  if (!travel.on || size >= .8) return false;
  const d = offRoad(x, z); return d > (size < .5 ? 8 : 40);
}
