// From the trailer: hub/core/ground.js at shard-showcase@65485a9eae81. Changed: a road may be painted narrower than it is kept free, feet wear spots, plates and cracks fade out in the last 16 m, where the road strip begins.
// The lie of the village square: where everything is, and the height of the
// ground at any x, z. Metres; the crossroads is 0, 0; x east, z south.
import { cell, clamp, fbm, lerp, noise2, smooth } from './rng.js';

export const HALF = 250; // the square
export const REACH = 312.5; // where the next square begins

/** Places other lanes stand things on. The README lists them too. */
export const PLACES = {
  waking: [-101.5, 111.5], // in the tall grass beside the footpath; the village is down to the north-east
  walkIn: [[-98, 114], [-86, 98], [-74, 88], [-60, 80], [-47, 64], [-38, 48], [-29, 35], [-19, 24], [-13, 19]],
  table: [-15, 13.5], // the elder's stone table, on the green
  green: { at: [-15, 13.5], radius: 10 },
  border: [0, -225], // a wall of light here has 25 m of level ground on both sides
  level: { x: [-18, 34], z: [-312, -44] }, // the north road's level strip
  crowds: [ // each holds 40 people with a metre and a half to spare
    { at: [2, 0], radius: 9, name: 'crossroads' },
    { at: [-15, 13.5], radius: 10, name: 'the green' },
    { at: [8, -74], radius: 13, name: 'north meadow' },
    { at: [24, 74], radius: 13, name: 'south meadow' },
  ],
  gaps: { // where the eight ways leave the square
    n: [0, -250], ne: [236, -236], e: [250, 0], se: [236, 236], s: [0, 250], sw: [-236, 236], w: [-250, 0], nw: [-236, -236],
  },
  windmill: [-104, -108],
};

const cross = (a, b) => [a, b];
export const ROADS = [
  { half: 2.7, pts: cross([0, 0], [0, -REACH]) },
  { half: 2.5, pts: [[0, 0], [3, 40], [-4, 110], [3, 180], [0, 240], [0, REACH]] },
  { half: 2.5, pts: [[0, 0], [45, 2], [110, -6], [180, 5], [240, 0], [REACH, 0]] },
  { half: 2.5, pts: [[0, 0], [-45, -2], [-105, 6], [-180, -4], [-240, 0], [-REACH, 0]] },
];
export const PATHS = [
  { half: 0.75, pts: PLACES.walkIn },
  { half: 0.7, pts: [[-13, 19], [-6, 10], [0, 3]] },
  { half: 0.9, pts: [[-98, 114], [-122, 140], [-158, 172], [-200, 204], [-238, 238]] },
  { half: 0.9, pts: [[-46, -2], [-72, -40], [-84, -84], [-130, -136], [-186, -180], [-238, -238]] },
  { half: 0.9, pts: [[58, 1], [96, -38], [142, -96], [180, -160], [238, -238]] },
  { half: 0.9, pts: [[-1, 92], [38, 118], [98, 140], [168, 182], [238, 238]] },
  { half: 0.6, pts: [[-84, -84], [-96, -98], [-104, -103]] },
];

/** crops: centre, half sizes, turn in degrees */
export const FIELDS = [
  { kind: 'wheat', at: [-85, 57], half: [26, 17], turn: 49 },
  { kind: 'veg', at: [-33, 76], half: [15, 17], turn: 49 },
  { kind: 'wheat', at: [-66, -168], half: [38, 24], turn: 4 },
  { kind: 'flax', at: [-74, -128], half: [26, 10], turn: 4 },
  { kind: 'green', at: [-60, -50], half: [17, 15], turn: -8 },
  { kind: 'wheat', at: [66, 70], half: [25, 18], turn: -12 },
  { kind: 'green', at: [64, 33], half: [19, 12], turn: -8 },
  { kind: 'veg', at: [84, -40], half: [17, 14], turn: 14 },
  { kind: 'hay', at: [-158, 48], half: [30, 24], turn: -10 },
  { kind: 'flax', at: [52, 108], half: [22, 9], turn: -12 },
  { kind: 'wheat', at: [150, -48], half: [30, 22], turn: 9 },
  { kind: 'green', at: [-150, -26], half: [30, 15], turn: 5 },
  { kind: 'wheat', at: [150, 88], half: [28, 24], turn: 12 },
];
for (const f of FIELDS) { const a = f.turn * Math.PI / 180; f.c = Math.cos(a); f.s = Math.sin(a); }

