// The island cliffs (lane K3; tools/blender/sets/cliffs.py; bible §5.6, §5.7, §5.13): runs of chiselled buttresses
// laid over the faces of the land too steep to walk, in courses that step back up the face (the bed above
// stands on the ledge of the bed below), fracture plates on the scarps under them, a rim of turf hanging over
// every brow, and the big boulders of the shore.
//
// The plan is pure: placements from the ground function alone. The rock on a face is drawn here, in one mesh
// an island that holds two levels of detail, [near | far], and draws one of them by its distance from
// the lens (a far piece is two to four plain hulls of the same outline); it casts no shadow, standing in the
// face's own. It has no collider: every run stands on ground over 50 degrees (the walk limit), its nose at
// the face's foot, clear of every trail; a scarp's plates lie on walked ground, under half a metre proud. The shore's boulders do collide: the island sites lay them
// (`shoreRocks`, through Site.piece with a shadow proxy).
import * as THREE from 'three';
import { T } from './geo.ts';
import { kitGeometry } from './kit/pieces.ts';
import { toonMaterial } from './toon.ts';
import { upperColor } from './terrainMesh.ts';
import { pageTier } from './tier.ts';
import { ISLES, ISLE_LIST, moveOf, on, TRAILS } from '../world/layout.ts';
import type { IsleId } from '../world/layout.ts';
import type { Terrain } from '../world/terrain.ts';
import type { Site } from './models/kit.ts';

type G = (x: number, z: number) => number;
/** a kit piece laid on a cliff: `far` is the piece drawn in its place past the near range */
export interface CliffPlace { name: string; far: string; m: THREE.Matrix4; tint: number; x: number; z: number; /** its tops are grown over in this colour */ cap?: number }

const hash = (a: number, b: number, c: number): number => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

interface IsleCliffs {
  id: IsleId;
  /** how far from the isle's middle a face is looked for */
  reach: number;
  /** the stone, as the land's own faces are painted (render/terrainMesh.ts): the kit rock is baked near white */
  rock: number[];
  /** the island whose mesh this one's rock is drawn in (its own, if none) */
  mesh?: IsleId;
  /** tall sheer faces stand in columns */
  columns?: boolean;
  /** every face stands in columns, in short runs: a reef's teeth are blades */
  blades?: boolean;
  /** a spot no rock is laid on (a built wall, a quay) */
  keep?: (x: number, z: number) => boolean;
  /** its scarps of 40 to 50 degrees are laid with fracture plates where the land is painted stone: where a face's normal.y is under this (the isle's line in render/terrainMesh.ts) */
  scarps?: number;
  /** a mountain's fins: sheer faces stand in shorter tiers of broken, tapered columns of uneven width */
  fins?: boolean;
  /** no rock below this height: the mountain's foot is left as a green apron down to the shore */
  floor?: number;
  /** how far each tier stands behind the one under it, in kit metres (a ledge between them): 0.25 if not given */
  tiers?: number;
  /** moss or grass on the tops of some runs: [the colour, how many of them (0 to 1)] */
  caps?: [number, number];
  /** how many times the kit's size the runs are laid at (a mountain's flank: 3) */
  scale?: number;
  /** how far the top course may stand over its brow, m: a crown of fins */
  crown?: number;
  /** discs no run comes near, [x, z, r]: a ledge to land on, a marked way up */
  avoid?: [number, number, number][];
  /** discs, [x, z, r], whose scarps take no plates: the land there is painted in fracture planes of its own */
  plain?: [number, number, number][];
  /** a brow that carries no turf (paving, bare rock) */
  bare?: (x: number, z: number, y: number) => boolean;
}

/** the way up Emberpeak, as discs: the landing, the lantern path, the four vent ledges, the summit shrine */
const EMBER_WAY: [number, number, number][] = [[150, 22, 14], [169, 24, 9], [180, 19, 9], [188, 9, 9], [192.8, 1, 9], [213, 5, 12]];
{
  const way: [number, number][] = [[150, 22], [160, 20], [168, 15], [176, 12], [183, 14], [189, 9], [194, 3], [199, 6]];
  for (let i = 0; i < way.length - 1; i++) for (let k = 0; k < 3; k++) EMBER_WAY.push([way[i][0] + ((way[i + 1][0] - way[i][0]) * k) / 3, way[i][1] + ((way[i + 1][1] - way[i][1]) * k) / 3, 7]);
}

