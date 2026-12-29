// engine2: this file stays as it was in the room at eef6244d. Not taken from V4, the slopes' shape: V4 cut them for its new rock beds.
import { OUTPOSTS } from '../data/outposts.ts';
import { HOOKS } from '../data/hooks.ts';
import { clamp01 } from '../core/util.ts';
import { HALF, WORKINGS_MOUTH } from './layout.ts';

/**
 * Ledges on the east half's mountains, cut into the ground itself, only where no player can stand.
 *
 * A cliff that is one surface from foot to summit has no scale. Here the ground above the reach of a
 * player is stepped into beds: a broad tread, a tall riser, folded gently along the strike, so a
 * mountain has a few large faces that take the light at different angles. What is drawn and what is
 * collided with stay one and the same height grid.
 *
 * "Above reach" is measured, not assumed. `reachOf` floods the grid from the town, every outpost and
 * the ground under every hook ring. A hero walks between neighbouring vertices that can both be stood
 * on, and slides or falls from anything they touch onto whatever lies lower beside it. Only ground the
 * flood never touches, and some metres clear of it, is stepped. The flood is then run again on the stepped ground, and any cell it newly
 * reaches is put back as it was, until nothing new is reached: no ledge is a new place to stand.
 */
const BED = 11;
/**
 * The steepest ground a hero stands on, as rise per metre of its own gradient. The game's limit is 50
 * degrees (1.19, entities/player.ts); this is a little more, so the flood errs toward "reachable".
 */
const STAND = 1.3;
/** cells of clear ground between reachable ground and the first step, and the cells the step fades in over */
const CLEAR = 1, FADE = 2;
const ease = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (ix: number, iz: number) => { const v = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453; return v - Math.floor(v); };
/** smooth noise, 0..1, one cell per unit */
const noise = (x: number, z: number) => {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
};
/**
 * Metres a cliff's face stands in or out at (x, z): spurs about 26 m apart, with a 10 m break on them.
 * Their size is measured across the face, not up it: on a wall of 68 degrees, 3 m of height is a ripple 1 m
 * deep. So the steeper the wall (`steep`, rise per metre) the more height a spur is given; the break less so,
 * or it stands as a row of fins.
 */
const spur = (x: number, z: number, steep: number) => (noise(x / 26 + 3.1, z / 26 + 7.7) - 0.5) * 6.5 * Math.min(3, Math.max(1, steep))
  + (noise(x / 10 + 11.3, z / 10 + 5.9) - 0.5) * 2.2 * Math.min(1.5, Math.max(1, steep));

/** 1 where a hero can come to stand, by walking, hopping, falling or the grapple; 0 elsewhere. */
export function reachOf(H: Float32Array, tv: number, cell: number): Uint8Array {
  const reach = new Uint8Array(tv * tv), queue = new Int32Array(tv * tv);
  let head = 0, tail = 0;
  const seed = (x: number, z: number, under = Infinity, r = 0) => {
    const cx = Math.round((x + HALF) / cell), cz = Math.round((z + HALF) / cell), n = Math.ceil(r / cell);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      const ix = cx + dx, iz = cz + dz;
      if (ix < 0 || iz < 0 || ix >= tv || iz >= tv) continue;
      const i = iz * tv + ix;
      if (!reach[i] && H[i] <= under) { reach[i] = 1; queue[tail++] = i; }
    }
  };
  seed(0, 0);
  for (const o of OUTPOSTS) seed(o.x, o.z);
  // a swing from a ring can let go anywhere under it
  for (const h of HOOKS) seed(h.x, h.z, h.y, 12);
  // the climb into the High Workings: its foot, its bench and its mouth are stood on
  seed(WORKINGS_MOUTH.x, WORKINGS_MOUTH.z, Infinity, 16); seed(WORKINGS_MOUTH.foot.x, WORKINGS_MOUTH.foot.z, Infinity, 8);
  // can a vertex be stood on? by the steeper of the gradients either side of it, in each axis
  const stand = new Uint8Array(tv * tv);
  for (let iz = 0; iz < tv; iz++) for (let ix = 0; ix < tv; ix++) {
    const i = iz * tv + ix, h = H[i];
    const gx = Math.min(ix > 0 ? Math.abs(h - H[i - 1]) : Infinity, ix < tv - 1 ? Math.abs(H[i + 1] - h) : Infinity) / cell;
    const gz = Math.min(iz > 0 ? Math.abs(h - H[i - tv]) : Infinity, iz < tv - 1 ? Math.abs(H[i + tv] - h) : Infinity) / cell;
    if (Math.hypot(gx, gz) <= STAND) stand[i] = 1;
  }
  while (head < tail) {
    const i = queue[head++], ix = i % tv, iz = (i - ix) / tv, h = H[i];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= tv || jz >= tv) continue;
      const j = jz * tv + jx;
      if (reach[j]) continue;
      const rise = H[j] - h, d = cell * (dx && dz ? Math.SQRT2 : 1);
      // down: a slide or a fall, from anything touched. up: a walk, between two vertices that can be stood on
      if (rise <= 0.3 || (stand[i] && stand[j] && rise <= STAND * 1.15 * d)) { reach[j] = 1; queue[tail++] = j; }
    }
  }
  return reach;
}

