import { carveHeart, dressHeart, heartWays, openHeart } from '../../heartways.ts';
import { meshSignature, lightSignature } from './cavesignature.ts';
// The Heartwood: the dungeon inside the Heartpine, and the crown arena of the Hollow King.
//
//   Lower Heartwood (root door):  Root Hall (buttress roots, sap pools, the great seal)
//                                 -> the Sapway (five turns of ledge round the hollow core, root bridges)
//                                 -> the Heart Chamber (inside the heart burl, the sealed cradle)
//   Upper Heartwood (crown gate): the Upper Rings (a widening tower of ringed galleries)
//                                 -> the Crown (an open bowl in the crown cup, ringed by limbs)
//
// Every hollow is one SDF scene (sdf.ts) meshed in chunks on the worker pool (cavemesh.ts); the
// trunk, burl and cup outside are the Heartpine's own bark (heartpine.ts). Climbs are helices whose
// last sixth of every turn is a flat landing (300..360 deg), so fights happen on level wood.
// Angles here are math angles in the x-z plane: theta 0 = +x (east), 90 deg = +z (south).
import { checkedLight, caveLight, restoreLamp } from './cavelight.ts';
import { packedCave } from './cavepack.ts';
import * as THREE from 'three';
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { patchMaterial, texPair } from '../../cuts/gfx.ts';
import { mulberry32, wrapAngle } from '../core/noise.ts';
import type { Lamps } from './lamps.ts';
import { bakeLampLight } from './kit.ts';
import type { Lamp } from './kit.ts';
import { SdfScene } from './sdf.ts';
import type { SdfField } from './sdf.ts';
import { meshField, chunkGeometry, lastMeshStats } from './cavemesh.ts';
import type { CaveChunk } from './cavemesh.ts';
import { HEART, Heartpine, heartRoots } from './heartpine.ts';
import { MANA, groundHeight } from './layout.ts';
import { setLoc } from './locs.ts';
import { Geo, tube } from './treegen.ts';

type P3 = [number, number, number];
type C2 = [number, number];
const TAU = Math.PI * 2;
/** helix part of every turn; the rest (300..360 deg) is a flat landing */
const ARC = (5 / 6) * TAU;
const LAND_C = (11 / 12) * TAU;
const DEG = Math.PI / 180;
/** material ids written into aCave.x */
const M = { wood: 0, bark: 1, sap: 2, fungus: 3, floor: 4 };

const pol = (c: C2, r: number, th: number, y: number): P3 => [c[0] + Math.cos(th) * r, y, c[1] + Math.sin(th) * r];
/** CameraRig yaw that looks from p toward q (yaw 0 looks toward -z) */
const yawTo = (p: P3, q: C2): number => Math.atan2(-(q[0] - p[0]), -(q[1] - p[2]));

interface Seg { y0: number; rise: number; arc: number; rIn: number; walk: number }
interface Climb { c: C2; segs: Seg[]; landIn: number[]; wall: (y: number) => number }

// ---------------------------------------------------------------------------------------------
// The plan: every height and radius, computed once from the ground and the Heartpine's profile.
function plan() {
  const gy = groundHeight(MANA.x, MANA.z);
  const ax = (y: number): C2 => { const [x, z] = HEART.axis(y - gy); return [MANA.x + x, MANA.z + z]; };
  const outer = (y: number): number => HEART.outer(y - gy);
  // Root Hall floor sits just above the forest floor everywhere under the hall
  let tmax = -1e9;
  for (let x = -14; x <= 14; x++) for (let z = -14; z <= 14; z++) if (x * x + z * z <= 196) tmax = Math.max(tmax, groundHeight(MANA.x + x, MANA.z + z));
  const F0 = Math.ceil((tmax + 0.25) * 10) / 10;
  const hall = { c: ax(F0 + 8), r: 12.2, top: F0 + 31 };
  // the root door outside stands in the widest root gap facing south (same search as sites3.ts)
  const roots = Heartpine.last?.rootSamples ?? heartRoots();
  let doorA = 0.24;
  if (roots.length) {
    const ang: number[] = []; for (let i = 8; i < roots.length; i += 40) ang.push(Math.atan2(roots[i], roots[i + 2]));
    ang.sort((p, q) => p - q); let best = 1e9;
    for (let i = 0; i < ang.length; i++) { const p = ang[i], q = i + 1 < ang.length ? ang[i + 1] : ang[0] + TAU; const mid = (p + q) / 2; const w = wrapAngle(mid); const s = Math.abs(w) - (q - p) * 0.8; if (s < best) { best = s; doorA = w; } }
  }
  const doorTh = Math.atan2(Math.cos(doorA), Math.sin(doorA)); // azimuth-from-+z to theta
  // Sapway: five turns of 18 m from the hall floor to the heart chamber floor
  const sapC = ax(F0 + 45);
  const sap: Climb = {
    c: sapC,
    segs: [0, 1, 2, 3, 4].map((k) => ({ y0: F0 + 18 * k, rise: 18, arc: ARC, rIn: [4.6, 6.4, 6.8, 6.8, 6.8][k], walk: [7.0, 9.0, 9.2, 9.2, 9.0][k] })),
    landIn: [2.6, 1.0, 2.6, 1.0, 2.6],
    wall: (y) => (y < F0 + 20 ? hall.r : 12.6 - (2 * (y - F0 - 16)) / 64),
  };
  const Fc = F0 + 90;
  const chamber = { c: ax(Fc + 4), r: 14.2, ry: 14 };
  // Upper Rings: the floor behind the crown gate, four turns of 10 m and a last climb into the crown
  const A0 = gy + 154.1;
  const towerR = (y: number): number => Math.min(outer(y) - 3.1, 15);
  const Fa = gy + HEART.rimY - 1.6;
  const tc = ax(A0 + 22);
  const tower: Climb = {
    c: tc,
    segs: [
      { y0: A0 - 7.5, rise: 10, arc: ARC, rIn: 2.8, walk: 4.5 },
      ...[0, 1, 2, 3].map((k) => ({ y0: A0 + 2.5 + 10 * k, rise: 10, arc: ARC, rIn: [2.7, 3.4, 4.6, 6.0][k], walk: [4.5, 5.6, 7.4, 9.3][k] })),
      { y0: A0 + 42.5, rise: Fa - A0 - 42.5, arc: 200 * DEG, rIn: 8.0, walk: 10.5 },
    ],
    landIn: [1.4, 1.4, 1.8, 2.6, 3.6],
    wall: towerR,
  };
  const arena = { c: ax(gy + HEART.rimY), r: 28, rim: 33.8, y: Fa };
  // doors and locs
  const rootIn = pol(hall.c, 8.8, doorTh, F0);
  const seal = pol(hall.c, 2.8, doorTh, F0);
  const crownIn = pol(ax(A0), 4.0, 90 * DEG, A0);
  const sapAlow = pol(hall.c, 8.2, doorTh + 130 * DEG, F0);
  const sapAhigh = pol(chamber.c, 10, 180 * DEG, Fc);
  const sapUp = pol(chamber.c, 10, 60 * DEG, Fc); // wakes when the seed is planted: straight up to the rings
  const sapBlow = pol(ax(A0), 4.2, 165 * DEG, A0);
  const sapBhigh = pol(arena.c, 23, 60 * DEG, Fa);
  const cradle = pol(chamber.c, 3, 0, Fc); // east of the centre
  return { gy, ax, outer, F0, hall, doorTh, sap, Fc, chamber, A0, tower, Fa, arena, rootIn, seal, crownIn, sapAlow, sapAhigh, sapUp, sapBlow, sapBhigh, cradle };
}
type Plan = ReturnType<typeof plan>;
export const heartPlan = (): Plan => P();
let PLAN: Plan | null = null;
/** Both build orders use the same seeded root gap. */
const P = (): Plan => {
  if (!PLAN) { PLAN = plan(); fillDoors(PLAN); }
  return PLAN;
};

/** height of the walking surface of climb `cl` at segment s, angle th (0..arc), clamped to the segment */
const segY = (s: Seg, th: number): number => s.y0 + s.rise * Math.min(1, Math.max(0, th / s.arc));

// ---------------------------------------------------------------------------------------------
// public: doors, locs, routes

/** arrivals and sap lifts; filled in place (stable array) whenever the plan is recomputed */
export const HEART_DOORS: { id: string; pos: P3; yaw: number }[] = [];
function fillDoors(p: Plan): void {
  const h = p.hall.c;
  HEART_DOORS.length = 0;
  HEART_DOORS.push(
    { id: 'root_inside', pos: p.rootIn, yaw: yawTo(p.rootIn, h) },
    { id: 'crown_inside', pos: p.crownIn, yaw: 0 },
    { id: 'sapA_low', pos: p.sapAlow, yaw: yawTo(p.sapAlow, h) },
    { id: 'sapA_high', pos: p.sapAhigh, yaw: yawTo(p.sapAhigh, p.chamber.c) },
    { id: 'chamber_up', pos: p.sapUp, yaw: yawTo(p.sapUp, p.chamber.c) },
    { id: 'sapB_low', pos: p.sapBlow, yaw: yawTo(p.sapBlow, p.ax(p.A0)) },
    { id: 'sapB_high', pos: p.sapBhigh, yaw: yawTo(p.sapBhigh, p.arena.c) },
  );
}
P();

/** Moves the heartwood locations onto their real floors. Cheap and idempotent. */
export function placeHeartLocs(): void {
  const p = P();
  const s2 = p.sap.segs[2];
  const land = pol(p.sap.c, 7, LAND_C, s2.y0);
  const t1 = p.tower.segs[2];
  const ring = pol(p.tower.c, 4.2, LAND_C, t1.y0);
  setLoc('roothall', p.hall.c[0], p.F0, p.hall.c[1]);
  setLoc('sapway', land[0], land[1], land[2]);
  setLoc('heartchamber', p.chamber.c[0], p.Fc, p.chamber.c[1]);
  setLoc('upper_rings', ring[0], ring[1], ring[2]);
  setLoc('crown', p.arena.c[0], p.Fa, p.arena.c[1]);
}

/** walking centre-line of a climb from segment `from` to `to` (inclusive), landings included */
function climbLine(cl: Climb, from: number, to: number, startTh = 0): P3[] {
  const out: P3[] = [];
  for (let k = from; k <= to; k++) {
    const s = cl.segs[k];
    const th0 = k === from ? startTh : 0;
    const n = Math.max(2, Math.ceil(((s.arc - th0) * s.walk) / 1.0));
    for (let i = 0; i <= n; i++) { const th = th0 + ((s.arc - th0) * i) / n; out.push(pol(cl.c, s.walk, th, segY(s, th))); }
    if (k < to) {
      // across the landing, easing to the next segment's walking radius
      const nx = cl.segs[k + 1].walk;
      for (let i = 1; i < 8; i++) { const th = s.arc + ((TAU - s.arc) * i) / 8; out.push(pol(cl.c, s.walk + (nx - s.walk) * (i / 8), th, s.y0 + s.rise)); }
    }
  }
  return out;
}