/** (spots and tests are written in chart coordinates; the map at the end stands them with their islands) */
export const CLIFF_ISLES: IsleCliffs[] = ([
  // Driftwood Isle: warm sandstone under the camp's hill and the lookout
  { id: 'driftwood', reach: 84, rock: [0xffc890, 0xf6bc86, 0xeeb07c, 0xfcc48c], scarps: 0.6, plain: [[-74, 93, 15]] },
  // Lighthouse Rock: pale limestone in tall columns
  { id: 'lighthouse', reach: 64, rock: [0xf6f0e2, 0xece4d4, 0xe2dac8, 0xf2ecdc], columns: true, scarps: 0.65 },
  // Port Barnacle: tan sandstone on the headland and under the town; the quay's own dressed wall is left alone,
  // and a brow inside the town is paved
  { id: 'port', reach: 78, rock: [0xe6c09a, 0xdcb48e, 0xd0a680, 0xe0b890], scarps: 0.8,
    keep: (x, z) => !(Math.abs(x) < 30 && z > -192) && !(Math.abs(x) < 7 && z > -220 && z < -200),
    bare: (x, z, y) => y < 12 || (Math.abs(x) < 34 && z > -236 && z < -196) },
  // Emberpeak: dark basalt in great fins, three times the kit's size, standing over the brows as a broken crown;
  // the pilgrims' way up the west flank (its lanterns, the vents' ledges, the molten seam) and the shrine are left bare
  { id: 'ember', reach: 84, rock: [0xa07c78, 0x906e74, 0xac8872, 0x96747c], columns: true, fins: true, floor: 11, tiers: 0.7, scale: 3, crown: 4, avoid: EMBER_WAY },
  // Wrecker's Teeth: the reef's teeth are dark slate blades; the Marigold's berth is left bare
  { id: 'wreck', reach: 40, rock: [0x8e8c9c, 0x82808f, 0x9a96a0, 0x888694], blades: true, crown: 2.4, caps: [0x8cc24e, 0.6], avoid: [[-172, 52, 16]], mesh: 'driftwood' },
  // Mossback Isle: its two peaks are grey blades, twice the kit's size; the ruins' terrace and the landing are left bare
  { id: 'mossback', reach: 58, rock: [0xbcb8a6, 0xaeaa9a, 0xc8c2aa, 0xb4b09e], columns: true, scale: 2, crown: 3, caps: [0x7cb648, 0.45], avoid: [[4, 205, 17], [-3, 172, 12]] },
] satisfies IsleCliffs[]).map((c: IsleCliffs) => {
  const [dx, dz] = moveOf(c.id), { keep, bare } = c;
  const spots = (s?: [number, number, number][]) => s?.map(([x, z, r]): [number, number, number] => [...on(c.id, x, z), r]);
  return { ...c, avoid: spots(c.avoid), plain: spots(c.plain), keep: keep && ((x, z) => keep(x - dx, z - dz)), bare: bare && ((x, z, y) => bare(x - dx, z - dz, y)) };
});

/** the slope under which a face is walked (tan 50 degrees) and the least a face rises to be dressed */
const WALK = 1.19, MIN_RISE = 2.6;
const W = 8, H_CLIFF = 8, H_PILLAR = 10.4, COURSE = 8.4;

const trailPts: [number, number][] = [];
for (const t of TRAILS) for (let i = 0; i < t.pts.length - 1; i++) {
  const [ax, az] = t.pts[i], [bx, bz] = t.pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
  for (let k = 0; k <= n; k++) trailPts.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
}
const nearTrail = (x: number, z: number, r: number): boolean => trailPts.some(([tx, tz]) => (tx - x) * (tx - x) + (tz - z) * (tz - z) < r * r);

const FOOT = new THREE.Vector3();
/** (zone: is this spot another island's, which the chart has out of reach? A plan dresses every steep face round its island, and moved islands may stand
 * closer together: Mossback wore Driftwood's sandstone, and Emberpeak the Lighthouse's columns. Such rocks are planned with the rest and left out at the
 * end: the choice of piece, size and place goes by the count of rocks before it, so leaving them out earlier would rearrange the island's own.) */
type Whose = (x: number, z: number) => number;
const stranger = (isle: IsleCliffs, whose: Whose | undefined, x: number, z: number): boolean => {
  const o = whose ? ISLE_LIST[whose(x, z)] : undefined; if (!o || o.id === isle.id) return false;
  const I = ISLES[isle.id], [ax, az] = moveOf(isle.id), [bx, bz] = moveOf(o.id as IsleId); return Math.hypot(x - bx - (I.x - ax), z - bz - (I.z - az)) > isle.reach;
};
interface Column { theirs: boolean; short?: boolean; fy: number; fx: number; fz: number; bx: number; bz: number; ux: number; uz: number; rise: number; run: number; mx: number; mz: number }

/**
 * The rock for one island's steep faces. A column is a fall line from a face's foot to its brow; columns are
 * taken tallest first, about one module apart, and each carries one course of buttresses per 8 m of rise (10 m
 * of columns on a sheer face), every course set on the land at its own height, leaned back to the slope it
 * stands on and shifted along the face so no joint runs from foot to brow.
 */