/** place in a field's own axes: [u, v] metres from its middle */
export const inField = (f, x, z) => { const dx = x - f.at[0], dz = z - f.at[1]; return [dx * f.c + dz * f.s, -dx * f.s + dz * f.c]; };
export const fromField = (f, u, v) => [f.at[0] + u * f.c - v * f.s, f.at[1] + u * f.s + v * f.c];

/** metres inside a field's edge (negative outside), the edge a little uneven */
export function fieldDepth(f, x, z) {
  const [u, v] = inField(f, x, z), w = 0.5 * noise2(x * 0.31, z * 0.31);
  return Math.min(f.half[0] - Math.abs(u), f.half[1] - Math.abs(v)) + w;
}

function polyDistance(pts, x, z) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    const ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
/** metres outside the edge of the nearest road, and of the nearest footpath; negative on it */
export function roadDistance(x, z) {
  const wx = x + 0.35 * noise2(x * 0.21, z * 0.21 + 5), wz = z + 0.35 * noise2(x * 0.21 + 9, z * 0.21);
  let d = 1e9;
  for (const r of ROADS) d = Math.min(d, polyDistance(r.pts, wx, wz) - r.half);
  return d;
}
export function pathDistance(x, z) {
  const wx = x + 0.6 * noise2(x * 0.13, z * 0.13 + 5), wz = z + 0.6 * noise2(x * 0.13 + 9, z * 0.13);
  let d = 1e9;
  for (const r of PATHS) d = Math.min(d, polyDistance(r.pts, wx, wz) - r.half);
  return d;
}

/** Trodden earth beside the ways: [x, z, towards x, towards z, radius], before the maps are made. */
export const WORN = [];
const DOOR = 30;
/** metres outside what is painted as trodden: a road's own `paint` half width, which opens to its full one on the last 30 m, and worn spots. The edge wanders. */
export function troddenDistance(x, z) {
  const wander = 0.55 * noise2(x * 0.19 + 3, z * 0.19) + 0.4 * noise2(x * 0.63, z * 0.63 + 7), out = smooth(HALF - DOOR, HALF, Math.max(Math.abs(x), Math.abs(z)));
  let d = 1e9;
  for (const r of ROADS) { const own = r.paint === undefined ? 1 : out; d = Math.min(d, polyDistance(r.pts, x, z) - lerp(r.paint ?? r.half, r.half, own) + (r.paint === undefined ? 0 : wander * (1 - out))); }
  for (const [ax, az, bx, bz, r] of WORN) if (Math.abs(x - ax) < 9 && Math.abs(z - az) < 9) d = Math.min(d, polyDistance([[ax, az], [bx, bz]], x, z) - r + 0.4 * wander);
  return d;
}

/** Where wheels and feet miss: the grass down the middle of a way, 0 to 1. `way` is troddenDistance. */
export const ridge = (x, z, way) => smooth(-2.05, -2.45, way) * smooth(0.3, 0.6, noise2(x * 0.35 + 60, z * 0.35 + 60) * 0.5 + 0.5);