export function heartRoutes(): { id: string; pts: P3[] }[] {
  const p = P(), F0 = p.F0, hc = p.hall.c, sap = p.sap, tw = p.tower;
  const d = p.doorTh;
  const routes: { id: string; pts: P3[] }[] = [];
  // root hall: door, round the seal, through the hall to the foot of the sapway
  routes.push({ id: 'roothall', pts: [p.rootIn, pol(hc, 6.4, d + 30 * DEG, F0), pol(hc, 4.2, d + 75 * DEG, F0), pol(hc, 3.6, d + 130 * DEG, F0), pol(hc, 4.0, 270 * DEG, F0), pol(hc, 5.0, 320 * DEG, F0), pol(sap.c, 7, 4 * DEG, F0 + 0.24)] });
  // the sapway: up the five turns, the last through the tunnel into the heart chamber
  routes.push({ id: 'sapway', pts: climbLine(sap, 0, 4, 4 * DEG) });
  for (const k of [2, 4]) {
    const y = sap.segs[k].y0;
    routes.push({ id: `bridge${k}`, pts: [pol(sap.c, 7, LAND_C, y), pol(sap.c, 3.6, LAND_C, y), [sap.c[0], y, sap.c[1]], pol(sap.c, 9.6, LAND_C - Math.PI, y)] });
  }
  // heart chamber: from the head of the ramp to the cradle and the sap lift; round the dais's north
  // side, as the ramp's balcony rail runs from the ramp's head to the dais (lane N: the line went through it)
  const cc = p.chamber.c, Fc = p.Fc;
  routes.push({ id: 'heartchamber', pts: [pol(cc, 9, 300 * DEG, Fc), pol(cc, 7, 330 * DEG, Fc), pol(cc, 7.5, 10 * DEG, Fc), pol(cc, 5.5, 50 * DEG, Fc), pol(cc, 4, 100 * DEG, Fc), [cc[0] - 0.4, Fc, cc[1] - 1.5], pol(cc, 5, 200 * DEG, Fc), p.sapAhigh] });
  // upper rings: crown gate, round the floor to where the first ramp surfaces, up to the crown
  const A0 = p.A0, a0 = p.ax(A0);
  const emerge = (225 + 8) * DEG;
  routes.push({ id: 'upper', pts: [p.crownIn, pol(a0, 3.8, 130 * DEG, A0), pol(a0, 4.0, 175 * DEG, A0), pol(tw.c, 4.6, 205 * DEG, A0), pol(tw.c, 4.5, emerge, segY(tw.segs[0], emerge)), ...climbLine(tw, 0, 5, emerge).slice(1)] });
  // the crown: off the head of the last climb, to the centre and round the bowl
  const ac = p.arena.c, Fa = p.Fa;
  const loop: P3[] = [];
  for (let a = 260; a <= 420; a += 8) loop.push(pol(ac, 22.5, a * DEG, Fa)); // round the bowl, clear of the stair slot
  routes.push({ id: 'crown', pts: [pol(tw.c, 10.5, 200 * DEG, Fa), pol(tw.c, 10.5, 214 * DEG, Fa), pol(tw.c, 10.5, 228 * DEG, Fa), [ac[0], Fa, ac[1]], pol(ac, 10, 260 * DEG, Fa), ...loop, p.sapBhigh] });
  routes.push(...heartWays(p));
  return routes;
}

// ---------------------------------------------------------------------------------------------
// the SDF scene

function buildScene(p: Plan): SdfScene {
  const s = new SdfScene();
  s.smooth = 1.0;
  s.solidBlend = 0.45;
  // vertical fibres: stretched along y, a little ridged like split grain
  s.displacement = { amp: 0.7, freq: 0.16, octaves: 4, gain: 0.5, lacunarity: 2.03, stretch: 0.4, ridge: 0.45 };
  s.seed = 42;
  const R = mulberry32(4711);
  const F0 = p.F0, hc = p.hall.c, sap = p.sap, sc = sap.c;

  // --- Root Hall -------------------------------------------------------------------------------
  s.cone(hc[0], hc[1], F0, F0 + 22, p.hall.r, 12.0, { mat: M.wood, noise: 1 });
  s.cavern(hc[0], F0 + 20, hc[1], 12.0, 11, 12.0, { mat: M.wood, noise: 1 });
  // the Heartpine's great roots enter the trunk here: wrap them so they stand as buttresses
  const roots = Heartpine.last?.rootSamples ?? heartRoots();
  for (let i = 0; i + 7 < roots.length; i += 4) {
    if ((i / 4) % 10 === 9) continue;
    for (const u of [0, 1 / 3, 2 / 3]) {
      const x = roots[i] + (roots[i + 4] - roots[i]) * u, y = roots[i + 1] + (roots[i + 5] - roots[i + 1]) * u, z = roots[i + 2] + (roots[i + 6] - roots[i + 2]) * u;
      const r = roots[i + 3] + (roots[i + 7] - roots[i + 3]) * u + 0.9;
      if (Math.hypot(x - hc[0], z - hc[1]) - r < p.hall.r + 1.5 && y - r < p.hall.top) s.blob(x, y, z, r, r, r, { mat: M.bark, noise: 0.6 });
    }
  }
  // amber sap pools: shallow basins in the floor
  for (const [r, a] of POOLS) s.cavern(...pol(hc, r, p.doorTh + a * DEG, F0 + 0.05) as P3, 2.5, 0.42, 2.1, { floor: 0.37, mat: M.sap, noise: 0, blend: 0.6 });
  // the great seal's dais
  s.pillar(p.seal[0], p.seal[2], F0 - 1, F0 + 0.32, 2.3, 2.1, { mat: M.sap, noise: 0.15, blend: 0.3 });

  // --- the Sapway --------------------------------------------------------------------------------
  s.cone(sc[0], sc[1], F0 + 16, F0 + 80, 12.6, 10.6, { mat: M.wood, noise: 1 });
  s.cavern(sc[0], F0 + 79, sc[1], 10.5, 4.5, 10.5, { mat: M.wood, noise: 1 });
  climbSolids(s, sap, 15.5);
  // root bridges across the core to galleries on the far wall (landings 2 and 4)
  for (const k of [2, 4]) {
    const y = sap.segs[k].y0;
    s.ramp(pol(sc, 3.4, LAND_C, y), pol(sc, 9.0, LAND_C - Math.PI, y), 3.6, { thick: 1.3, mat: M.bark });
    const g = pol(sc, 10.4, LAND_C - Math.PI, y);
    s.slab(g[0], y, g[2], 8, 6.4, 1.6, { yaw: LAND_C - Math.PI + Math.PI / 2, mat: M.floor, round: 0.5 });
    s.blob(...pol(sc, 9.4, LAND_C - Math.PI, y - 1.9) as P3, 2.8, 1.2, 2.8, { mat: M.fungus, noise: 0.5 });
    if (k === 2) s.cavern(...pol(sc, 11.6, LAND_C - Math.PI, y + 3.2) as P3, 3.2, 3.6, 3.2, { floor: 3.2, mat: M.wood, noise: 0.8 });
  }
  // the last turn bores up through the chamber floor
  {
    const sg = sap.segs[4], pts: P3[] = [];
    for (let a = 95; a <= 312; a += 12) { const th = a * DEG; pts.push(pol(sc, sg.walk, th, segY(sg, th) + 2.0)); }
    s.tunnel(pts, 3.0, { floor: 2.0, mat: M.wood, noise: 0.6 });
  }

  // --- the Heart Chamber ---------------------------------------------------------------------------
  const cc = p.chamber.c, Fc = p.Fc;
  s.cavern(cc[0], Fc + 4, cc[1], p.chamber.r, p.chamber.ry, p.chamber.r, { floor: 4, mat: M.wood, noise: 0.8 });
  // the cradle dais, and sap-stained roots knotted round the walls
  s.pillar(p.cradle[0], p.cradle[2], Fc - 1, Fc + 0.55, 2.3, 1.95, { mat: M.sap, noise: 0.2, blend: 0.35 });
  for (let i = 0; i < 9; i++) {
    const th = (i / 9) * TAU + 0.3, y = Fc + 1.5 + R() * 9;
    s.blob(...pol(cc, p.chamber.r * Math.sqrt(1 - ((y - Fc - 4) / p.chamber.ry) ** 2) + 0.4, th, y) as P3, 1.6 + R(), 2.6 + R() * 2, 1.6 + R(), { mat: i % 3 ? M.sap : M.bark, noise: 1 });
  }

  // --- the Upper Rings -------------------------------------------------------------------------------
  const A0 = p.A0, tw = p.tower;
  for (let y = A0; y < A0 + 48; y += 4) {
    const c = p.ax(y + 2);
    // overlapping, so no seams of wood are left between the stacked cones
    s.cone(c[0], c[1], y === A0 ? y : y - 1, y + 5, tw.wall(y), tw.wall(y + 5), { mat: M.wood, noise: 1 });
  }
  { const c = p.ax(A0 + 48); s.cavern(c[0], A0 + 48, c[1], 15, 5, 15, { mat: M.wood, noise: 0.8 }); }
  climbSolids(s, tw, 17);
  {
    const sg = tw.segs[5], pts: P3[] = [];
    for (let a = 70; a <= 214; a += 9) { const th = a * DEG; pts.push(pol(tw.c, sg.walk, th, segY(sg, th) + 1.8)); }
    s.tunnel(pts, 2.8, { floor: 1.8, mat: M.wood, noise: 0.5 });
  }

  // --- the Crown -------------------------------------------------------------------------------------
  const ac = p.arena.c, Fa = p.Fa;
  s.shaft(ac[0], ac[1], Fa, Fa + 12, p.arena.r, { mat: M.floor, noise: 0.35, blend: 0.5 });
  s.shaft(ac[0], ac[1], Fa + 1.6, Fa + 12, p.arena.rim, { mat: M.wood, noise: 0.15, blend: 0.5 });
  for (const [r, a, h] of KNOTS) {
    const k = pol(ac, r, a * DEG, Fa);
    s.pillar(k[0], k[2], Fa - 1, Fa + h, 2.1, 1.1, { mat: M.bark, noise: 1 });
    s.blob(k[0], Fa + h - 0.4, k[2], 1.5, 1.1, 1.5, { mat: M.bark, noise: 0.8 });
    s.blob(k[0], Fa + 0.1, k[2], 3.1, 1.0, 3.1, { mat: M.sap, noise: 0.7 });
  }
  carveHeart(s, p, M); // (ours: the open doors, and the stair from the heart chamber to the rings)
  return s;
}