export function cliffPlan(g: G, isle: IsleCliffs, whose?: Whose): CliffPlace[] {
  const I = ISLES[isle.id], step = 1.6, S = isle.scale ?? 1;
  const avoided = (x: number, z: number): boolean => !!isle.avoid && isle.avoid.some(([ax, az, r]) => (ax - x) * (ax - x) + (az - z) * (az - z) < r * r);
  const grad = (x: number, z: number): [number, number, number] => { const dx = (g(x + 1, z) - g(x - 1, z)) / 2, dz = (g(x, z + 1) - g(x, z - 1)) / 2; return [Math.hypot(dx, dz), dx, dz]; };
  const cols: Column[] = [];
  const n = Math.ceil(isle.reach / step);
  for (let ix = -n; ix <= n; ix++) for (let iz = -n; iz <= n; iz++) {
    const x = I.x + (ix + hash(ix, iz, 1) - 0.5) * step, z = I.z + (iz + hash(ix, iz, 2) - 0.5) * step;
    if (Math.hypot(x - I.x, z - I.z) > isle.reach || g(x, z) < -2.5) continue;
    const [sl, dx, dz] = grad(x, z);
    if (sl < 1.22) continue;
    const ux = -dx / sl, uz = -dz / sl;                    // downhill
    let fx = x, fz = z, bx = x, bz = z;
    // (the face is what stands over 51 degrees: a flare at its foot that a hero could climb is left as land)
    for (let k = 0; k < 240 && g(fx, fz) > -3 && g(fx, fz) - g(fx + ux * 0.5, fz + uz * 0.5) > 0.62; k++) { fx += ux * 0.5; fz += uz * 0.5; }
    for (let k = 0; k < 240 && g(bx - ux * 0.5, bz - uz * 0.5) - g(bx, bz) > 0.56; k++) { bx -= ux * 0.5; bz -= uz * 0.5; }
    const rise = g(bx, bz) - g(fx, fz), run = Math.hypot(bx - fx, bz - fz);
    // (nor a rock that barely clears the high tide)
    if (rise < MIN_RISE * S * (S > 1 ? 1.6 : 1) || rise / Math.max(run, 0.5) < WALK || g(bx, bz) < 2.2) continue;
    cols.push({ theirs: stranger(isle, whose, x, z), fy: 0, fx, fz, bx, bz, ux, uz, rise, run, mx: (fx + bx) / 2, mz: (fz + bz) / 2 });
  }
  cols.sort((a, b) => b.rise - a.rise || a.fx - b.fx || a.fz - b.fz);
  const taken: Column[] = [], out: CliffPlace[] = [], theirs = new Set<CliffPlace>();
  // (twice over: the tallest faces a long run apart, then short runs in the gaps that leaves)
  for (const short of [false, true]) for (const c of cols) {
    const sheer = !!isle.blades || (!!isle.columns && c.rise > 9 * S && c.rise / Math.max(c.run, 0.5) > 2.1);
    if (isle.blades && !short) continue;
    const course = (sheer ? H_PILLAR : COURSE) * S * (sheer && isle.fins ? 0.72 : 1);
    // (a mountain's foot is left bare: the rock starts at the isle's floor)
    const lift = Math.max(0, (isle.floor ?? -1e9) - g(c.fx, c.fz)), rise = c.rise - lift;
    if (rise < MIN_RISE * S) continue;
    const courses = Math.max(1, Math.round(rise / course)), hc = rise / courses;
    // (a mountain's fins keep their full width in shorter tiers)
    const k0 = sheer && isle.fins ? S : S * Math.min(1.25, Math.max(0.82, Math.sqrt((hc + 1) / ((sheer ? H_PILLAR : H_CLIFF) * S))));
    const wide = (short ? (sheer ? 3.6 : 4.5) : sheer ? 7 : W) * k0, gap = (short ? (sheer ? 5.3 : 6.2) * k0 : wide) * (k0 / S) * 0.7;
    // (not beside a face already taken that looks the same way at the same height: one above it is its own)
    const fy = g(c.fx, c.fz);
    if (taken.some((t) => t.ux * c.ux + t.uz * c.uz > 0.2 && Math.hypot(t.mx - c.mx, t.mz - c.mz) < (t.short && short ? wide * 0.75 : gap) && t.fy < fy + c.rise && fy < t.fy + t.rise)) continue;
    if (isle.keep && !(isle.keep(c.fx, c.fz) && isle.keep(c.bx, c.bz))) continue;
    const tx = -c.uz, tz = c.ux;
    // (no rock within a stride of a trail's edge, across the module's whole width)
    if ([-0.45 * wide, 0, 0.45 * wide].some((s) => nearTrail(c.fx + tx * s, c.fz + tz * s, 3.1) || nearTrail(c.bx + tx * s, c.bz + tz * s, 3.1) || nearTrail(c.mx + tx * s, c.mz + tz * s, 3.1))) continue;
    if ([-0.5 * wide, -0.25 * wide, 0, 0.25 * wide, 0.5 * wide].some((s) => avoided(c.fx + tx * s, c.fz + tz * s) || avoided(c.bx + tx * s, c.bz + tz * s) || avoided(c.mx + tx * s, c.mz + tz * s))) continue;
    c.short = short; c.fy = fy; taken.push(c);
    const id = taken.length, yF = fy + lift;
    /** the point of the face `side` metres along it at height `y`, by its own fall line from the foot */
    const at = (side: number, y: number): [number, number] | null => {
      let x = c.fx + tx * side + c.ux * 1.5, z = c.fz + tz * side + c.uz * 1.5;
      let best: [number, number] = [x, z], top = -1e9;
      // (no further back than the face itself runs: beside a thin tooth the line would cross the reef to the next one)
      // (and where the ground in front of the foot is already that high, a beach as level as the foot, the foot itself)
      if (g(x, z) >= y) return [c.fx + tx * side, c.fz + tz * side];
      for (let k = 0, n = Math.ceil((c.run * 1.5 + 8) / 0.25); k < n; k++) { const h = g(x, z); if (h >= y) return [x, z]; if (h > top) { top = h; best = [x, z]; } x -= c.ux * 0.25; z -= c.uz * 0.25; }
      return top >= y - 1.6 * S ? best : null;                  // (a brow a little lower to this side: its own top)
    };
    for (let i = 0; i < courses; i++) {
      const side = i ? (hash(id, i, 3) - 0.5) * (short ? 1.6 : 3.4) * S : 0, yb = yF + i * hc;
      const p0 = at(side, yb), p1 = at(side, yb + hc);
      if (!p0 || !p1) continue;
      const d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (hc / Math.max(d, 0.3) < 1.1) continue;         // a bench in the face: nothing stands on it
      // (a run lies back on its face as a slab does)
      const pitch = Math.min(0.78, Math.atan(d / hc));
      const hm = (sheer ? H_PILLAR : H_CLIFF) * S;
      // (the top course ends under the brow: the piece's tallest block is 1.08 of its height)
      const sy = S * Math.min(1.6, Math.max(0.5, (i < courses - 1 ? hc + 1.0 * S : (hc - 0.25 + (isle.crown ?? 0)) / 1.08) / (hm * Math.cos(pitch))));
      const k = S * Math.min(1.25, Math.max(0.82, Math.sqrt(sy / S))) * (isle.fins && sheer ? 0.8 + hash(id, i, 4) * 0.42 : 0.94 + hash(id, i, 4) * 0.12);
      // (its wall is a hand in front of the face where the face comes nearest; each course stands a little behind the one under it)
      const back = (isle.tiers ?? 0.25) * i * S, flip = hash(id, i, 5) < 0.5 ? -1 : 1;
      const name = isle.blades ? (hash(id, i, 6) < 0.5 ? 'blades-a' : 'blades-b') : sheer ? (isle.fins ? (short ? 'fins-c' : hash(id, i, 6) < 0.5 ? 'fins-a' : 'fins-b') : short ? 'pillars-c' : hash(id, i, 6) < 0.5 ? 'pillars-a' : 'pillars-b') : short ? (hash(id, i, 6) < 0.5 ? 'cliff-d' : 'cliff-e') : ['cliff-a', 'cliff-b', 'cliff-c'][Math.floor(hash(id, i, 6) * 3)];
      const yaw = Math.atan2(c.ux, c.uz) + (hash(id, i, 7) - 0.5) * 0.2;
      // where the face bulges out of the line from the course's foot to its top (a rounded brow, a headland's
      // nose), the run is moved out to stand in front of the bulge
      let bulge = 0;
      for (const s of [0, -0.35 * wide, 0.35 * wide]) for (let j = s ? 0 : 1; j <= (s ? 5 : 4); j++) {
        const q = at(side + s, yb + (hc * j) / 5);
        if (q) bulge = Math.max(bulge, Math.tan(pitch) * ((hc * j) / 5) - ((p0[0] - q[0]) * c.ux + (p0[1] - q[1]) * c.uz));
      }
      bulge = Math.min(2.6 * S, bulge);
      const ox = p0[0] - c.ux * (back - bulge), oz = p0[1] - c.uz * (back - bulge);
      // (a tier set back into a mountain must still have steep rock behind it: none on a shoulder)
      if (isle.fins && i) { let steep = 0; for (let t = -2; t <= 3.4 * k; t += 0.5) steep = Math.max(steep, (g(ox - c.ux * (t + 2.4), oz - c.uz * (t + 2.4)) - g(ox - c.ux * t, oz - c.uz * t)) / 2.4); if (steep < 1.05) continue; }
      // (YXZ would read better, but T is XYZ: lean the piece in its own frame, then turn and place it)
      const lay = (drop: number) => T(ox, yb - 0.35 * S - back * Math.sin(pitch) - drop, oz, 0, yaw, 0).multiply(T(0, 0, 0, -pitch, 0, 0, k * flip, sy, k));
      // its nose must not hang over the ground in front of it: the piece's foot is 1.4 under its origin, 1.3 out
      let m = lay(0);
      const foot = FOOT.set(0, -1.4, 1.3).applyMatrix4(m), over = foot.y - g(foot.x, foot.z);
      // (a course above stands on the one under it, not on the land: it is let down a little at most)
      if (over > -0.2 && over < 2.4 * S) m = lay(Math.min(over + 0.2, i ? 0.7 * S : 9 * S));
      out.push({ name, far: name + '_far', m, tint: isle.rock[Math.floor(hash(id, i, 8) * isle.rock.length)], x: ox, z: oz, cap: isle.caps && i === courses - 1 && hash(id, i, 9) < isle.caps[1] ? isle.caps[0] : undefined });
      if (c.theirs) theirs.add(out[out.length - 1]);
    }
  }
  // Fracture plates on the scarps a hero can still climb (40 to 52 degrees), where the land is painted stone: broad
  // tilted planes lying on the slope, under half a metre proud, in the isle's stone. No collider:
  // a hero on a scarp walks the land under them, ankle deep at most.
  const line = isle.scarps;
  if (line) {
    // where the land is painted stone (render/terrainMesh.ts): a point takes the steepest of the grid's faces
    // round it, and is stone where that face's normal stands under the isle's line
    const faceNy = (x0: number, z0: number): number => {
      const a = g(x0, z0), b = g(x0 + 2, z0), c = g(x0, z0 + 2), d = g(x0 + 2, z0 + 2);
      const s1 = Math.max(Math.hypot(b - a, c - a), Math.hypot(d - c, d - b), Math.hypot(b - a, d - b), Math.hypot(d - c, c - a)) / 2;
      return 1 / Math.sqrt(1 + s1 * s1);
    };
    const stone = (x: number, z: number): boolean => {
      const x0 = Math.floor(x / 2) * 2, z0 = Math.floor(z / 2) * 2;
      return Math.min(faceNy(x0, z0), faceNy(x0 - 2, z0), faceNy(x0 + 2, z0), faceNy(x0, z0 - 2), faceNy(x0, z0 + 2)) < line;
    };
    const spots: { x: number; z: number; s: number; ux: number; uz: number }[] = [];
    for (let ix = -n; ix <= n; ix++) for (let iz = -n; iz <= n; iz++) {
      const x = I.x + (ix + hash(ix, iz, 31) - 0.5) * step, z = I.z + (iz + hash(ix, iz, 32) - 0.5) * step;
      if (Math.hypot(x - I.x, z - I.z) > isle.reach || g(x, z) < 2.5) continue;
      const [sl, dx, dz] = grad(x, z);
      if (sl < 0.84 || sl > 1.35) continue;
      const ux = -dx / sl, uz = -dz / sl;
      // (the scarp runs on a stride up, down and to each side: a plate has a plane to lie on)
      if ([[ux * 1.5, uz * 1.5], [-ux * 1.5, -uz * 1.5], [-uz * 1.9, ux * 1.9], [uz * 1.9, -ux * 1.9]].some(([ox, oz]) => { const q = grad(x + ox, z + oz)[0]; return !(q > 0.5 && q < 2.2); })) continue;
      if (isle.plain?.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r)) continue;
      if ((isle.keep && !isle.keep(x, z)) || nearTrail(x, z, 4.4) || avoided(x, z) || out.some((p) => Math.hypot(p.x - x, p.z - z) < 5)) continue;
      spots.push({ x, z, s: sl, ux, uz });
    }
    spots.sort((a, b) => b.s - a.s || a.x - b.x || a.z - b.z);
    const laid: { x: number; z: number }[] = [];
    for (const c of spots) {
      if (laid.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 4.6)) continue;
      if (!stone(c.x, c.z)) continue;
      const y = g(c.x, c.z);
      const id = laid.length + 1, sc = 0.85 + hash(id, 1, 33) * 0.3, name = ['slabs-a', 'slabs-b', 'slabs-c'][Math.floor(hash(id, 1, 34) * 3)];
      const m = T(c.x, y + 0.02, c.z, 0, Math.atan2(c.ux, c.uz) + (hash(id, 1, 35) - 0.5) * 0.5, 0).multiply(T(0, 0, 0, Math.atan(c.s), 0, 0, sc * (hash(id, 1, 36) < 0.5 ? -1 : 1), sc, sc));
      // (it must lie on the land: no corner of its top a stride over the ground, none of its underside in the air)
      if ([[0, 0], [-2.2, -1.6], [2.2, -1.6], [-2.2, 1.6], [2.2, 1.6]].some(([lx, lz]) => {
        const top = FOOT.set(lx, 0.5, lz).applyMatrix4(m), over = top.y - g(top.x, top.z), und = FOOT.set(lx, -0.6, lz).applyMatrix4(m);
        return over > 1.4 || und.y - g(und.x, und.z) > 0.25;
      })) continue;
      laid.push(c);
      out.push({ name, far: name + '_far', m, tint: isle.rock[Math.floor(hash(id, 1, 37) * isle.rock.length)], x: c.x, z: c.z });
      if (stranger(isle, whose, c.x, c.z)) theirs.add(out[out.length - 1]);
    }
  }
  return out.filter((p) => !theirs.has(p));
}

