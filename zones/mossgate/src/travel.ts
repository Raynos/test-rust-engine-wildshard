// The travel version: the same hills, easy to cross. Two wide dirt roads run from gate to gate and meet in a wide ring
// round the village, whose own paths, wall and pond stay as they are. The room's own code asks here, in places marked "travel".

/** Set before the room's modules load: they lay their roads out as they load. */
export const travel = { on: false, /** the land's height, set once the land is made */ height: null as null | ((x: number, z: number) => number) };

type V2 = readonly [number, number];
type RoadLike = { pts: V2[]; w: number; grade?: number; profile?: false; ford?: false; ys?: number[] };

/** Half the wide roads' trodden width, metres. */
export const HALF_ROAD = 7;
/** How steep a wide road may be, as rise over run: 18 degrees. */
export const WIDE_GRADE = .32;
/** The ring keeps clear of the village wall, and swings out past the root lift in the west. */
export const RING: V2[] = Array.from({ length: 41 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2, west = Math.max(0, -Math.cos(a)) ** 3, r = 43 + 7.5 * west;
  return [i % 40 === 10 || i % 40 === 30 ? 0 : +(Math.cos(a) * r).toFixed(2), i % 20 === 0 ? 0 : +(Math.sin(a) * r).toFixed(2)] as const;
});
/** Corners cut twice, so a wide road bends instead of turning on the spot. */
const eased = (l: V2[], times = 2): V2[] => (times ? eased(l.flatMap((p, i): V2[] => (i === 0 || i === l.length - 1 ? [p] : [l[i - 1], l[i + 1]].map((q) => { const long = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(.25, 14 / long); return [+(p[0] + (q[0] - p[0]) * t).toFixed(2), +(p[1] + (q[1] - p[1]) * t).toFixed(2)] as const; }))), times - 1) : l);
/** From the ring out to the gates, and just past them. */
export const WIDE = {
  north: [[0, -43], [6, -84], [16, -128], [14, -176], [6, -214], [0, -236], [0, -252]] as V2[],
  south: [[0, 43], [10, 84], [12, 132], [4, 190], [0, 236], [0, 252]] as V2[],
  east: [[43, 0], [84, 3], [128, -4], [180, -10], [236, 0], [252, 0]] as V2[],
  west: [[-50.5, 0], [-84, 20], [-128, 18], [-186, 6], [-236, 0], [-252, 0]] as V2[],
};
for (const id of ['north', 'south', 'east', 'west'] as const) WIDE[id] = eased(WIDE[id]);
const wide = new Set<object>();
export const isWide = (road: object): boolean => wide.has(road);

/** The room's roads with the four main ones cut back to the village, and the wide ones after them. */
export function widen(roads: RoadLike[]): RoadLike[] {
  if (!travel.on) return roads;
  const paths: V2[][] = [[[0, -9], [0, -34], [0, -43]], [[0, 22], [0, 36], [0, 43]], [[15, 5], [36, 1.4], [43, 0]], [[-15, 5], [-36, 0], [-50.5, 0]]];
  const big: RoadLike[] = [RING, WIDE.north, WIDE.south, WIDE.east, WIDE.west].map((pts) => ({ w: HALF_ROAD, pts, grade: WIDE_GRADE }));
  for (const r of big) wide.add(r);
  return [...paths.map((pts) => ({ w: 3.2, pts })), ...big, ...roads.slice(4)];
}
const LINES = [RING, ...Object.values(WIDE)] as V2[][];
/** The nearest point of a wide road's middle line, and how far it is. */
export function wideRoad(x: number, z: number, lines = LINES): { d: number; x: number; z: number } {
  const best = { d: 1e9, x: 0, z: 0 };
  if (travel.on) for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [ax, az] = l[i - 1], dx = l[i][0] - ax, dz = l[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best.d) { best.d = d; best.x = px; best.z = pz; }
  }
  return best;
}
/** The ring's bank gives way where a wide road leaves it. */
export const openRing = (x: number, z: number, past: number): number => { const t = (v: number): number => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); }; return 1 - t(past / 1.2) * (1 - t((wideRoad(x, z, LINES.slice(1)).d - HALF_ROAD + 1) / 4)); };
/** Where a thing the room set beside its narrow road stands now: straight out to the wide road's side. A gate stands across the road and stays. */
export function aside(x: number, z: number): V2 {
  const q = wideRoad(x, z), room = HALF_ROAD + 2.2;
  if (q.d >= room || q.d < 1) return [x, z];
  return [q.x + (x - q.x) / q.d * room, q.z + (z - q.z) / q.d * room];
}
/** The full version's number, or the travel version's. */
export const either = <T>(full: T, wideOne: T): T => (travel.on ? wideOne : full);