/** the overlapping strips of a landing smooth-union into a floor that bulges this far over their tops:
 *  set them this much lower so the landing meets the ramp flush (lane N: a 0.22 m lip slowed the climb) */
const LAND_SINK = 0.2;

/** helix ledges, flat landings with balconies over the core, fungus shelves under the balconies */
function climbSolids(s: SdfScene, cl: Climb, rOut: number): void {
  cl.segs.forEach((sg, k) => {
    s.spiral(cl.c[0], cl.c[1], sg.y0, sg.y0 + sg.rise, sg.rIn, rOut, sg.arc / TAU, { thick: 1.5, mat: M.floor });
    if (k >= cl.landIn.length || sg.arc < ARC - 1e-6) return;
    const y = sg.y0 + sg.rise, rin = cl.landIn[k], rw = cl.wall(y) + 1.2;
    // the landing is a wedge (300..360 deg) of narrow radial strips, so it never overhangs the ramp below
    const N = 20, da = (TAU - ARC) / N, sx = 2 * rw * Math.sin(da / 2) + 0.22, rc = (rin + rw) / 2;
    for (let i = 0; i < N; i++) {
      const th = ARC + (i + 0.5) * da, c = pol(cl.c, rc, th, y);
      s.slab(c[0], y - LAND_SINK, c[2], sx, rw - rin, 1.6, { yaw: th + Math.PI / 2, mat: M.floor, round: 0.08 });
    }
    s.blob(...pol(cl.c, rin + 1.6, LAND_C, y - 1.9) as P3, 2.4, 1.1, 2.4, { mat: M.fungus, noise: 0.5 });
  });
}

/** sap pools in the root hall: [radius, degrees from the door direction] */
const POOLS: [number, number][] = [[8.6, 60], [8.2, 160], [8.6, 215], [5.6, 255]];
/** cover knots in the crown: [radius, degrees, height] */
const KNOTS: [number, number, number][] = [[16.5, 25, 4.6], [16.5, 95, 3.9], [17.5, 235, 5.2], [16.0, 292, 4.2], [17.0, 348, 3.6]];

// ---------------------------------------------------------------------------------------------
// material: triplanar heartwood / bark / sap-stained / fungus, growth rings on cut floors,
// AO from the mesher, and amber veins that pulse downward (the mana is being drawn out)

const GLSL_NOISE = /* glsl */ `
  float hwH( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
  float hwN( vec3 x ) { vec3 i = floor( x ); vec3 f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( mix( hwH( i ), hwH( i + vec3( 1, 0, 0 ) ), f.x ), mix( hwH( i + vec3( 0, 1, 0 ) ), hwH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                mix( mix( hwH( i + vec3( 0, 0, 1 ) ), hwH( i + vec3( 1, 0, 1 ) ), f.x ), mix( hwH( i + vec3( 0, 1, 1 ) ), hwH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`;