/** the turf rim of an island's brows as triangles: positions, normals and colours, three numbers a corner */
export interface CliffRim { pos: number[]; nor: number[]; col: number[] }

/**
 * The turf that rolls over a cliff's brow: one unbroken strip along the line where the land turns from turf
 * to a face (the contour of its slope at 45 degrees, traced a metre at a time), lying on the turf behind the
 * line, standing out over the drop and hanging in a ragged skirt, no two points of it the same length. It takes
 * the land's own turf colour at each point (`turf`; null where the land there is not turf), so it reads as
 * the same grass gone over the edge.
 */
export function rimPlan(g: G, isle: IsleCliffs, turf: (x: number, z: number, y: number, ny: number, out: THREE.Color) => boolean, whose?: Whose): CliffRim {
  const I = ISLES[isle.id], n = Math.ceil(isle.reach), w = 2 * n + 1, TH = 1.0;
  const rim: CliffRim = { pos: [], nor: [], col: [] };
  const slope = (x: number, z: number): number => {
    const a = g(x + 1, z), b = g(x - 1, z), c = g(x, z + 1), d = g(x, z - 1);
    return a > -4 && b > -4 && c > -4 && d > -4 ? Math.hypot(a - b, c - d) / 2 : 0;
  };
  const S = new Float32Array(w * w);
  for (let iz = 0; iz < w; iz++) for (let ix = 0; ix < w; ix++) S[iz * w + ix] = Math.hypot(ix - n, iz - n) <= isle.reach ? slope(I.x + ix - n, I.z + iz - n) : 0;
  const c0 = new THREE.Color(), c1 = new THREE.Color();
  /** a point of the rim: where it leaves the turf (c), its outer edge (o), the tip of its skirt (h), its colour */
  interface V { c: number[]; o: number[]; h: number[]; d: number[]; col: number[] }
  const vert = (x: number, z: number, long: number): V | null => {
    const dx = (g(x + 1, z) - g(x - 1, z)) / 2, dz = (g(x, z + 1) - g(x, z - 1)) / 2, sl = Math.hypot(dx, dz);
    if (!(sl > 0.3)) return null;
    const ux = -dx / sl, uz = -dz / sl, r = hash(Math.round(x * 16), Math.round(z * 16), 21), r2 = hash(Math.round(x * 16), Math.round(z * 16), 22);
    const cx = x - ux * 0.45, cz = z - uz * 0.45, cy = g(cx, cz) + 0.06, out = 0.5 + r * 0.4;
    if (!turf(x - ux * 1.5, z - uz * 1.5, cy, 1 / Math.sqrt(1 + slope(x - ux * 1.5, z - uz * 1.5) ** 2), c0)) return null;
    return {
      c: [cx, cy, cz], o: [x + ux * out, cy - 0.06 - 0.05 * r2, z + uz * out],
      h: [x + ux * (out + 0.1), cy - 0.3 - (0.25 + 0.75 * r2) * long, z + uz * (out + 0.1)], d: [ux, uz], col: [c0.r, c0.g, c0.b],
    };
  };
  const quad = (a: number[], b: number[], c: number[], d: number[], nx: number, ny: number, nz: number, ca: number[], cb: number[], ka: number, kb: number): void => {
    // (wound so the face looks the way of its normal)
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    const flip = (ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz < 0;
    const P = flip ? [a, d, c, a, c, b] : [a, b, c, a, c, d], K = flip ? [0, 1, 1, 0, 1, 0] : [0, 0, 1, 0, 1, 1];
    // corners a, d are of the first point (ca), b, c of the second (cb); a, b the upper edge (ka), c, d the lower (kb)
    const who = flip ? [0, 0, 1, 0, 1, 1] : [0, 1, 1, 0, 1, 0];
    for (let i = 0; i < 6; i++) {
      rim.pos.push(P[i][0], P[i][1], P[i][2]); rim.nor.push(nx, ny, nz);
      const cc = who[i] ? cb : ca, k = K[i] ? kb : ka;
      rim.col.push(Math.min(1, cc[0] * k), Math.min(1, cc[1] * k), Math.min(1, cc[2] * k));
    }
  };
  for (let iz = 0; iz < w - 1; iz++) for (let ix = 0; ix < w - 1; ix++) {
    const s = [S[iz * w + ix], S[iz * w + ix + 1], S[(iz + 1) * w + ix + 1], S[(iz + 1) * w + ix]];
    const E: [number, number, number, number][] = [[0, 0, 1, 0], [1, 0, 1, 1], [0, 1, 1, 1], [0, 0, 0, 1]], si = [[0, 1], [1, 2], [3, 2], [0, 3]];
    const pts: [number, number][] = [];
    for (let e = 0; e < 4; e++) {
      const a = s[si[e][0]], b = s[si[e][1]];
      if ((a - TH) * (b - TH) >= 0) continue;
      const u = (TH - a) / (b - a);
      pts.push([I.x + ix - n + E[e][0] + (E[e][2] - E[e][0]) * u, I.z + iz - n + E[e][1] + (E[e][3] - E[e][1]) * u]);
    }
    if (pts.length !== 2) continue;
    const mx = (pts[0][0] + pts[1][0]) / 2, mz = (pts[0][1] + pts[1][1]) / 2, y = g(mx, mz);
    const dx = (g(mx + 1, mz) - g(mx - 1, mz)) / 2, dz = (g(mx, mz + 1) - g(mx, mz - 1)) / 2, sl = Math.hypot(dx, dz);
    if (!(sl > 0.3) || y < 3.2 || stranger(isle, whose, mx, mz)) continue;
    const ux = -dx / sl, uz = -dz / sl;
    // a brow: gentle and higher behind the line, a drop in front of it
    if (slope(mx - ux * 1.6, mz - uz * 1.6) > 0.75 || g(mx - ux * 1.6, mz - uz * 1.6) < y || y - g(mx + ux * 2.2, mz + uz * 2.2) < 1.7) continue;
    if ((isle.bare && isle.bare(mx, mz, y)) || nearTrail(mx, mz, 3.6)) continue;
    const a = vert(pts[0][0], pts[0][1], 1), b = vert(pts[1][0], pts[1][1], 1), m = vert(mx, mz, 0.45);
    if (!a || !b || !m) continue;
    c1.setRGB(m.col[0], m.col[1], m.col[2]);
    for (const [p, q] of [[a, m], [m, b]] as [V, V][]) {
      quad(p.c, q.c, q.o, p.o, 0, 1, 0, p.col, q.col, 1, 1.04);
      // (the skirt is lit as turf that leans out: mostly up, so it stays in the turf's own tone, a step darker)
      const nx = (p.d[0] + q.d[0]) * 0.22, nz = (p.d[1] + q.d[1]) * 0.22, nl = Math.hypot(nx, 0.9, nz);
      quad(p.o, q.o, q.h, p.h, nx / nl, 0.9 / nl, nz / nl, p.col, q.col, 0.9, 0.74);
    }
  }
  return rim;
}

/** every island's cliff plan, by island (the tests count and check them) */
export function cliffPlans(terrain: Terrain): { id: IsleId; places: CliffPlace[]; rim: CliffRim }[] {
  let plans = planned.get(terrain);
  if (!plans) {
    const g: G = (x, z) => terrain.upperAt(x, z);
    // the rim takes the colour of the turf it hangs from (render/terrainMesh.ts, as lane G's grass does), and is laid only where that is green
    const turf = (x: number, z: number, y: number, ny: number, out: THREE.Color): boolean => { upperColor(x, z, y, ny, terrain.isleAt(x, z), out); return out.g > out.r * 1.1 && out.g > out.b * 1.25; };
    const whose: Whose = (x, z) => terrain.isleAt(x, z);
    planned.set(terrain, (plans = CLIFF_ISLES.map((isle) => ({ id: isle.id, places: cliffPlan(g, isle, whose), rim: rimPlan(g, isle, turf, whose) }))));
  }
  return plans;
}
const planned = new WeakMap<Terrain, { id: IsleId; places: CliffPlace[]; rim: CliffRim }[]>();

// ---------------------------------------------------------------- the meshes
/** the way the painted light comes from, round the compass (out of the south-west) */
const PAINT = [-0.8, 0.6];
/** the painted rock tile on the cliff's planes: off, the planes are clean cel tones as the targets paint them */
const TILED = false;

/** pieces merged into one non-indexed geometry: position, normal, colour (the piece's bake times its tint), aTile */
function merge(list: { name: string; m: THREE.Matrix4; tint: number; cap?: number }[], pos: number[], nor: number[], col: number[], tile: number[], cache: Map<string, THREE.BufferGeometry | null>): void {
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), tc = new THREE.Color(), cc = new THREE.Color();
  for (const p of list) {
    if (!cache.has(p.name)) cache.set(p.name, kitGeometry(p.name));
    const kg = cache.get(p.name);
    if (!kg) continue;
    const P = kg.getAttribute('position').array as Float32Array, N = kg.getAttribute('normal').array as Float32Array, C = kg.getAttribute('color').array as Float32Array, Tl = kg.getAttribute('aTile').array as Uint8Array;
    nm.getNormalMatrix(p.m); tc.set(p.tint); if (p.cap !== undefined) cc.set(p.cap);
    const flip = p.m.determinant() < 0;
    for (let i = 0; i < P.length; i += 9) for (let c = 0; c < 3; c++) {
      const s = i + (flip ? [0, 2, 1][c] : c) * 3;
      v.set(P[s], P[s + 1], P[s + 2]).applyMatrix4(p.m); pos.push(v.x, v.y, v.z);
      v.set(N[s], N[s + 1], N[s + 2]).applyMatrix3(nm).normalize();
      nor.push(v.x, v.y, v.z);
      // plane changes are painted, as the targets paint them: a face takes one of three tones by the way it looks
      // round the compass, so two planes that meet at an arris never share a tone whatever the hour
      const side = Math.abs(v.y) > 0.75 ? 1 : (v.x * PAINT[0] + v.z * PAINT[1]) / Math.max(1e-4, Math.hypot(v.x, v.z));
      const tone = side < -0.25 ? 0.76 : side < 0.4 ? 0.89 : 1;
      // (a grown top: the planes that look up are moss, in the piece's own light and dark)
      if (p.cap !== undefined && v.y > 0.5) col.push(Math.min(1, C[s] * cc.r * 1.1), Math.min(1, C[s] * cc.g * 1.1), Math.min(1, C[s] * cc.b * 1.1));
      else col.push(C[s] * tc.r * tone, C[s + 1] * tc.g * tone, C[s + 2] * tc.b * tone);
      tile.push(TILED ? Tl[s / 3] : 0);
    }
  }
}

