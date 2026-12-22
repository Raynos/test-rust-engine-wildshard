// The travel version: the same islands, easy to cross. Two sandbars run from side to side and meet inside the Crown Stones, with a boardwalk on
// them at road height; beside each lies a channel for the boat, and a beach all round the zone rises to the road that the engine lays there.
// The room can move an island with all that stands on it (room/world/moves.ts), so no island is cut and none stands in the way.
// Nothing here needs three.js or the room: both read it as they load.

/** Set before the room's modules load: they lay out the land as they load. */
export const travel = { on: false };

/** How far each island steps aside, in metres east and south. The rest stay where the chart has them. */
export const ASIDE: Record<string, readonly [number, number]> = {
  port: [-88, 14], lighthouse: [-20, 0], shoals: [-12, -26], stiltwick: [8, -62], twinpalms: [-24, 40], mossback: [-106, -18],
  ember: [-42, -120], skull: [66, 120], turtle: [28, -22], atoll: [8, 0], wreck: [0, 14], sands: [0, 8],
};
/** The road's half width, the sand's beside it, and where the bridges stand, so that boats and mantas get from one quarter of the sea to the next. */
export const WALK = 6.8, SAND = 9, ROAD = 12, BRIDGE = { at: 100, high: 8.4, flat: 12, ramp: 40, open: 20 } as const, MIDDLE = 17;
const EDGE = 250, DEEP = -80.5;
export type Gate = 'north' | 'east' | 'south' | 'west';
/** Out from the middle. */
export const WAYS: readonly { gate: Gate; dir: readonly [number, number]; hue: number }[] = [
  { gate: 'north', dir: [0, -1], hue: 0xe2503a }, { gate: 'south', dir: [0, 1], hue: 0xe2503a }, { gate: 'east', dir: [1, 0], hue: 0x18a59c }, { gate: 'west', dir: [-1, 0], hue: 0x18a59c },
];

const clamp = (v: number): number => Math.min(1, Math.max(0, v)), soft = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** The road's height, `r` metres from the middle. */
export const roadY = (r: number): number => BRIDGE.high * (1 - soft(BRIDGE.flat, BRIDGE.flat + BRIDGE.ramp, Math.abs(Math.abs(r) - BRIDGE.at)));
/** A beach, by the metres out from where the level sand ends: into the water at 5 m, over the boat's depth at 11, then down the reef's face. */
const beach = (d: number, top: number): number => {
  // (no straight crease: through clear water it would show as a line)
  const line = [[0, top], [2, top - .12], [4, -.95], [6, -1.7], [8, -2.75], [10, -4.2], [12, -6.2], [15, -11], [21, -40], [25, DEEP]]; if (d <= 0) return top; for (let i = 1; i < line.length; i++) if (d < line[i][0]) { const [a, y] = line[i - 1], [b, w] = line[i]; return y + (w - y) * (d - a) / (b - a); } return DEEP;
};
/** Slow bends of the shore, 0 to 1. */
const bend = (s: number, k: number): number => .5 + .28 * Math.sin(s * .047 + k) + .22 * Math.sin(s * .113 + k * 2.7);

/** Buttresses and clefts of a reef's face, -1 to 1: no two alike, a few metres to some twenty across. */
const knob = (x: number, z: number): number => .4 * Math.sin(x * .31 + 1.7 * Math.sin(z * .19)) + .35 * Math.sin(z * .37 + 1.9 * Math.sin(x * .23 + 2)) + .25 * Math.sin((x + z) * .71 + 2.3 * Math.sin((x - z) * .29));

/** How far a place lies out from the nearest sandbar's level top. */
function out(x: number, z: number): number {
  const across = Math.min(Math.abs(x), Math.abs(z)), along = Math.max(Math.abs(x), Math.abs(z));
  return Math.min(Math.hypot(x, z) - MIDDLE, Math.hypot(Math.max(0, across - SAND), Math.max(0, BRIDGE.open - Math.abs(along - BRIDGE.at))));
}
/** The land of the travel version, from what the room has there. */
export function shape(x: number, z: number, was: number): number {
  const steep = (d: number): number => d + soft(7, 16, d) * 5.5 * knob(x, z);
  const ax = Math.abs(x), az = Math.abs(z), side = EDGE - Math.max(ax, az), s = ax > az ? z + Math.sign(x) * 700 : x + Math.sign(z) * 300, off = out(x, z), along = Math.max(ax, az);
  // by the gates the beach is narrow, so a boat can lie close to the road
  const near = soft(26, 48, Math.min(ax, az)), rim = beach(steep(side - 3 - near * 12 * bend(s, 1.3)), 0), bar = beach(steep(off - soft(18, 26, Math.min(Math.abs(along - BRIDGE.at), 250 - along)) * 6 * bend(along + Math.sign(ax > az ? x : z) * 90 + Math.sign(ax > az ? z : x) * 41, 4.1) * soft(20, 34, along)), -.6);
  let h = Math.max(was, rim, bar);
  // no cliff stands in the zone's edge, and nothing stands on the road
  h += (0 - h) * (1 - soft(2, 14, side)) * (h > 0 ? 1 : 0);
  if (off <= 0) h = -.6; else if (h > bar && Math.min(ax, az) < SAND + 5 && was > bar) h += (bar - h) * (1 - soft(0, 5, off));
  return h;
}
/** Is this new sand, and not an island's? */
export const isNew = (h: number, was: number): boolean => h > was + .01;
/** Places nothing may be planted: x, z, radius. */
export function clear(): { x: number; z: number; r: number; layer: 'upper' }[] {
  const list: { x: number; z: number; r: number; layer: 'upper' }[] = [{ x: 0, z: 0, r: MIDDLE + 2, layer: 'upper' }];
  if (!travel.on) return [];
  for (const { dir: [dx, dz] } of WAYS) for (let r = 18; r <= 250; r += 4) list.push({ x: dx * r, z: dz * r, r: 10.5, layer: 'upper' });
  return list;
}
/** The pirate ship keeps to one quarter of the sea, round Turtle Rock. */
export const ROUND: readonly (readonly [number, number])[] = [[44, -74], [60, -68], [76, -80], [80, -108], [82, -140], [76, -168], [58, -178], [41, -166], [37, -138], [38, -104]];
/** Where the nine stones of the Crown stand: angle and distance. Two in each quarter, clear of the ways and the channel; the ninth on the sand inside. */
export function stone(i: number): { a: number; r: number } {
  if (!travel.on) return { a: (i / 9) * 6.283, r: 50 };
  return i === 8 ? { a: -2.36, r: 14.5 } : { a: Math.floor(i / 2) * Math.PI / 2 + (i % 2 ? .97 : .6), r: 50 };
}
/** How much of the swell reaches a place: little between the sandbars and the shore, where the boats lie. */
export const calm = (x: number, z: number): number => .3 + .7 * soft(16, 60, Math.min(out(x, z), EDGE - Math.max(Math.abs(x), Math.abs(z))));