let MAT: THREE.MeshStandardMaterial | null = null;
export function heartwoodMaterial(): THREE.MeshStandardMaterial {
  if (MAT) return MAT;
  const wood = texPair('wood_rough'), bark = texPair('bark_fir');
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 });
  const p = P();
  MAT = patchMaterial(m, {
    key: 'heartwood8',
    uniforms: {
      uWoodA: { value: wood.map }, uWoodN: { value: wood.nra }, uBarkA: { value: bark.map }, uBarkN: { value: bark.nra },
      uAxis: { value: new THREE.Vector2(MANA.x, MANA.z) }, uArenaY: { value: p.Fa }, uArena: { value: new THREE.Vector2(p.arena.c[0], p.arena.c[1]) },
      uSeed: { value: new THREE.Vector3(p.cradle[0], p.Fc + 1.85, p.cradle[2]) },
    },
    vertexPars: 'attribute vec2 aCave; attribute vec3 aLampLit; varying vec2 vCave; varying vec3 vHwN; varying vec4 vMatW; varying float vFloorM; varying vec3 vHwLit;',
    vertexMain: /* glsl */ `
      vCave = aCave; vHwLit = aLampLit; vHwN = normalize( mat3( modelMatrix ) * objectNormal );
      float hwM = floor( aCave.x + 0.5 );
      vMatW = vec4( hwM == 0.0 || hwM == 4.0, hwM == 1.0, hwM == 2.0, hwM == 3.0 ); vFloorM = float( hwM == 4.0 );`,
    fragmentPars: /* glsl */ `
      #define PH_FAR_SHADE 0.0
      uniform sampler2D uWoodA; uniform sampler2D uWoodN; uniform sampler2D uBarkA; uniform sampler2D uBarkN;
      uniform vec2 uAxis; uniform float uArenaY; uniform vec2 uArena; uniform vec3 uSeed;
      varying vec2 vCave; varying vec3 vHwN; varying vec4 vMatW; varying float vFloorM; varying vec3 vHwLit;
      ${GLSL_NOISE}
      vec3 hwTri( sampler2D t, vec3 p, vec3 w ) { return texture2D( t, p.zy ).rgb * w.x + texture2D( t, p.xz ).rgb * w.y + texture2D( t, p.xy ).rgb * w.z; }
      // whiteout-blended triplanar normal from packed RG normal maps, world space
      vec3 hwTriN( sampler2D t, vec3 p, vec3 n, vec3 w, float k ) {
        vec2 a = ( texture2D( t, p.zy ).rg * 2.0 - 1.0 ) * k, b = ( texture2D( t, p.xz ).rg * 2.0 - 1.0 ) * k, c = ( texture2D( t, p.xy ).rg * 2.0 - 1.0 ) * k;
        vec3 nx = vec3( a + n.zy, abs( n.x ) ), ny = vec3( b + n.xz, abs( n.y ) ), nz = vec3( c + n.xy, abs( n.z ) );
        return normalize( vec3( nx.z * sign( n.x ), nx.y, nx.x ) * w.x + vec3( ny.x, ny.z * sign( n.y ), ny.y ) * w.y + vec3( nz.x, nz.y, nz.z * sign( n.z ) ) * w.z );
      }
      vec3 hwGlow; float hwRough; vec3 hwNw; float hwUp;`,
    fragmentColor: /* glsl */ `
      {
        vec3 n = normalize( vHwN ), p = vPhWorld;
        vec3 w = pow( abs( n ), vec3( 4.0 ) ); w /= dot( w, vec3( 1.0 ) );
        float wWood = vMatW.x, wBark = vMatW.y, wSap = vMatW.z, wFun = vMatW.w;
        vec3 tp = p * 0.33;
        vec3 wood = hwTri( uWoodA, tp, w );
        float lum = dot( wood, vec3( 0.333 ) );
        // heartwood: warm red-brown, the grey texture pushed toward old resinous pine
        vec3 heart = mix( vec3( 0.2, 0.1, 0.06 ), vec3( 0.46, 0.3, 0.18 ), smoothstep( 0.15, 0.75, lum ) ) * ( 0.75 + 0.5 * hwN( p * vec3( 0.6, 0.08, 0.6 ) ) );
        // cut floors: growth rings round the trunk's heart, latewood lines darker, radial checks
        float up = smoothstep( 0.62, 0.9, n.y );
        float rr = length( p.xz - uAxis );
        // Six feeder roots leave compressions in the cut face. Their
        // angles follow the actual roots built around the cradle below.
        vec2 root = p.xz-uSeed.xz;
        float rSeed = length(root);
        float spoke = atan(root.y, root.x) - .5 - .031*(rSeed-2.);
        float foot = abs(sin(spoke*3.)) * rSeed / 3.;
        float chamber = up * (1. - smoothstep(1.,3.,abs(p.y-uSeed.y + 1.85)));
        float pad = chamber * smoothstep(1.6,2.4,rSeed) * (1.-smoothstep(6.5,9.,rSeed));
        float veinBed = pad * (1. - smoothstep(.05,.72,foot));
        float grad = hwN(p*.39 + vec3(2.6,7.1,4.));
        float ringF = rr * 2.27 + hwN(p*.34)*3.8 + hwN(p*1.7)*.36 + veinBed*1.38 + grad*.64;
        float grainMask = (.36+.54*smoothstep(.32,.67,grad)) * (1. - .7*veinBed);
        float visibility = 1. - smoothstep(.26,.93,fwidth(ringF));
        float late = 0.85 * smoothstep( 0.7, 0.97, fract( ringF ) ) + 0.5 * smoothstep( 0.93, 1.0, fract( ringF * 0.2 ) );
        // one ring in five runs with sap: a thin lit line in its groove
        float sapRing = smoothstep( 0.955, 0.975, fract( ringF * 0.2 ) ) * ( 1.0 - smoothstep( 0.985, 1.0, fract( ringF * 0.2 ) ) );
        late = mix(.148,late,visibility) * grainMask;
        sapRing *= smoothstep(.33,.62,grad) * (1. - veinBed) * visibility;
        float check = ( 1.0 - smoothstep( 0.0, 0.035, abs( hwN( vec3( atan( p.z - uAxis.y, p.x - uAxis.x ) * 9.0, rr * 0.08, 0.0 ) ) - 0.5 ) ) ) * smoothstep( 0.55, 0.75, hwN( p * 0.21 ) );
        vec3 floorC = mix( vec3( 0.2, 0.135, 0.09 ), vec3( 0.045, 0.028, 0.02 ), clamp( late, 0.0, 1.0 ) ) * ( 0.45 + 1.1 * lum );
        floorC *= 1.0 - 0.6 * check;
        floorC *= 1.0 - 0.21 * smoothstep( 0.6, 0.95, fract( ringF * 3.0 ) ) * (1.-smoothstep(.07,.32,fwidth(ringF)));
        floorC *= vec3(.67,.84,.96) * (.57 + grad*.75);
        heart = mix( heart, floorC, up * ( 0.55 + 0.45 * vFloorM ) ); hwUp = up;
        // walls: long furrows up the grain, as bark has, so the hollow is not a smooth drum
        float fur = hwN( vec3( atan( p.z - uAxis.y, p.x - uAxis.x ) * max( rr, 3.0 ) * 0.85, p.y * 0.05, rr * 0.2 ) ) * 0.7 + hwN( vec3( atan( p.z - uAxis.y, p.x - uAxis.x ) * max( rr, 3.0 ) * 2.6, p.y * 0.11, 4.0 ) ) * 0.3;
        // and close grain over them: at arm's length a wall is rough wood, not a painted drape
        float grain = dot( hwTri( uWoodA, p * 1.4, w ), vec3( 0.333 ) ), plate = dot( hwTri( uBarkA, p * vec3( 0.22, 0.09, 0.22 ), w ), vec3( 0.333 ) );
        heart *= mix( 1.0, mix( 0.2, 1.05, smoothstep( 0.3, 0.62, fur ) ) * ( 0.75 + 1.0 * grain ) * clamp( 1.0 + 3.0 * ( plate - 0.22 ), 0.45, 1.7 ), 1.0 - up );
        vec3 col = heart * wWood;
        if ( wBark > 0.01 ) col += hwTri( uBarkA, p * 0.25, w ) * vec3( 0.72, 0.6, 0.5 ) * wBark;
        // sap-stained: darker, redder, wet
        col += heart * vec3( 0.75, 0.45, 0.3 ) * wSap;
        // pale bracket fungus, gills underneath
        float gill = 0.75 + 0.25 * sin( length( p.xz ) * 40.0 + hwN( p * 3.0 ) * 6.0 );
        col += mix( vec3( 0.86, 0.80, 0.66 ), vec3( 0.62, 0.55, 0.45 ) * gill, ( 1.0 - smoothstep( -0.5, 0.0, n.y ) ) ) * ( 0.85 + 0.3 * hwN( p * 2.0 ) ) * wFun;
        // drained wood: patches gone grey and dry
        float drained = smoothstep( 0.6, 0.78, hwN( p * 0.045 + 3.0 ) ) * ( 1.0 - wFun );
        col = mix( col, vec3( dot( col, vec3( 0.3, 0.5, 0.2 ) ) ) * vec3( 0.95, 0.92, 0.88 ), drained * 0.75 );
        // baked occlusion from the mesher
        col *= mix( 0.22, 1.0, vCave.y );
        // under open sky the crown's wood is older and darker
        float arenaK = smoothstep( uArenaY - 4.0, uArenaY - 1.0, p.y );
        col *= mix( vec3( 1.0 ), vec3( 0.5, 0.36, 0.3 ), arenaK );
        col *= 1. - .78 * veinBed;
        col *= mix(vec3(1.),vec3(.77,.85,.96),up);
        diffuseColor.rgb = col;
        hwRough = mix( 0.86, 0.32, wSap ) * mix( 1.0, 0.7, wFun );
        // amber veins: thin branching cracks, pulsing down the trunk, stuttering where the wood is drained
        // long runs that follow the grain (stretched along y, warped), with finer branches off them
        vec3 vp = p * vec3( 0.5, 0.11, 0.5 ) + vec3( hwN( p * 0.27 ), 0.0, hwN( p * 0.27 + 9.0 ) ) * 1.4;
        float vn = abs( hwN( vp + 3.1 ) - 0.5 ), vb = abs( hwN( vp * vec3( 2.6, 1.6, 2.6 ) + 5.0 ) - 0.5 );
        float vw = 0.0055 + min( fwidth( vn ) * 0.9, 0.009 );
        float veins = smoothstep( vw, 0.0, vn ) + 0.5 * smoothstep( 0.004 + min( fwidth( vb ) * 0.9, 0.008 ), 0.0, vb ) * ( 1.0 - smoothstep( 0.0, 0.06, vn ) );
        veins *= smoothstep( 0.32, 0.58, hwN( p * 0.07 + 7.0 ) );
        float amount = 0.55 * wWood + 1.4 * wSap + 0.25 * wBark + 0.35 * up;
        amount *= 1.0 + 1.2 * smoothstep( uArenaY - 3.0, uArenaY, p.y );
        float pulse = 0.55 + 0.45 * sin( uTime * 1.3 + p.y * 0.35 + hwN( p * 0.1 ) * 4.0 );
        float stutter = .35+.65*smoothstep(-.77,-.31,sin(uTime*3.7+p.y*.19+grad*4.) + .24*sin(uTime*6.3));
        float vGate = smoothstep( 0.32, 0.58, hwN( p * 0.07 + 7.0 ) ) * amount * pulse * mix( 0.35, 1.0, stutter ) * ( 1.0 - 0.8 * drained );
        hwGlow = mix( vec3( 1.0, 0.36, 0.05 ), vec3( 1.0, 0.2, 0.02 ), up ) * veins * amount * pulse * mix( 0.35, 1.0, stutter ) * ( 1.0 - 0.8 * drained ) * mix( 1.2, 0.5, up );   // (on a floor, seen dark-adapted, the full strength washed to cream)
        hwGlow += col * vec3( 1.0, 0.5, 0.16 ) * ( 1.0 - smoothstep( 0.0, 0.09, vn ) ) * vGate * 0.9;
        hwGlow += mix( vec3( 1.0, 0.4, 0.06 ), vec3( 1.0, 0.24, 0.03 ), 1.0 - arenaK ) * ( late * 0.04 + sapRing * mix( 0.28, 1.5, arenaK ) ) * up * amount * ( 1.0 - 0.85 * arenaK );   // (in daylight on the crown the rings are wood, not light)
        // A short pulse travels up the margin of each recessed feeder.
        float lifeline = 1. - smoothstep(.013,.051+min(.06,fwidth(foot)),abs(foot-.265-grain*.12));
        float throb = pow(.5+.5*cos(rSeed*1.38+uTime*1.15),7.);
        hwGlow += vec3(.66,.26,.058)*pad*lifeline*(.11+throb*.64)*smoothstep(.16,.54,grad);
        // the crown floor: wavy channels of sap all running to the centre, where the king drinks
        if ( arenaK > 0.0 ) {
          vec2 d = p.xz - uArena; float rA = length( d );
          float ch = abs( fract( atan( d.y, d.x ) * 1.4324 + hwN( p * 0.18 ) * 0.5 + rA * 0.02 ) - 0.5 );
          float chan = smoothstep( 0.035 + fwidth( ch ), 0.0, ch ) * ( 1.0 - smoothstep( 24.0, 27.0, rA ) ) * smoothstep( 2.0, 5.0, rA ) * up;
          float ringC = ( 1.0 - smoothstep( 0.0, 0.18, abs( rA - 5.0 ) ) ) * up;
          hwGlow += vec3( 1.0, 0.36, 0.05 ) * ( chan + ringC ) * arenaK * ( 0.6 + 0.4 * sin( uTime * 1.1 - rA * 0.4 ) ) * 1.9;
          diffuseColor.rgb *= 1.0 - 0.5 * ( chan + ringC ) * arenaK;
        }
        hwNw = hwTriN( uWoodN, tp, n, w, 1.1 * ( 1.0 - wFun ) );
        // A cut floor's rings stand in relief: each year's soft wood has worn below its hard line, so the floor
        // is ridged like a washboard round the heart, and a low light rakes it. (They were painted lines.)
        if ( up > 0.01 ) {
          vec2 rd = ( p.xz - uAxis ) / max( rr, 0.001 );
          float l0 = smoothstep( 0.7, 0.97, fract( ringF ) ), l1 = smoothstep( 0.7, 0.97, fract( ringF + 0.07 ) );
          float m0 = smoothstep( 0.5, 0.95, fract( ringF * 3.0 ) ), m1 = smoothstep( 0.5, 0.95, fract( ringF * 3.0 + 0.16 ) );   // the finer years between
          float sl = clamp( ( l1 - l0 ) * 2.2 + ( m1 - m0 ) * .65, -.85, .85 ) * grainMask * visibility * up * ( 1.0 - arenaK ) * ( 0.55 + 0.45 * vFloorM );
          hwNw = normalize( hwNw + vec3( rd.x, 0.0, rd.y ) * sl );
        }
        // the Heart-Seed's own light: it pools on the dais and rakes out across the rings and up the near walls
        {
          vec3 sd = uSeed - p; float sdl = length( sd );
          float sk = max( dot( hwNw, sd / max( sdl, 0.01 ) ) + 0.12, 0.0 ) / ( 1.0 + sdl * sdl * 0.07 ) * ( 1.0 - smoothstep( 16.0, 28.0, sdl ) );
          hwGlow += diffuseColor.rgb * vec3( 1.0, 0.5, 0.15 ) * sk * 1.13;
        }
      }`,
    fragmentNormal: /* glsl */ `
      normal = normalize( ( viewMatrix * vec4( hwNw, 0.0 ) ).xyz );
      roughnessFactor = hwRough;`,
    // sap light baked per vertex (every lantern, pool and the cradle), then the veins' own light
    fragmentEnd: '{ float hl = dot( vHwLit, vec3( 0.3333 ) ), hd = clamp( 1.0 - 3.2 * ( 1.0 - dot( hwNw, normalize( vHwN ) ) ), 0.25, 1.0 ); outgoingLight += diffuseColor.rgb * mix( vec3( hl ) * vec3( 1.08, 0.94, 0.76 ), vHwLit, 0.45 ) * ( hl / ( hl + 0.6 ) ) / ( 1.0 + hl * 0.7 ) * 0.36 * hd * mix( 1.0, 0.6, hwUp ); } outgoingLight += hwGlow;',
  });
  return MAT;
}

/** A hanging drop of sap: round below, drawn up to a neck where it hangs. */
function sapDrop(r: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 18, 14), p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i) / r; if (y > 0) { const k = 1 - 0.72 * Math.pow(y, 1.4); p.setXYZ(i, p.getX(i) * k, r * y * 1.9, p.getZ(i) * k); } }
  g.computeVertexNormals();
  return g;
}

/** The Heart-Seed: a seed standing on its foot, drawn up to a point, seven ribs from foot to point. Its shell is
 *  deep amber and nearly brown where it turns from the eye; the light is inside it and moves in slow bands. */