/**
 * The cliff rock of every island as a group for the upper world, one mesh (one draw) an island or two. Empty
 * without the kit (`?look=old`, `?kit=0`, the tests): the land's own painted faces stand as before.
 */
export function buildCliffRocks(terrain: Terrain): THREE.Group {
  const group = new THREE.Group();
  group.name = 'cliffRocks';
  if (!kitGeometry('cliff-a')) return group;
  const near = pageTier().name === 'phone' ? 60 : 80;
  const mat = toonMaterial({ rim: 0.45, screenDoor: true, tiles: 'site' });
  const cache = new Map<string, THREE.BufferGeometry | null>();
  // (islands that share a mesh are drawn as one: Wrecker's Teeth with Driftwood Isle, a strait apart)
  const plans = cliffPlans(terrain), meshOf = (id: IsleId): IsleId => CLIFF_ISLES.find((c) => c.id === id)?.mesh ?? id;
  for (const key of new Set(plans.map((p) => meshOf(p.id)))) {
    const mine = plans.filter((p) => meshOf(p.id) === key), list = mine.flatMap((p) => p.places);
    // [near rock | turf rim | far rock]: the rim is drawn with either
    const pos: number[] = [], nor: number[] = [], col: number[] = [], tile: number[] = [];
    merge(list, pos, nor, col, tile, cache);
    const nRock = pos.length / 3;
    for (const { rim } of mine) for (let i = 0; i < rim.pos.length; i++) { pos.push(rim.pos[i]); nor.push(rim.nor[i]); col.push(rim.col[i]); }
    const nRim = pos.length / 3 - nRock;
    for (let i = 0; i < nRim; i++) tile.push(0);
    const nNear = nRock + nRim;
    merge(list.map((p) => ({ name: p.far, m: p.m, tint: p.tint, cap: p.cap })), pos, nor, col, tile, cache);
    const nFar = pos.length / 3 - nRock;
    if (!nRock) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
    geo.setAttribute('aTile', new THREE.BufferAttribute(new Uint8Array(tile), 1));
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, mat), bs = geo.boundingSphere!;
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    geo.setDrawRange(0, nNear);
    mesh.onBeforeRender = (_r, _s, camera) => {
      if (camera.position.distanceTo(bs.center) - bs.radius < near) geo.setDrawRange(0, nNear); else geo.setDrawRange(nRock, nFar);
    };
    group.add(mesh);
  }
  for (const kg of cache.values()) kg?.dispose();
  return group;
}