/**
 * Step `H` in place where it is out of reach. Returns the reach of the ground as it was (and still is):
 * the game asks it before it puts anything down that a player must get to.
 */
export function cutLedges(H: Float32Array, tv: number, cell: number): Uint8Array {
  const before = H.slice(), reach = reachOf(H, tv, cell);
  // cells from the nearest reachable ground (chamfered, capped): the steps keep clear of it and fade in
  const far = new Uint8Array(tv * tv).fill(CLEAR + FADE + 1);
  for (let i = 0; i < far.length; i++) if (reach[i]) far[i] = 0;
  for (let pass = 0; pass < CLEAR + FADE + 1; pass++)
    for (let iz = 1; iz < tv - 1; iz++) for (let ix = 1; ix < tv - 1; ix++) {
      const i = iz * tv + ix;
      const m = Math.min(far[i - 1], far[i + 1], far[i - tv], far[i + tv], far[i - tv - 1], far[i - tv + 1], far[i + tv - 1], far[i + tv + 1]) + 1;
      if (m < far[i]) far[i] = m;
    }
  for (let iz = 1; iz < tv - 1; iz++) for (let ix = 1; ix < tv - 1; ix++) {
    const i = iz * tv + ix;
    if (far[i] <= CLEAR) continue;
    const x = -HALF + ix * cell, z = -HALF + iz * cell;
    const steep = Math.hypot(before[i + 1] - before[i - 1], before[i + tv] - before[i - tv]) / (2 * cell);
    // the east half, and only on a real slope. The land beyond is sewn to the zone's edge, so the steps die out
    // there, but over the last 7 m and no more: the zone's walls stand in its last 20 m, and a fade as wide as
    // the wall left it one smooth fold from foot to crest
    const w = ease(CLEAR, CLEAR + FADE, far[i]) * ease(34, 48, x) * ease(HALF - 1, HALF - 8, Math.max(Math.abs(x), Math.abs(z))) * ease(0.55, 0.85, steep);
    if (w <= 0) continue;
    // (the beds dip: level bands on a hill read as contour lines, tilted ones as rock that was laid down and lifted)
    const strike = 2.6 * Math.sin(x * 0.021 + z * 0.013) + 3.1 * Math.sin(z * 0.017 - x * 0.009) + 0.13 * z - 0.08 * x;
    const bed = (before[i] - strike) / BED, q = Math.floor(bed), f = bed - q;
    // (and a face is not a plane: spurs and gullies a few tens of metres apart stand in and out of it)
    H[i] = before[i] + w * ((q + 0.08 * f + 0.92 * ease(0.4, 0.72, f)) * BED + strike - before[i] + spur(x, z, steep));
  }
  // no ledge may be a new place to stand: put back whatever the flood newly reaches, and its neighbours
  for (let round = 0; round < 12; round++) {
    const now = reachOf(H, tv, cell);
    let undone = 0;
    for (let iz = 2; iz < tv - 2; iz++) for (let ix = 2; ix < tv - 2; ix++) {
      const i = iz * tv + ix;
      if (!now[i] || reach[i]) continue;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const j = i + dz * tv + dx; if (H[j] !== before[j]) { H[j] = before[j]; undone++; } }
    }
    if (!undone) break;
  }
  const after = reachOf(H, tv, cell);
  let stepped = 0, gained = 0;
  for (let i = 0; i < H.length; i++) { if (H[i] !== before[i]) stepped++; if (after[i] && !reach[i]) gained++; }
  LEDGES.stepped = stepped; LEDGES.gained = gained;
  return after;
}
/** what the last cut did: grid cells stepped, and cells that became reachable by it (always 0 when the cut is sound) */
export const LEDGES = { stepped: 0, gained: 0 };