/** how far the land reaches on one side (0 n, 1 e, 2 s, 3 w) at t metres along it */
export function limit(side, t) {
  const wide = side === 0 ? 30 : 15, s = side * 97.3, a = Math.abs(t);
  // blocks of rock broken off in steps, then smaller chips
  const big = Math.floor((t + 3 * noise2(t * 0.07, s)) / 17), mid = Math.floor((t + noise2(t * 0.3, s)) / 5.3), fine = Math.floor(t / 1.7);
  let inset = 1 + 10 * cell(big, s) ** 1.5 + 4.2 * cell(mid, s + 1) + 1.2 * cell(fine, s + 2) + 1.5 * noise2(t * 0.11, s + 4);
  inset *= smooth(wide, wide + 14, a) * 0.8 + 0.2;
  const edge = HALF - inset;
  // the land bridge to the next square, crumbling at its sides
  const over = a - wide - 2.5 * noise2(t * 0.4, s + 8);
  if (over < 0) return REACH + 2 + inset * 0.2;
  const step = Math.floor(over / 2.1);
  const fall = 46 * Math.exp(-over / 4.5) * (0.5 + cell(step, s + 5 + (t > 0 ? 1 : 0)));
  return over < 16 ? Math.min(REACH, edge + fall) : edge;
}
/** metres in from the broken edge */
export const rimDistance = (x, z) => Math.min(limit(0, x) + z, limit(1, z) - x, limit(2, x) - z, limit(3, z) + x);

/** nearest plate of a cracked pavement: id and how far to the joint */
export function plate(x, z, size) {
  const wx = x + size * 0.16 * noise2(x / size * 2.1, z / size * 2.1), wz = z + size * 0.16 * noise2(x / size * 2.1 + 31, z / size * 2.1);
  const gx = wx / size, gz = wz / size, ix = Math.floor(gx), iz = Math.floor(gz);
  let a = 9, b = 9, id = 0, cx = 0, cz = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const X = ix + i, Z = iz + j, px = X + cell(X, Z), pz = Z + cell(X + 57, Z - 31), d = Math.hypot(px - gx, pz - gz);
    if (d < a) { b = a; a = d; id = X * 7919 + Z * 104729; cx = px * size; cz = pz * size; } else if (d < b) b = d;
  }
  return { id, joint: (b - a) * size * 0.5, cx, cz };
}

/** long cracks that run in from the rim, with their width at each end */
export const CRACKS = [
  { w: [2.2, 0.25], pts: [[-248, 92], [-214, 98], [-196, 88], [-170, 96], [-148, 90], [-131, 98], [-116, 93], [-109, 99]] },
  { w: [2.4, 0.3], pts: [[-242, 250], [-214, 232], [-186, 226], [-160, 206], [-146, 198], [-128, 180], [-120, 168]] },
  { w: [2.6, 0.2], pts: [[128, 250], [122, 220], [106, 204], [110, 180], [94, 162], [98, 148]] },
  { w: [2.4, 0.2], pts: [[250, 108], [224, 112], [206, 126], [190, 124], [172, 134], [158, 130]] },
  { w: [2.8, 0.2], pts: [[250, -120], [222, -112], [200, -122], [176, -112], [160, -116], [134, -108], [118, -112]] },
  { w: [2.4, 0.2], pts: [[112, -250], [104, -226], [112, -206], [98, -188], [100, -172], [86, -160]] },
  { w: [2.6, 0.2], pts: [[-124, -250], [-130, -226], [-120, -208], [-128, -196]] },
  { w: [2.4, 0.2], pts: [[-250, -66], [-222, -72], [-206, -62], [-186, -70], [-172, -62], [-160, -66]] },
  { w: [1.6, 0.15], pts: [[-72, 250], [-66, 222], [-74, 204], [-60, 184], [-64, 166], [-52, 150]] },
];
export function longCrack(x, z) {
  let best = 1e9;
  const jx = x + 1.6 * noise2(x * 0.28, z * 0.28) + 0.5 * noise2(x * 1.1, z * 1.1), jz = z + 1.6 * noise2(x * 0.28 + 40, z * 0.28) + 0.5 * noise2(x * 1.1, z * 1.1 + 40);
  for (const c of CRACKS) {
    const n = c.pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [ax, az] = c.pts[i], [bx, bz] = c.pts[i + 1], dx = bx - ax, dz = bz - az;
      if (Math.min(ax, bx) - 9 > x || Math.max(ax, bx) + 9 < x || Math.min(az, bz) - 9 > z || Math.max(az, bz) + 9 < z) continue;
      const t = clamp(((jx - ax) * dx + (jz - az) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(jx - ax - dx * t, jz - az - dz * t) - lerp(c.w[0], c.w[1], (i + t) / n) * 0.5;
      if (d < best) best = d;
    }
  }
  return best; // metres outside the crack, negative in it
}

const hump = (x, z, cx, cz, r, h) => h * Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r));