function heartSeed(x: number, y: number, z: number, rx: number, ry: number): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 56, 36), P = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < P.count; i++) {
    let px = P.getX(i), py = P.getY(i), pz = P.getZ(i);
    const a = Math.atan2(pz, px), k = (py > 0 ? 1 - 0.62 * Math.pow(py, 1.7) : 1 - 0.1 * py * py) * (1 + 0.04 * Math.cos(a * 7 + py * 0.9) * (1 - py * py));
    px *= k; pz *= k; py = py > 0 ? py * 1.32 : py * 0.92;
    P.setXYZ(i, px * rx, py * ry, pz * rx);
  }
  g.computeVertexNormals();
  const m = patchMaterial(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), {
    key: 'heartseed9',
    vertexPars: 'varying vec3 vSdN; varying vec3 vSdV; varying vec3 vSdP;', vertexMain: 'vSdN = normalMatrix * normal; vSdV = - ( modelViewMatrix * vec4( position, 1.0 ) ).xyz; vSdP = position;', fragmentPars: 'varying vec3 vSdN; varying vec3 vSdV; varying vec3 vSdP;',
    fragmentEnd: /* glsl */ `
      { vec3 q = vSdP; float t = uTime;
        float fc = clamp( dot( normalize( vSdN ), normalize( vSdV ) ), 0.0, 1.0 );
        float ang = atan( q.z, q.x ), h = q.y;
        // the husk's seams: seven thin dark lines from foot to point, turning a little as they rise
        float seam = smoothstep( 0.0, 0.085, abs( sin( ang * 3.5 + h * 0.45 ) ) );
        // what moves inside: slow bright bands of sap, bent by each other
        float b1 = sin( h * 3.6 + sin( ang * 2.0 + t * 0.22 ) * 1.9 + sin( q.x * 2.3 - t * 0.17 ) * 1.4 );
        float b2 = sin( h * 8.0 - ang * 3.0 + sin( q.z * 3.1 + t * 0.27 ) * 2.1 );
        float fil = pow( 0.5 + 0.5 * b1, 6.0 ) * 0.85 + pow( 0.5 + 0.5 * b2, 10.0 ) * 0.5;
        float pulse = 0.86 + 0.14 * sin( t * 1.15 );
        vec3 c = mix( vec3( 0.13, 0.018, 0.003 ), vec3( 0.85, 0.15, 0.01 ), smoothstep( 0.1, 0.95, fc ) );
        c = mix( c, vec3( 1.5, 0.42, 0.045 ), pow( fc, 7.0 ) * 0.6 * pulse );         // the light inside
        c += vec3( 1.3, 0.36, 0.035 ) * fil * ( 0.15 + 0.85 * fc ) * pulse;
        // A branching seam is darker at the shell, with fine resin
        // lining the pockets. Motion comes from the sap behind the shell.
        float cambium = sin(14.*ang + 2.2*sin(3.*h+5.*ang) + h*8.);
        float fissure = pow(max(0.,cambium),14.) * smoothstep(-.45,.87,cos(7.*ang + h*4.));
        c *= mix(.14,1.,seam) * (.77 - .46*fissure);
        c += vec3(1.46,.8,.29) * smoothstep(.96,1.,sin(ang*7. + h*.9 + .86)) * fil * pulse;
        c *= 0.5 + 0.5 * smoothstep( -1.15, -0.15, h );                              // its foot sits in the cradle's shade
        c += vec3( 0.8, 0.16, 0.012 ) * pow( 1.0 - fc, 3.0 ) * 0.4;                  // the shell is thin at its edge
        outgoingLight = c * 0.4; }   // (the hollow is seen dark-adapted: anything brighter washes out to cream)`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.name = 'heartwood:seed';
  return mesh;
}

let GLOW: THREE.MeshBasicMaterial | null = null;
function glowMaterial(): THREE.MeshBasicMaterial {
  if (GLOW) return GLOW;
  // vertex colour = brightness of the piece (pools dim and rippling, the cradle's heart brightest)
  GLOW = patchMaterial(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.25, 0.022), vertexColors: true }), {
    key: 'heartglow4',
    vertexPars: 'varying vec3 vHgN;', vertexMain: 'vHgN = mat3( modelMatrix ) * normal;', fragmentPars: 'varying vec3 vHgN;',
    fragmentEnd: /* glsl */ `
      { vec3 q = vPhWorld; float pool = step( vColor.g, 0.2 );
        float rip = 0.78 + 0.22 * sin( q.x * 2.3 + uTime * 0.9 + sin( q.z * 1.7 ) ) * sin( q.z * 2.1 - uTime * 0.6 + sin( q.x * 1.3 ) );
        float sw = 0.5 + 0.5 * sin( q.y * 5.0 + sin( q.x * 4.3 + uTime * 0.5 ) * 2.2 + sin( q.z * 4.7 - uTime * 0.37 ) * 2.2 );
        outgoingLight *= mix( ( 0.75 + 0.25 * sin( uTime * 1.6 + q.y * 0.5 + q.x * 0.3 ) ) * ( 0.45 + 0.65 * sw ), rip, pool );
        outgoingLight += vec3( 0.22, 0.08, 0.01 ) * sw * sw * sw * ( 1.0 - pool ) * vColor.g;
        // a lit body, not a disc: it deepens to red-orange where it turns away from the eye
        // (from the drawn normal: taken from the face, every triangle of a sap drop showed as a facet)
        float fc = abs( dot( normalize( vHgN ), normalize( cameraPosition - q ) ) );
        outgoingLight *= mix( vec3( 1.0 ), mix( vec3( 0.42, 0.2, 0.1 ), vec3( 1.15, 1.2, 1.5 ), fc * fc ), 1.0 - pool );
        // and a core: the light is inside it, so the middle of the disc is hottest
        outgoingLight += vec3( 0.9, 0.42, 0.08 ) * pow( fc, 4.0 ) * ( 1.0 - pool ) * vColor.g; }`,
  });
  return GLOW;
}

// ---------------------------------------------------------------------------------------------
// props: root railings, woven boughs, the seal, the cradle, sap lanterns, lifts, motes

class Props {
  readonly wood = new Geo();
  readonly glow: THREE.BufferGeometry[] = [];
  /** meshes with a material of their own (the Heart-Seed) */
  readonly extra: THREE.Object3D[] = [];
  /** brightness of the glow pieces added next */
  bright = 1;
  readonly lamps: Lamp[] = [];
  /** collider ribbons: polylines with a bottom and top offset */
  readonly walls: { pts: P3[]; lo: number; hi: number }[] = [];
  private readonly R = mulberry32(99);

  /** a gnarled root through points, radius r */
  root(pts: P3[], r: number | number[], wobble = 0.12): void {
    const v = pts.map((q, i) => new THREE.Vector3(q[0] + (i && i < pts.length - 1 ? (this.R() - 0.5) * wobble : 0), q[1] + (i && i < pts.length - 1 ? (this.R() - 0.5) * wobble : 0), q[2]));
    const rr = typeof r === 'number' ? pts.map((_, i) => r * (0.85 + 0.3 * this.R()) * (i === pts.length - 1 ? 0.7 : 1)) : r;
    tube(this.wood, v, rr, { segs: 7, uRep: 1, vScale: 0.5, cap: true });
  }
  /** a root that rises from the floor at radius r0 round (x, z) and curls over to meet the others above */
  claw(x: number, z: number, top: number, r0: number, a: number, h: number, girth: number): void {
    const pts: P3[] = [], rr: number[] = [];
    for (let j = 0; j <= 8; j++) {
      const u = j / 8, b = a + u * u * 1.1, r = r0 * (1 - Math.pow(u, 1.6)) + Math.sin(u * Math.PI) * 0.35 + 0.12 * (1 - u);
      pts.push([x + Math.cos(b) * r, top - 0.15 + h * Math.sin(u * Math.PI * 0.5) * (1 - 0.15 * u * u), z + Math.sin(b) * r]);
      rr.push(girth * (1 - 0.75 * u) + 0.04);
    }
    this.root(pts, rr, 0.06);
  }
  /** root railing along a walking-surface polyline (heights = floor); adds a collider ribbon */
  rail(pts: P3[], h = 1.05): void {
    if (pts.length < 2) return;
    const top: P3[] = pts.map((q, i) => [q[0], q[1] + h + Math.sin(i * 1.7) * 0.06, q[2]]);
    this.root(top, 0.13, 0.08);
    let acc = 0;
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) acc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
      if (i === 0 || i === pts.length - 1 || acc > 2.4) {
        acc = 0;
        const q = pts[i];
        this.root([[q[0], q[1] - 0.2, q[2]], [q[0] + (this.R() - 0.5) * 0.15, q[1] + h * 0.5, q[2] + (this.R() - 0.5) * 0.15], [q[0], q[1] + h, q[2]]], [0.16, 0.1, 0.11], 0);
      }
    }
    this.walls.push({ pts, lo: -0.3, hi: h + 0.25 });
  }
  glowMesh(g: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0): void {
    g.scale(sx, sy, sz); if (ry) g.rotateY(ry); g.translate(x, y, z);
    const q = g.index ? g.toNonIndexed() : g;
    q.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(q.getAttribute('position').count * 3).fill(this.bright), 3));
    this.glow.push(q);
  }
  lamp(x: number, y: number, z: number, intensity: number, dist: number, flicker = 0.05, color = 0xffc080, bare = false): void {
    this.lamps.push({ x, y, z, color, intensity, dist, flicker, ...(bare ? { bare: true } : {}) });
  }
  /** a sap drop hanging from a root strand anchored at `top` */
  lantern(top: P3, drop: number, lamp = true): void {
    const [x, y, z] = top, by = y - drop;
    this.root([[x, y + 0.4, z], [x + 0.15, y - drop * 0.5, z - 0.1], [x, by + 0.35, z]], [0.07, 0.05, 0.04], 0);
    // a cage of three root fingers round the drop
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4;
      this.root([[x, by + 0.45, z], [x + Math.cos(a) * 0.32, by, z + Math.sin(a) * 0.32], [x + Math.cos(a) * 0.12, by - 0.42, z + Math.sin(a) * 0.12]], [0.04, 0.035, 0.02], 0);
    }
    this.glowMesh(sapDrop(0.24), x, by, z);
    if (lamp) this.lamp(x, by, z, 9, 15, 0.12);
  }
  /** an amber pool surface (disc slightly under the floor) */
  pool(x: number, y: number, z: number, rx: number, rz: number): void {
    const b = this.bright; this.bright = 0.3;
    this.glowMesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), x, y, z, rx, 1, rz);
    this.bright = b;
    this.lamp(x, y + 0.8, z, 11, 13, 0.04);
  }
  /** sap lift: a glowing column inside a cage of roots */
  lift(q: P3): void {
    const [x, y, z] = q;
    this.pool(x, y + 0.04, z, 1.25, 1.25);
    this.bright = 0.6; this.glowMesh(new THREE.CylinderGeometry(0.16, 0.3, 3.2, 10, 1, true), x, y + 1.6, z); this.bright = 1;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      this.root([[x + Math.cos(a) * 1.5, y - 0.2, z + Math.sin(a) * 1.5], [x + Math.cos(a) * 1.35, y + 1.6, z + Math.sin(a) * 1.35], [x + Math.cos(a + 0.5) * 0.7, y + 3.1, z + Math.sin(a + 0.5) * 0.7], [x, y + 3.7, z]], [0.17, 0.14, 0.1, 0.06], 0.1);
    }
    this.lamp(x, y + 2.2, z, 12, 14, 0.05);
  }
  build(): { wood: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
    const w = this.wood.build();
    const n = w.getAttribute('position').count, a = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { a[i * 2] = M.bark; a[i * 2 + 1] = 1; }
    w.setAttribute('aCave', new THREE.BufferAttribute(a, 2));
    w.deleteAttribute('uv'); w.deleteAttribute('color'); w.deleteAttribute('aWind');
    return { wood: w, glow: mergeFlat(this.glow) };
  }
}