// ---------------------------------------------------------------- the shore's boulders
/** a boulder for an island site: `r` and `h` are its collider (a cylinder on the piece's origin) */
export interface ShoreRock { name: string; m: THREE.Matrix4; tint: number; x: number; y: number; z: number; r: number; h: number }
const BOULDER: Record<string, [number, number]> = { 'shore-boulder-a': [1.25, 2.2], 'shore-boulder-b': [0.85, 1.4], 'shore-boulder-c': [1.3, 1.3] };
/** where the big boulders stand: [x, z, piece (a, b, c), scale, yaw], by island, in the chart coordinates of its site; each is set on the land there */
const SHORE: Partial<Record<IsleId, { tint: number[]; at: [number, number, string, number, number][] }>> = {
  // the camp's beach: the big grey boulder in the shallows west of the jetty, its two mates, and a pair by the east rocks
  // (and angular stones in loose groups along the sand, one beside the jetty's approach)
  driftwood: { tint: [0x9a94a8, 0x8c8698, 0xa8a0ae], at: [[-67.4, 115.0, 'a', 1.0, 0.6], [-70.6, 116.4, 'b', 0.8, 2.1], [-88, 113, 'c', 1.0, 1.2], [-90.5, 111.2, 'b', 0.8, 0.3], [-48.5, 106.5, 'c', 0.9, 2.6],
    [-87, 125, 'b', 0.55, 1.0], [-85.3, 126.3, 'c', 0.42, 2.2], [-76.7, 122.8, 'c', 0.5, 0.4], [-55.5, 99.5, 'b', 0.55, 1.9], [-53.8, 97.7, 'c', 0.42, 0.7], [-62.2, 115.6, 'b', 0.5, 2.8]] },
  // Port Barnacle: loose blocks where the east headland's wall meets the sand, and a pair on the west beach
  port: { tint: [0xc4ac92, 0xb49c86, 0xaa9684], at: [[31, -194.6, 'b', 0.95, 0.5], [33.6, -192.4, 'c', 0.7, 2.0], [28.6, -197.6, 'b', 0.6, 1.3], [35.2, -190.2, 'b', 0.5, 2.9], [-43, -206, 'a', 0.8, 1.1], [-34.5, -199.5, 'b', 0.8, 0.2]] },
};