/** the land before it broke */
function rolling(x, z) {
  let h = 4.6 * fbm(x / 92 + 3.1, z / 92 - 1.7, 3) + 0.9 * fbm(x / 23, z / 23, 3);
  h += hump(x, z, -122, 136, 46, 11) + hump(x, z, -104, -108, 34, 8) + hump(x, z, 168, -168, 60, 8)
    + hump(x, z, 170, 168, 58, 7) + hump(x, z, 205, 30, 40, 4) + hump(x, z, -205, -190, 50, 5) + hump(x, z, -212, 100, 36, 4);
  h += 1.2;
  const inStrip = smooth(34, 62, x) + smooth(-18, -50, x), strip = clamp(inStrip + smooth(-34, 0, z));
  const road = smooth(3, 46, Math.max(0, roadDistance(x, z))), town = smooth(44, 100, Math.hypot(x, z));
  return h * road * town * strip + 0.05 * noise2(x * 0.5, z * 0.5);
}

/** the ground's height: rolling land, plates lifted and tipped toward the rim, cracks */
const PITS = [[-228.9, -70.5], [107.4, -236.5]];
export function heightAt(x, z) {
  let h = rolling(x, z), cut = 0;
  const rim = rimDistance(x, z);
  const free = smooth(10, 26, Math.max(0, roadDistance(x, z)));
  const strip = z < -30 ? (z < -236 ? 1 - smooth(62, 50, Math.abs(x)) : x > -30 && x < 56 ? Math.max(smooth(34, 56, x), smooth(-18, -30, x)) : 1) : 1;
  const calm = smooth(2, 16, HALF - Math.max(Math.abs(x), Math.abs(z))); // the road's verge meets a smooth edge
  const near = (1 - smooth(6, 44, rim)) * free * strip * calm;
  if (near > 0.001) {
    const p = plate(x, z, 15), r1 = cell(p.id, 1), r2 = cell(p.id, 2) - 0.5, r3 = cell(p.id, 3) - 0.5;
    const lift = (r1 < 0.28 ? 1.4 + 3.6 * r1 / 0.28 : r1 > 0.7 ? -3.4 * (r1 - 0.7) / 0.3 : 0.4 * r2);
    h += near * (lift + (x - p.cx) * r2 * 0.28 + (z - p.cz) * r3 * 0.28);
    cut = near * 3.2 * (1 - smooth(0.1, 0.9, p.joint));
  }
  const c = longCrack(x, z);
  if (c < 1.2) { cut += 4.5 * calm * (1 - smooth(-0.9, 0.25, c)) * strip; h += 0.16 * smooth(1.2, 0.4, c) * smooth(0.1, 0.5, c); } // calm
  // where a long crack meets a joint they made a pit that one hardly found a way out of
  for (const [px, pz] of PITS) { const by = 1 - smooth(9, 14, Math.hypot(x - px, z - pz)); if (by > 0) cut = lerp(cut, Math.min(cut, 0.7), by); }
  h -= cut;
  // worn a hand deep by feet and wheels
  const w = Math.min(roadDistance(x, z), pathDistance(x, z));
  if (w < 0.7) h -= 0.07 * smooth(0.6, -0.5, w);
  return h;
}