function mergeFlat(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0; for (const g of gs) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { const p = g.getAttribute('position'), q = g.getAttribute('normal'), c = g.getAttribute('color'); pos.set(p.array as Float32Array, o * 3); nor.set(q.array as Float32Array, o * 3); col.set(c.array as Float32Array, o * 3); o += p.count; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

/** railings along the inner edge of every helix segment and landing balcony of a climb */
function climbRails(pr: Props, cl: Climb, skipLand: Record<number, boolean>, fromTh: number[] = []): void {
  cl.segs.forEach((sg, k) => {
    const pts: P3[] = [], r = sg.rIn + 0.4, th0 = fromTh[k] ?? 0;
    for (let th = th0; th <= sg.arc + 1e-6; th += 0.9 / r) pts.push(pol(cl.c, r, th, segY(sg, th)));
    pts.push(pol(cl.c, r, sg.arc, segY(sg, sg.arc)));
    pr.rail(pts);
    // a vein of sap along the ledge's inner lip: from below, the climb reads as a spiral of light
    {
      const lip: THREE.Vector3[] = [];
      for (let th = th0; th <= sg.arc + 1e-6; th += 0.8 / sg.rIn) { const q = pol(cl.c, sg.rIn - 0.03, th, segY(sg, th) - 0.6); lip.push(new THREE.Vector3(q[0], q[1], q[2])); }
      const b = pr.bright; pr.bright = 0.4;
      if (lip.length > 3) pr.glowMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lip), lip.length * 2, 0.07, 5), 0, 0, 0);
      pr.bright = b;
    }
    if (k >= cl.landIn.length || sg.arc < ARC - 1e-6) return;
    // balcony edges: in along 300 deg, round the tip, out along 360 deg (open where a bridge leaves)
    const y = sg.y0 + sg.rise, rin = cl.landIn[k] + 0.45, nIn = (cl.segs[k + 1]?.rIn ?? sg.rIn) + 0.4;
    const a0 = ARC + 0.012, a1 = TAU - 0.012, stop = skipLand[k] ? 4.6 : rin;
    const radial = (th: number, r0: number, r1: number): P3[] => { const q: P3[] = []; const n = Math.max(1, Math.ceil(Math.abs(r1 - r0) / 0.9)); for (let i = 0; i <= n; i++) q.push(pol(cl.c, r0 + ((r1 - r0) * i) / n, th, y)); return q; };
    if (skipLand[k]) { pr.rail(radial(a0, r, stop)); pr.rail(radial(a1, stop, nIn)); return; }
    const arc: P3[] = []; for (let th = a0; th <= a1 + 1e-6; th += 0.8 / rin) arc.push(pol(cl.c, rin, th, y)); arc.push(pol(cl.c, rin, a1, y));
    pr.rail([...radial(a0, r, rin), ...arc.slice(1), ...radial(a1, rin, nIn).slice(1)]);
  });
}

// ---------------------------------------------------------------------------------------------
// build

export interface HeartStats { tris: number; propTris: number; chunks: number; meshMs: number; buildMs: number; workers: number; maxSliceMs: number }
export let heartStats: HeartStats | null = null;

const yieldMain = (): Promise<void> => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });

type HeartPart = 'all' | 'crown' | 'inner';

/** The Heartwood's field (d < 0 air, the hollows; d > 0 the wood round them), built once. */
let FIELD: SdfField | null = null;
const heartField = (): SdfField => FIELD ??= buildScene(P()).build();
/**
 * A body with its feet at (x, y, z) would be in the wood, not in a hollow (its middle, 1 m up, in
 * rock). Asked only inside the Heartpine's bark (heartpine.ts insideBark): the bark is a hollow shell
 * Rapier sees the skin of, and the land and roots inside it read as open ground (the review's Unstuck
 * landed 52 of 189 presses there).
 */
export function heartRock(x: number, y: number, z: number): boolean { return heartField().eval(x, y + 1, z) >= 0; }

export function prepareHeart(part: HeartPart, onProgress?: (f: number) => void) {
  const p = P();
  const scene = buildScene(p);
  const field = FIELD = scene.build();
  const keep=(bottom:number,top:number)=>part==='all'||(part==='crown'?top>p.Fa-1:bottom<=p.Fa-1);
  const meshInput=meshSignature(field,0.5);
  const chunks=packedCave(part==='crown'?'heartCrown':'heartwood',meshInput).then(pack=>pack ? pack.filter(c=>keep(c.origin[1],c.origin[1]+12.5)) :
    meshField(field,{cell:.5,chunk:24,ao:true,heights:keep,onProgress:(d,t)=>onProgress?.(.75*d/Math.max(1,t))}));
  return {p,field,chunks,meshInput};
}

export async function buildHeartwood(physics: Physics, lamps: Lamps, onProgress?: (f: number) => void,
    part: HeartPart = 'all', prepared = prepareHeart(part,onProgress)): Promise<THREE.Group> {
  const t0 = performance.now();
  placeHeartLocs();
  const {p,field} = prepared;
  const lighting=caveLight('heartLight');
  const group = new THREE.Group(); group.name = 'heartwood';
  const inner = new THREE.Group(); inner.name = 'heartwood:inner';
  const crown = new THREE.Group(); crown.name = 'heartwood:crown';
  if (part !== 'crown') group.add(inner);
  if (part !== 'inner') group.add(crown);
  const mat = heartwoodMaterial(), chunks = await prepared.chunks;
  const ms = lastMeshStats;
  // the open crown: drop the carve walls and ceiling that close the sky over the arena
  const ac = p.arena.c, Fa = p.Fa;
  let tris = 0, slice = performance.now();
  for (let ci = 0; ci < chunks.length; ci++) {
    const c = chunks[ci];
    if (c.bounds.max[1] > Fa + 1) openSky(c, ac, Fa, p.arena.rim);
    openHeart(c, p);
    if (!c.indices.length) continue;
    const top = c.bounds.max[1] > Fa - 1;
    if ((top && part === 'inner') || (!top && part === 'crown')) continue;
    const g = chunkGeometry(c);
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = top; mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    (top ? crown : inner).add(mesh);
    physics.addTrimesh(c.positions, c.indices, 'wood', Layer.World);
    tris += c.indices.length / 3;
    if (performance.now() - slice > 8) { onProgress?.(0.75 + 0.15 * (ci / chunks.length)); await yieldMain(); slice = performance.now(); }
  }
  // props
  const pr = new Props(), pc = new Props();
  buildProps(pr, p, pc);
  let propTris = 0;
  for (const [q, into] of [[pr, inner], [pc, crown]] as const) {
    if ((q === pc && part === 'inner') || (q === pr && part === 'crown')) continue;
    const pb = q.build();
    const wood = new THREE.Mesh(pb.wood, mat); wood.castShadow = true; wood.receiveShadow = true;
    const glow = new THREE.Mesh(pb.glow, glowMaterial());
    into.add(wood, glow, ...q.extra);
    for (const w of q.walls) addRibbon(physics, w.pts, w.lo, w.hi);
    lamps.add(q.lamps);
    propTris += (pb.wood.index ? pb.wood.index.count : 0) / 3 + pb.glow.getAttribute('position').count / 3;
  }
  // Sap light baked into the wood: only five lights are live at once, and the hollow was black
  // between them. The cradle and the pools count for more here than their live lights do.
  {
    const cr = p.cradle, lit = [...pr.lamps, ...pc.lamps].map((l) => ({ ...l, intensity: l.intensity * 1.2, dist: l.dist * 1.2 }));
    lit.push({ x: cr[0], y: p.Fc + 2.4, z: cr[2], color: 0xff8a30, intensity: 30, dist: 30, flicker: 0 });
    const input=lightSignature(prepared.meshInput,lit,0.35);
    group.userData.meshInput=prepared.meshInput;
    group.userData.lightInput=input;
    bakeLampLight(group, lit, { restored:restoreLamp(checkedLight(await lighting,input)), wrap: 0.35, solid: (x, y, z) => field.eval(x, y, z) > 0.25 });
  }
  // The realm switch hides the 'heartwood' group outside the tree; the crown is part of the tree's
  // silhouette, so it moves up beside the group as soon as the group is added to the scene.
  if (part === 'crown') return crown;
  group.addEventListener('added', () => { if (group.parent && crown.parent === group) group.parent.add(crown); });
  const motes = buildMotes(field, p);
  inner.add(motes);
  // the inside of the trunk is only drawn when the camera is in it
  const sentinel = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  sentinel.frustumCulled = false; sentinel.renderOrder = -1e9;
  sentinel.onBeforeRender = (_r, _s, cam) => {
    const q = cam.position, [cx, cz] = p.ax(Math.min(Math.max(q.y, p.gy), p.gy + HEART.rimY));
    inner.visible = q.y > p.F0 - 4 && q.y < Fa + 2 && Math.hypot(q.x - cx, q.z - cz) < p.outer(q.y) + 4;
  };
  group.add(sentinel);
  onProgress?.(1);
  heartStats = { tris, propTris, chunks: chunks.length, meshMs: ms.ms, buildMs: performance.now() - t0, workers: ms.workers, maxSliceMs: ms.maxSliceMs };
  (window as unknown as Record<string, unknown>).__heart = { plan: p, field, routes: heartRoutes, doors: HEART_DOORS, stats: heartStats, inner, crown, group, map: heartMap };
  return group;
}

/** remove triangles of the arena's sky carves (outer wall and ceiling) from a chunk, in place */
function openSky(c: CaveChunk, ac: C2, Fa: number, rim: number): void {
  const P3a = c.positions, I = c.indices, keep: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    let x = 0, y = 0, z = 0;
    for (let j = 0; j < 3; j++) { const o = I[t + j] * 3; x += P3a[o]; y += P3a[o + 1]; z += P3a[o + 2]; }
    x /= 3; y /= 3; z /= 3;
    const r = Math.hypot(x - ac[0], z - ac[1]);
    if (y > Fa + 7 && r < rim + 3) continue;
    if (y > Fa + 1.0 && r > rim - 1.1 && r < rim + 3) continue;
    keep.push(I[t], I[t + 1], I[t + 2]);
  }
  if (keep.length !== I.length) c.indices = Uint32Array.from(keep);
}

/** thin vertical trimesh wall along a polyline (railings, the crown rim) */
function addRibbon(physics: Physics, pts: P3[], lo: number, hi: number): void {
  const v = new Float32Array(pts.length * 6), idx: number[] = [];
  pts.forEach((q, i) => { v.set([q[0], q[1] + lo, q[2], q[0], q[1] + hi, q[2]], i * 6); if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } });
  physics.addTrimesh(v, Uint32Array.from(idx), 'wood', Layer.World);
}

