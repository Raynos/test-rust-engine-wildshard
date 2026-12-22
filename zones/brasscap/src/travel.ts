// The travel version: the same rock, town and canyon, easy to cross. Four wide roads meet over the middle of the canyon,
// on an iron tower that stands on the Widow, the pillar of rock the river runs round. Nothing here needs three.js, because
// the rock's baker reads it too. Places are in the room's own metres: 0 to 500, and the road at 250.

/** Set before the room's modules load: they lay their roads and rock out as they load. */
export const travel = { on: false };
/** The full version's number, or the travel version's. */
export const either = <T>(full: T, wide: T): T => (travel.on ? wide : full);

export const ROAD_Y = 250;
/** Half of what is levelled, and half of what a rider may count on. */
export const HALF_CUT = 8, HALF_WAY = 6.5;
export type Gate = 'north' | 'east' | 'south' | 'west';
export interface Way { gate: Gate; name: string; /** From the gate to the canyon's rim. */ land: [number, number][]; /** Where the bridge leaves the rim, for the tower. */ rim: [number, number] }
/** The tower's middle. */
export const HUB: [number, number] = [292, 244];
export const WAYS: Way[] = [
  { gate: 'north', name: 'Fort Mercy road', land: [[250, 0], [251, 10], [258, 22], [268, 38], [275, 56], [277, 78], [277.6, 98], [279, 112]], rim: [281, 132] },
  { gate: 'east', name: 'Lazy K road', land: [[500, 250], [490, 248.5], [476, 243], [464, 239.8], [452, 239], [440, 239.8], [428, 244.2], [418, 247.1]], rim: [404, 246.8] },
  { gate: 'south', name: 'High Rim road', land: [[250, 500], [250, 480], [250, 453], [253, 442], [259.5, 431], [271, 418], [283, 405], [288.6, 393]], rim: [289, 378] },
  { gate: 'west', name: 'Boot Hill road', land: [[0, 250], [12, 249], [24, 246], [32, 238], [37, 224], [46, 207], [62, 192], [80, 184], [97.7, 183.9]], rim: [111, 188] },
];
/** Metres from a place to the middle of the nearest wide road, on land and on the bridges. Infinity in the full version. */
export function offRoad(x: number, z: number, bridges = true): number {
  if (!travel.on) return Infinity;
  let best = bridges ? Math.hypot(x - HUB[0], z - HUB[1]) - 11 : Infinity;
  for (const w of WAYS) {
    const pts = bridges ? [...w.land, w.rim, HUB] : [...w.land, w.rim];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best;
}
/** The roads as the rock's baker cuts them: level at 250, cleared above, and filled below where the land dips. South is a tunnel. */
export const cuts = (): { pts: [number, number, number][]; w: number; h: number; fill: number; arch: boolean }[] => (travel.on ? WAYS.flatMap((w) => {
  const [a, b] = w.land, l = Math.hypot(a[0] - b[0], a[1] - b[1]), out: [number, number] = [a[0] + ((a[0] - b[0]) / l) * 30, a[1] + ((a[1] - b[1]) / l) * 30], start = w.gate === 'west' || w.gate === 'east' ? [out[0], a[1]] : [a[0], out[1]];
  // Under the first metres of a bridge the rock is cleared a little deeper, so nothing stands up through its floor.
  const far = Math.hypot(HUB[0] - w.rim[0], HUB[1] - w.rim[1]), on = (s: number, y: number): [number, number, number] => [w.rim[0] + ((HUB[0] - w.rim[0]) / far) * s, y, w.rim[1] + ((HUB[1] - w.rim[1]) / far) * s];
  return [
    { pts: [start, ...w.land, w.rim].map(([x, z]) => [x, ROAD_Y, z] as [number, number, number]), w: HALF_CUT * 2, h: w.gate === 'south' ? 12 : 30, fill: 6, arch: w.gate === 'south' },
    { pts: [on(-6, ROAD_Y), on(12, ROAD_Y), on(34, ROAD_Y)], w: 19, h: 30, fill: 0, arch: false },
  ];
}) : []);