/** a level top of an island's cliff rock that a plant can stand on */
export interface CliffTop { x: number; y: number; z: number; /** the radius of level rock round it */ r: number }
const topsOf = new WeakMap<G, Map<IsleId, CliffTop[]>>();
/**
 * The level tops and ledges of an island's cliff rock, as `reefTops` gives the reef's, for the scatter to stand
 * plants on the rock and not in it: one disc per patch of the kit's own planes that look up (within 30 degrees),
 * of 2.5 square metres or more, in the lower two thirds of the island's height, clear of the island's ways.
 * Empty until the kit is loaded.
 */
export function cliffTops(g: G, id: IsleId): CliffTop[] {
  let by = topsOf.get(g);
  if (!by) topsOf.set(g, (by = new Map()));
  const had = by.get(id);
  if (had) return had;
  const isle = CLIFF_ISLES.find((c) => c.id === id), out: CliffTop[] = [];
  if (!isle) return out;
  const I = ISLES[id], S = isle.scale ?? 1, cell = 1.6 * S;
  let peak = 0;
  for (let a = -isle.reach; a <= isle.reach; a += 4) for (let b = -isle.reach; b <= isle.reach; b += 4) peak = Math.max(peak, g(I.x + a, I.z + b));
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
  const cells = new Map<string, { a: number; x: number; y: number; z: number; lo: number; hi: number }>();
  let loaded = false;
  for (const p of cliffPlan(g, isle)) {
    const kg = kitGeometry(p.name);
    if (!kg) continue;
    loaded = true;
    const P = kg.getAttribute('position').array as Float32Array;
    for (let i = 0; i < P.length; i += 9) {
      A.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(p.m); B.set(P[i + 3], P[i + 4], P[i + 5]).applyMatrix4(p.m); C.set(P[i + 6], P[i + 7], P[i + 8]).applyMatrix4(p.m);
      N.subVectors(B, A).cross(C.clone().sub(A));
      const area = N.length() / 2;
      if (area < 0.05 || Math.abs(N.y) / (area * 2) < 0.86) continue;
      const x = (A.x + B.x + C.x) / 3, y = (A.y + B.y + C.y) / 3, z = (A.z + B.z + C.z) / 3;
      const key = Math.round(x / cell) + ',' + Math.round(z / cell) + ',' + Math.round(y / (0.9 * S));
      const e = cells.get(key) ?? { a: 0, x: 0, y: 0, z: 0, lo: 1e9, hi: -1e9 };
      e.a += area; e.x += x * area; e.y += y * area; e.z += z * area; e.lo = Math.min(e.lo, A.y, B.y, C.y); e.hi = Math.max(e.hi, A.y, B.y, C.y);
      cells.set(key, e);
    }
  }
  for (const e of cells.values()) {
    const x = e.x / e.a, y = e.y / e.a, z = e.z / e.a;
    // (level enough across, standing clear of the land, low enough on the island, off its ways)
    if (e.a < 2.5 || e.hi - e.lo > 0.5 * S || y < g(x, z) + 0.4 || y > peak * 0.67) continue;
    if (isle.avoid && isle.avoid.some(([ax, az, r]) => Math.hypot(ax - x, az - z) < r)) continue;
    out.push({ x, y, z, r: Math.min(0.8 * S, Math.sqrt(e.a / Math.PI) * 0.8) });
  }
  out.sort((a, b) => a.x - b.x || a.z - b.z);
  if (loaded) by.set(id, out);
  return out;
}

/** an island site's boulders, laid into it: kit rock with a collider each, casting from a plain cylinder */
export function layShoreRocks(s: Site, g: G, isle: IsleId): void {
  for (const p of shoreRocks(g, isle)) s.piece(p.name, p.m, () => { s.b.cyl(p.r * 0.8, p.r, p.h, 6, 0x808080, T(p.x, p.y, p.z)); s.solidCyl(p.r, p.h, T(p.x, p.y, p.z)); }, p.tint, true);
}

export function shoreRocks(g: G, isle: IsleId): ShoreRock[] {
  const S = SHORE[isle];
  if (!S) return [];
  return S.at.map(([x, z, v, s, yaw], i) => {
    const name = `shore-boulder-${v}`, y = Math.min(g(x - 0.8, z), g(x + 0.8, z), g(x, z - 0.8), g(x, z + 0.8)) - 0.12 * s, [r, h] = BOULDER[name];
    return { name, m: T(x, y, z, 0, yaw, 0, s), tint: S.tint[i % S.tint.length], x, y, z, r: r * s, h: h * s };
  });
}