function buildProps(pr: Props, p: Plan, pc: Props): void {
  const F0 = p.F0, hc = p.hall.c, sap = p.sap, sc = sap.c, R = mulberry32(7);
  // --- root hall: pools, the great seal, lift, rails up the first ramp
  for (const [r, a] of POOLS) { const q = pol(hc, r, p.doorTh + a * DEG, F0 - 0.14); pr.pool(q[0], q[1], q[2], 2.05, 1.7); }
  {
    const [x, y, z] = p.seal, top = y + 0.32;
    // the seal: a ring of amber set in the dais, five roots knotted over it into a closed knot
    pr.bright = 0.6;
    pr.glowMesh(new THREE.TorusGeometry(1.7, 0.07, 6, 48).rotateX(-Math.PI / 2), x, top + 0.01, z);
    pr.glowMesh(new THREE.TorusGeometry(1.05, 0.05, 6, 40).rotateX(-Math.PI / 2), x, top + 0.01, z);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; pr.glowMesh(new THREE.BoxGeometry(0.06, 0.02, 0.62), x + Math.cos(a) * 1.38, top + 0.01, z + Math.sin(a) * 1.38, 1, 1, 1, -a + Math.PI / 2); }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.3;
      pr.claw(x, z, top, 2.15, a, 2.4, 0.32);
    }
    pr.bright = 1;
    pr.glowMesh(new THREE.SphereGeometry(0.34, 22, 16), x, top + 1.25, z);
    pr.lamp(x, top + 1.3, z, 14, 16, 0.08);
  }
  pr.lift(p.sapAlow);
  climbRails(pr, sap, { 1: true, 3: true }, [26 * DEG]);
  // --- sapway lanterns: on the balconies, mid-turn on the inner edge, and drops in the core
  sap.segs.forEach((sg, k) => {
    for (const a of [150, 40]) { const th = a * DEG; const q = pol(sc, sg.rIn + 0.4, th, segY(sg, th)); pr.root([[q[0], q[1] + 1.0, q[2]], [q[0], q[1] + 2.3, q[2]], pol(sc, sg.rIn - 0.2, th, q[1] + 3.0)], [0.12, 0.09, 0.06], 0.05); pr.lantern(pol(sc, sg.rIn - 0.25, th, q[1] + 3.0), 0.8, a === 150); }
    if (k > 0) pr.lantern(pol(sc, sap.landIn[k - 1] + 1.4, LAND_C + 0.25, sg.y0 - 1.6), 4 + R() * 3);
  });
  // bridges: root rails both sides and great roots slung underneath
  for (const k of [2, 4]) {
    const y = sap.segs[k].y0, a = pol(sc, 3.0, LAND_C, y), b = pol(sc, 9.0, LAND_C - Math.PI, y);
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L;
    for (const s of [-1, 1]) {
      const pts: P3[] = []; for (let i = 0; i <= 10; i++) { const u = i / 10; pts.push([a[0] + dx * u + nx * s * 1.55, y, a[2] + dz * u + nz * s * 1.55]); }
      pr.rail(pts);
      const under: P3[] = []; for (let i = 0; i <= 8; i++) { const u = -0.15 + i * 0.1625; under.push([a[0] + dx * u + nx * s * 0.9, y - 1.0 - Math.sin(Math.min(1, Math.max(0, u)) * Math.PI) * 0.9, a[2] + dz * u + nz * s * 0.9]); }
      pr.root(under, 0.55, 0.2);
    }
    // gallery edge (the far platform's inner chord), open where the bridge lands
    const g = pol(sc, 10.4 - 3.2 + 0.4, LAND_C - Math.PI, y), tn: C2 = [-Math.sin(LAND_C - Math.PI), Math.cos(LAND_C - Math.PI)];
    for (const s of [-1, 1]) { const q: P3[] = []; for (let u = 2.1; u <= 4.0; u += 0.95) q.push([g[0] + tn[0] * u * s, y, g[2] + tn[1] * u * s]); pr.rail(q); }
    pr.lantern(pol(sc, 12.2, LAND_C - Math.PI + 0.3, y + 4.2), 1.4);
  }
  // --- heart chamber: the cradle, rails round the ramp's mouth, lanterns, lift
  const cc = p.chamber.c, Fc = p.Fc;
  {
    const [x, , z] = p.cradle, top = Fc + 0.55;
    pr.extra.push(heartSeed(x, top + 1.3, z, 1.06, 1.12));
    // the husk it stands in: nine bark scales that rise from the dais and grip its foot
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + 0.1, at = (r: number, y: number, da = 0): P3 => [x + Math.cos(a + da) * r, top + y, z + Math.sin(a + da) * r];
      pr.root([at(0.6, 0.0), at(1.02, 0.38, 0.06), at(1.13, 0.86, 0.1), at(0.98, 1.22 + (i % 3) * 0.1, 0.12)], [0.22, 0.19, 0.12, 0.035], 0.03);
    }
    pr.bright = 0.9; pr.glowMesh(new THREE.TorusGeometry(1.9, 0.06, 6, 48).rotateX(-Math.PI / 2), x, top + 0.01, z); pr.bright = 1;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.2;
      pr.claw(x, z, top, 2.05, a, 2.9, 0.34);
    }
    pr.lamp(x, top + 1.3, z, 28, 26, 0.1, 0xff9a48, true);   // no halo: the seed is the light, and a halo hid it
    // root tendrils from the dais out across the floor
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.5, L = 4 + R() * 4; pr.root([[x + Math.cos(a) * 2.0, Fc + 0.2, z + Math.sin(a) * 2.0], [x + Math.cos(a + 0.1) * (2 + L * 0.5), Fc + 0.12, z + Math.sin(a + 0.1) * (2 + L * 0.5)], [x + Math.cos(a + 0.2) * (2 + L), Fc + 0.02, z + Math.sin(a + 0.2) * (2 + L)]], [0.22, 0.16, 0.06], 0.05); }
  }
  {
    const sg = sap.segs[4];
    const th0 = sg.arc * (1 - 5.0 / sg.rise); // where the tunnel's roof breaks the floor
    for (const dr of [-2.55, 2.55]) { const q: P3[] = []; for (let th = th0; th <= sg.arc - 0.06; th += 0.9 / 9) q.push(pol(sc, sg.walk + dr, th, Fc)); pr.rail(q); }
  }
  for (let i = 0; i < 4; i++) { const th = (i / 4) * TAU + 0.6, r = 8; pr.lantern(pol(cc, r, th, Fc + 4 + 14 * Math.sqrt(1 - (r / p.chamber.r) ** 2) - 0.6), 7 + R() * 2); }
  pr.lift(p.sapAhigh);
  pr.lift(p.sapUp);
  // --- upper rings
  const tw = p.tower, A0 = p.A0;
  climbRails(pr, tw, {}, [236 * DEG]);
  tw.segs.forEach((sg, k) => {
    if (k === 0) return;
    const th = 150 * DEG, q = pol(tw.c, sg.rIn + 0.4, th, segY(sg, th));
    pr.root([[q[0], q[1] + 1.0, q[2]], [q[0], q[1] + 2.3, q[2]], pol(tw.c, sg.rIn - 0.2, th, q[1] + 3.0)], [0.12, 0.09, 0.06], 0.05);
    pr.lantern(pol(tw.c, sg.rIn - 0.25, th, q[1] + 3.0), 0.8);
    if (k <= 4) pr.lantern(pol(tw.c, tw.landIn[k - 1] + 1.2, LAND_C + 0.3, sg.y0 - 1.6), 2.5 + R() * 2, false);
  });
  pr.lift(p.sapBlow);
  dressHeart(pr, p);
  pr.lamp(p.crownIn[0], A0 + 2.4, p.crownIn[2], 8, 10, 0.05);
  // --- the crown (its own props, drawn from outside too): woven boughs on the rim, rails along the stair's mouth, knots, lift
  pr = pc;
  const ac = p.arena.c, Fa = p.Fa, rimY = p.gy + HEART.rimY;
  for (let s = 0; s < 4; s++) {
    const pts: P3[] = [], rr: number[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      const r = s === 3 ? 33.0 : 30.6 + Math.sin(a * 11 + s * 2.1) * 1.3;
      const y = s === 3 ? rimY + 0.05 : rimY + 0.45 + Math.sin(a * 11 + s * 2.1 + Math.PI / 2) * 0.45 + s * 0.05;
      pts.push(pol(ac, r, a, y)); rr.push(s === 3 ? 0.95 : 0.55 + 0.2 * Math.sin(a * 5 + s));
    }
    pr.root(pts, rr, 0.15);
  }
  {
    const ring: P3[] = []; for (let i = 0; i <= 72; i++) ring.push(pol(ac, 28.3, (i / 72) * TAU, Fa));
    pr.walls.push({ pts: ring, lo: -0.5, hi: 5.5 });
    const sg = tw.segs[5], th0 = sg.arc * (1 - 4.6 / sg.rise);
    for (const dr of [-2.45, 2.45]) { const q: P3[] = []; for (let th = th0; th <= sg.arc - 0.05; th += 0.9 / 10.5) q.push(pol(tw.c, sg.walk + dr, th, Fa)); pr.rail(q); }
  }
  for (const [r, a, h] of KNOTS) {
    // roots clutch each knot, twisting up out of its sap pool
    const k = pol(ac, r, a * DEG, Fa);
    for (let i = 0; i < 4; i++) {
      const b0 = a * DEG * 3 + (i / 4) * TAU, pts: P3[] = [];
      for (let j = 0; j <= 6; j++) { const u = j / 6, bb = b0 + u * 1.9, rr = 3.0 - u * 1.3 + Math.sin(u * 3.1) * 0.3; pts.push([k[0] + Math.cos(bb) * rr, Fa - 0.1 + u * h * 0.85, k[2] + Math.sin(bb) * rr]); }
      pr.root(pts, [0.42, 0.38, 0.33, 0.28, 0.22, 0.16, 0.08], 0.1);
    }
    pr.lamp(k[0], Fa + 1.2, k[2], 10, 14, 0.1);
  }
  pr.lift(p.sapBhigh);
}

/** amber motes drifting in the hollows: points scattered through the air of the field */
function buildMotes(field: SdfField, p: Plan): THREE.Points {
  const R = mulberry32(5), pos: number[] = [], seed: number[] = [];
  const regions: [C2, number, number, number][] = [[p.hall.c, p.F0 + 1, p.hall.top, 12], [p.sap.c, p.F0 + 20, p.Fc, 12], [p.chamber.c, p.Fc + 0.5, p.Fc + 16, 14], [p.tower.c, p.A0 + 0.5, p.A0 + 50, 15]];
  for (const [c, y0, y1, r] of regions) {
    let n = 0, tries = 0;
    const want = Math.round((y1 - y0) * r * 1.1);
    while (n < want && tries++ < want * 6) {
      const a = R() * TAU, rr = Math.sqrt(R()) * r, y = y0 + R() * (y1 - y0);
      const x = c[0] + Math.cos(a) * rr, z = c[1] + Math.sin(a) * rr;
      if (field.eval(x, y, z) > -0.8) continue;
      pos.push(x, y, z); seed.push(R()); n++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(p.hall.c[0], (p.F0 + p.Fa) / 2, p.hall.c[1]), (p.Fa - p.F0) / 2 + 20);
  const m = patchMaterial(new THREE.PointsMaterial({ color: new THREE.Color(1.5, 0.8, 0.26), size: 0.075, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), {
    key: 'heartmotes',
    vertexPars: 'attribute float aSeed; varying float vMoteA;',
    vertexMain: /* glsl */ `
      { float t = uTime * ( 0.05 + 0.05 * aSeed ) + aSeed * 31.0;
        transformed += vec3( sin( t * 2.3 + aSeed * 9.0 ) * 0.8, mod( t * 2.0, 3.0 ) - 1.5, cos( t * 1.7 + aSeed * 5.0 ) * 0.8 );
        vMoteA = sin( fract( t * 0.66 ) * 3.14159 ); }`,
    fragmentPars: 'varying float vMoteA;',
    fragmentEnd: 'outgoingLight *= vMoteA * ( 1.0 - smoothstep( 0.1, 0.5, length( gl_PointCoord - 0.5 ) ) );',
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  return pts;
}

// ---------------------------------------------------------------------------------------------
// map: a cut-away elevation through the tree, looking north

/** Where a world point falls on the cut-away (in the map layer's +-40 x/z frame). */
export function heartMapProject(x: number, y: number, _z: number): [number, number] {
  const p = P(); const y0 = p.gy - 6, y1 = p.gy + HEART.rimY + 34, k = 900 / (y1 - y0);
  return [((430 + (x - MANA.x) * k) / 1024) * 80 - 40, ((990 - (y - y0) * k) / 1024) * 80 - 40];
}

export function heartMap(): HTMLCanvasElement {
  const p = P(), cv = document.createElement('canvas');
  cv.width = cv.height = 1024;
  const g = cv.getContext('2d')!;
  const y0 = p.gy - 6, y1 = p.gy + HEART.rimY + 34;
  const k = 900 / (y1 - y0), cx = 430;
  const X = (x: number): number => cx + x * k, Y = (y: number): number => 990 - (y - y0) * k;
  // parchment
  const bg = g.createLinearGradient(0, 0, 0, 1024); bg.addColorStop(0, '#1d140d'); bg.addColorStop(1, '#2b1d12');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(255,220,170,${Math.random() * 0.025})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2); }
  // ground line
  g.fillStyle = '#18110b'; g.fillRect(0, Y(p.gy), 1024, 1024 - Y(p.gy));
  g.strokeStyle = 'rgba(160,190,120,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, Y(p.gy)); g.lineTo(1024, Y(p.gy)); g.stroke();
  // the bark: both sides of the outer profile
  g.beginPath();
  const prof: [number, number][] = [];
  for (let y = p.gy - 4; y <= p.gy + HEART.rimY + 0.01; y += 1) prof.push([HEART.outer(y - p.gy) * (y - p.gy < 26 ? 1.12 : 1), y]);
  prof.forEach(([r, y], i) => (i ? g.lineTo(X(r), Y(y)) : g.moveTo(X(r), Y(y))));
  for (let i = prof.length - 1; i >= 0; i--) g.lineTo(X(-prof[i][0]), Y(prof[i][1]));
  g.closePath();
  const bark = g.createLinearGradient(X(-35), 0, X(35), 0); bark.addColorStop(0, '#3a2414'); bark.addColorStop(0.5, '#5a3820'); bark.addColorStop(1, '#3a2414');
  g.fillStyle = bark; g.fill();
  g.strokeStyle = '#8a6040'; g.lineWidth = 3; g.stroke();
  // growth rings in the cut wood
  g.save(); g.clip();
  for (let r = 2; r < 40; r += 1.6) { g.strokeStyle = `rgba(30,15,6,${0.18 + 0.1 * Math.sin(r)})`; g.lineWidth = 1; g.beginPath(); g.moveTo(X(r), Y(p.gy - 4)); g.lineTo(X(r), Y(y1)); g.moveTo(X(-r), Y(p.gy - 4)); g.lineTo(X(-r), Y(y1)); g.stroke(); }
  g.restore();
  // crown limbs (stylised) rising from the rim
  g.strokeStyle = '#4a3320'; g.lineCap = 'round';
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    g.lineWidth = 9 - i * 1.6; g.beginPath(); const ry = p.gy + HEART.rimY;
    g.moveTo(X(s * 32), Y(ry)); g.quadraticCurveTo(X(s * (44 + i * 8)), Y(ry + 4 + i * 5), X(s * (52 + i * 10)), Y(ry + 12 + i * 6)); g.stroke();
    g.fillStyle = 'rgba(70,95,55,0.55)'; g.beginPath(); g.arc(X(s * (52 + i * 10)), Y(ry + 12 + i * 6), 18 + i * 3, 0, TAU); g.fill();
  }
  // hollows: the cut-away interior
  const air = (pts: [number, number][]): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); g.fill(); };
  const airG = g.createLinearGradient(0, Y(y1), 0, Y(y0)); airG.addColorStop(0, '#f2b860'); airG.addColorStop(1, '#c9772e');
  g.fillStyle = airG; g.globalAlpha = 0.92;
  const F0 = p.F0, Fc = p.Fc, A0 = p.A0, Fa = p.Fa;
  air([[-12.2, F0], [12.2, F0], [12.4, F0 + 20], [12.6, F0 + 24], [10.6, F0 + 80], [7, F0 + 83], [-7, F0 + 83], [-10.6, F0 + 80], [-12.6, F0 + 24], [-12.4, F0 + 20]]);
  { const pts: [number, number][] = []; for (let a = 0; a <= 180; a += 10) { const t = a * DEG; pts.push([Math.cos(t) * 14.2, Fc + 4 + Math.sin(t) * 14]); } pts[0][1] = Fc; pts[pts.length - 1][1] = Fc; air(pts); }
  { const pts: [number, number][] = []; for (let y = A0; y <= A0 + 48; y += 4) pts.push([p.tower.wall(y), y]); pts.push([10, A0 + 52], [-10, A0 + 52]); for (let y = A0 + 48; y >= A0; y -= 4) pts.push([-p.tower.wall(y), y]); air(pts); }
  air([[-28, Fa], [28, Fa], [28, Fa + 1.6], [33, Fa + 1.6], [33, Fa + 2.2], [-33, Fa + 2.2], [-33, Fa + 1.6], [-28, Fa + 1.6]]);
  g.globalAlpha = 1;
  // the crown under open sky: a halo of light over the bowl, the knots standing on it
  const halo = g.createRadialGradient(X(0), Y(Fa), 4, X(0), Y(Fa), 34 * k);
  halo.addColorStop(0, 'rgba(255,190,100,0.45)'); halo.addColorStop(1, 'rgba(255,190,100,0)');
  g.fillStyle = halo; g.fillRect(X(-34), Y(Fa + 34), 68 * k, 34 * k);
  g.fillStyle = '#4a2c18';
  for (const [r, a, h] of KNOTS) { const x = r * Math.cos(a * DEG); g.fillRect(X(x) - 0.9 * k, Y(Fa + h), 1.8 * k, h * k); }
  g.globalAlpha = 1;
  // climbs: zig-zag ledges seen side-on
  g.strokeStyle = '#5a3018'; g.lineWidth = 4;
  const zig = (cl: Climb, xs: number): void => { cl.segs.forEach((s, i) => { g.beginPath(); const r = (s.rIn + cl.wall(s.y0 + s.rise)) / 2 * xs; const sgn = i % 2 ? -1 : 1; g.moveTo(X(-r * sgn), Y(Math.max(s.y0, cl === p.tower ? A0 : F0))); g.lineTo(X(r * sgn), Y(s.y0 + s.rise)); g.stroke(); }); };
  zig(p.sap, 0.8); zig(p.tower, 0.8);
  // chamber floor slab, the cradle, the seal, the lifts, the doors
  const dot = (x: number, y: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(X(x), Y(y), r, 0, TAU); g.fill(); };
  dot(3, Fc + 1.4, 9, '#fff1b0'); dot(0, F0 + 1, 8, '#fff1b0');
  g.strokeStyle = '#fff1b0'; g.setLineDash([6, 6]); g.lineWidth = 2;
  g.beginPath(); g.moveTo(X(-10), Y(F0 + 1)); g.lineTo(X(-10), Y(Fc + 1)); g.stroke();
  g.beginPath(); g.moveTo(X(-5), Y(A0 + 1)); g.lineTo(X(-5), Y(Fa + 1)); g.stroke();
  g.setLineDash([]);
  // labels
  const label = (t: string, sub: string, y: number): void => {
    g.strokeStyle = 'rgba(255,225,170,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(18), Y(y)); g.lineTo(700, Y(y)); g.stroke();
    g.fillStyle = '#ffe2b0'; g.font = '600 28px Georgia, serif'; g.fillText(t, 712, Y(y) + 4);
    g.fillStyle = 'rgba(255,226,176,0.7)'; g.font = 'italic 19px Georgia, serif'; g.fillText(sub, 712, Y(y) + 28);
  };
  label('The Crown', `arena of the Hollow King  ·  ${Math.round(Fa)} m`, Fa + 1);
  label('The Upper Rings', `ringed galleries  ·  ${Math.round(A0 + 12.5)} m`, A0 + 12.5);
  label('The Heart Chamber', `the sealed cradle  ·  ${Math.round(Fc)} m`, Fc + 2);
  label('The Sapway', `five turns of ledge  ·  ${Math.round(F0 + 36)} m`, F0 + 45);
  label('The Root Hall', `the great seal  ·  ${Math.round(F0)} m`, F0 + 4);
  g.fillStyle = 'rgba(255,226,176,0.75)'; g.font = 'italic 18px Georgia, serif';
  g.fillText('crown gate', X(10.5), Y(A0) + 5); g.fillText('root door', X(28), Y(p.gy) - 8);
  g.fillText('sap lift', X(-10) - 76, Y((F0 + Fc) / 2)); g.fillText('sap lift', X(-5) - 76, Y((A0 + Fa) / 2));
  g.fillStyle = '#ffe9c4'; g.font = '700 40px Georgia, serif'; g.fillText('The Heartwood', 40, 62);
  g.fillStyle = 'rgba(255,226,176,0.6)'; g.font = 'italic 20px Georgia, serif'; g.fillText('a section through the Heartpine, looking north', 42, 92);
  return cv;
}
