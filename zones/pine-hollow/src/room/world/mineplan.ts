import { carveWays } from '../../ways.ts';
import { groundHeight } from './layout.ts';
import { SdfScene } from './sdf.ts';
import type { V3 } from './sdf.ts';
import { setLoc } from './locs.ts';
import { CART_PATH } from './minerail.ts';
import { PLACE_NAMES } from '../game/data/places.ts';

export type P3 = [number, number, number];

/** cave lattice spacing (metres) */
export const CELL = 1.0;
const M_ROCK = 0, M_MASON = 1, M_ORE = 2, M_CRYS = 3;

// ---- floor heights
export const Y_GATE = -34, Y_MKT = -58, Y_NEST = -66, Y_MOSS = -61, Y_LOW = -84, Y_FDRY = -86, Y_BAT = -78, Y_TARN = -92, Y_GLIM = -104;
export const Y_L1 = -168, Y_L2 = -196, Y_ARENA = -222;
/** top of the Railhead platform */
export const PLAT_Y = Y_MKT + 0.35;
/** the Deep Well: lift shaft with a walkway spiralling down its wall */
export const WELL = { x: 40, z: 55, r: 8.5, rin: 4.4, rout: 9.4, turns: 5.5, walk: 6.8 };
/** the Pump Halls stope: a round pit with one and a quarter turns of ledge */
export const STOPE = { x: 60, z: -6, r: 24, rin: 17.5, rout: 25.5, turns: 1.25, top: -176, walk: 20.5 };
export const TARN = { x: -128, z: 96, island: 10.5, lake: 17, water: Y_TARN - 0.55 };
export const ARENA = { x: 0, z: 0, r: 28 };
export const GLIM = { x: -90, z: -62 };
export const MAW = { x: -48, z: -180 };
export const GATE_PIERS = [-113, -104, -95, -86, -77, -68, -59];
export const FORGE_PIERS: [number, number][] = [[-44, 40], [-16, 40], [-44, 64], [-16, 64]];
export const FDRY_PIERS: [number, number][] = [[2, 103], [34, 103], [2, 129], [34, 129]];

/** Final loc positions, on real floors of this layout. */
export const LOC_POS: Record<string, P3> = {
  gatehall: [112, Y_GATE, -84], market: [64, Y_MKT, -22], cartstation: [92, PLAT_Y, 8],
  forge: [-24, Y_LOW, 52], glimmer: [-84, Y_GLIM, -58], undertarn: [TARN.x, Y_TARN, TARN.z],
  crawlnest: [-38, Y_NEST, -168], batroost: [-156, Y_BAT, -18], foundry: [18, Y_FDRY, 116],
  deeplift: [40, Y_LOW, 43], deep_l1: [28, Y_L1, 46], deep_l2: [STOPE.x, Y_L2, STOPE.z], deep_arena: [0, Y_ARENA, 0],
};

/** Where the player appears when entering from the surface. */
export const MINE_DOORS: { id: string; pos: [number, number, number]; yaw: number }[] = [
  // just inside the great bronze door at the north end of the Gate Hall, facing down the nave
  { id: 'gate_inside', pos: [112, Y_GATE, -116], yaw: Math.PI },
  // at the foot of the rope ladder under the Maw, facing into the Crawl Nest
  { id: 'maw_inside', pos: [-45.5, Y_NEST, -177], yaw: Math.atan2(-(-38 + 45.5), -(-168 + 177)) },
];

/** Vertical shaft of the Deep Lift (platform 3.4 m square), top landing to the First Gallery. */
export const DEEP_LIFT_PATH: [number, number, number][] = [[WELL.x, Y_LOW, WELL.z], [WELL.x, Y_L1, WELL.z]];

export function polyLen(p: P3[]): number { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]); return l; }

// ---------------------------------------------------------------------------------------------
// layout: SDF scene + walkable routes + map shapes, authored together so they cannot disagree

type Kind = 'hall' | 'cave' | 'ore' | 'crystal' | 'shaft' | 'water';
type Shape =
  | { t: 'rect'; x: number; z: number; sx: number; sz: number; yaw: number; y: number; kind: Kind }
  | { t: 'ell'; x: number; z: number; rx: number; rz: number; y: number; kind: Kind }
  | { t: 'path'; pts: P3[]; w: number; kind: Kind };
export interface Route { id: string; pts: P3[] }

/** y linear in horizontal distance along the polyline */
function grade(xz: [number, number][], y0: number, y1: number): P3[] {
  const d = [0];
  for (let i = 1; i < xz.length; i++) d.push(d[i - 1] + Math.hypot(xz[i][0] - xz[i - 1][0], xz[i][1] - xz[i - 1][1]));
  const L = d[d.length - 1] || 1;
  return xz.map((p, i) => [p[0], y0 + ((y1 - y0) * d[i]) / L, p[1]]);
}
/** points along a helix ledge (angles in degrees, decreasing = walking down) */
export function helix(cx: number, cz: number, r: number, y0: number, pitch: number, from: number, to: number, step = 6): P3[] {
  const out: P3[] = [];
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / step));
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n, rad = (a * Math.PI) / 180;
    out.push([cx + Math.cos(rad) * r, y0 + (pitch * a) / 360, cz + Math.sin(rad) * r]);
  }
  return out;
}

class Plan {
  readonly s = new SdfScene();
  readonly routes: Route[] = [];
  readonly shapes: Shape[] = [];
  readonly labels: { name: string; x: number; z: number; size: number; deep: boolean }[] = [];

  room(x: number, fy: number, z: number, sx: number, h: number, sz: number, o: { mat?: number; yaw?: number; round?: number; noise?: number; blend?: number; kind?: Kind | null } = {}): void {
    this.s.room(x, fy + h / 2, z, sx, h, sz, { mat: o.mat ?? M_MASON, yaw: o.yaw, round: o.round ?? 0.3, noise: o.noise ?? 0, blend: o.blend ?? 0.5 });
    if (o.kind !== null) this.shapes.push({ t: 'rect', x, z, sx, sz, yaw: o.yaw ?? 0, y: fy, kind: o.kind ?? (o.mat === M_ORE ? 'ore' : 'hall') });
  }
  cave(x: number, fy: number, z: number, rx: number, ry: number, rz: number, cut: number, o: { mat?: number; noise?: number; kind?: Kind } = {}): void {
    this.s.cavern(x, fy + cut, z, rx, ry, rz, { floor: cut, mat: o.mat ?? M_ROCK, noise: o.noise ?? 1 });
    const sc = Math.sqrt(Math.max(0, 1 - (cut / ry) ** 2));
    this.shapes.push({ t: 'ell', x, z, rx: rx * sc, rz: rz * sc, y: fy, kind: o.kind ?? 'cave' });
  }
  /** flat-floored tunnel through floor points `pts` (also registered as a route when `id` is given) */
  road(id: string | null, pts: P3[], r: number | number[], o: { fl?: number; mat?: number; noise?: number; kind?: Kind; map?: boolean } = {}): void {
    const r0 = typeof r === 'number' ? r : Math.min(...r);
    const fl = o.fl ?? Math.min(1.5, r0 * 0.42);
    this.s.tunnel(pts.map((p) => [p[0], p[1] + fl, p[2]] as V3), r, { floor: fl, mat: o.mat ?? M_ROCK, noise: o.noise ?? 0.8 });
    if (id) this.route(id, pts);
    if (o.map !== false) this.shapes.push({ t: 'path', pts, w: 2 * Math.sqrt(Math.max(1, r0 * r0 - fl * fl)), kind: o.kind ?? (o.mat === M_ORE ? 'ore' : 'cave') });
  }
  route(id: string, pts: P3[]): void {
    const r = this.routes.find((q) => q.id === id);
    if (r) r.pts.push(...pts.map((p) => [...p] as P3)); else this.routes.push({ id, pts: pts.map((p) => [...p] as P3) });
  }
  label(name: string, x: number, z: number, size = 1, deep = false): void { this.labels.push({ name, x, z, size, deep }); }
}

let PLAN: Plan | null = null;
export function plan(): Plan {
  if (PLAN) return PLAN;
  const P = (PLAN = new Plan());
  const s = P.s;
  s.smooth = 1.4;
  s.solidBlend = 0.3;
  s.seed = 23;
  s.displacement = { amp: 1.4, freq: 0.085, octaves: 4, gain: 0.5, lacunarity: 2.07, stretch: 1.6, ridge: 0.55 };
  const pier = (x: number, fy: number, z: number, w: number, h: number): void => { s.box(x, fy + h / 2, z, w, h + 0.4, w, { mat: M_MASON, round: 0.08, blend: 0.15 }); };

  // ===== The Gate Hall: a colonnaded nave with lower aisles, the great door at its north end
  P.room(112, Y_GATE, -86, 16, 18, 72);
  P.room(95.75, Y_GATE, -86, 16.5, 11, 66);
  P.room(128.25, Y_GATE, -86, 16.5, 11, 66);
  for (const z of GATE_PIERS) {
    for (const x of [104, 120]) pier(x, Y_GATE, z, 3.2, 18);
    for (const x of [87.5, 136.5]) pier(x, Y_GATE, z, 2.4, 11);
  }
  P.room(112, Y_GATE, -124, 12, 14, 6, { kind: null });

  // ===== Thanes' Stair down to Lantern Court; the arch to the market; Railhead; the market line
  P.room(112, Y_MKT, -28, 16, 42, 44);
  s.ramp([112, Y_GATE, -50], [112, Y_MKT, -6], 18, { thick: 30, mat: M_MASON });
  P.room(110, Y_MKT, 2, 30, 16, 20);
  P.room(87, Y_MKT, 0, 18, 10, 14);
  P.room(84, Y_MKT, 12, 36, 10, 12);
  P.room(45, Y_MKT, 9, 44, 9, 14);
  P.route('gate', [[112, Y_GATE, -116], [112, Y_GATE, -50], [112, Y_MKT, -6], [110, Y_MKT, 0], [98, Y_MKT, -1], [86, Y_MKT, -1], [64, Y_MKT, -22]]);
  P.route('station', [[86, Y_MKT, -1], [92, Y_MKT, 4], [92, PLAT_Y, 8], [97, PLAT_Y, 8]]);

  // ===== The Market Hall: a great natural cavern with a masonry terrace on its north wall
  P.cave(58, Y_MKT, -22, 40, 24, 34, 12);
  s.box(58, Y_MKT + 3, -46.5, 40, 6, 13, { mat: M_MASON, round: 0.15 });
  for (const x of [46, 70]) s.ramp([x, Y_MKT, -29], [x, Y_MKT + 6, -40.2], 5, { thick: 8, mat: M_MASON });
  s.pillar(34, -8, Y_MKT - 2, Y_MKT + 40, 4.6, 3, { noise: 1 });
  s.pillar(84, -38, Y_MKT - 2, Y_MKT + 40, 4.2, 2.8, { noise: 1 });
  P.route('terrace', [[64, Y_MKT, -22], [70, Y_MKT, -27], [70, Y_MKT, -29], [70, Y_MKT + 6, -40.2], [70, Y_MKT + 6, -45], [50, Y_MKT + 6, -45], [46, Y_MKT + 6, -41], [46, Y_MKT + 6, -40.2], [46, Y_MKT, -29]]);
  P.route('thane', [[64, Y_MKT, -22], [52, Y_MKT, -22], [39, Y_MKT, -22], [37.6, Y_MKT, -22], [36.8, Y_MKT + 0.35, -22], [36.4, Y_MKT + 0.35, -22], [35.6, Y_MKT + 0.7, -22], [35.2, Y_MKT + 0.7, -22], [34.4, Y_MKT + 1.05, -22], [33.2, Y_MKT + 1.05, -22]]);

  // ===== The Switchback: two flights down a tall stairwell to the under-works
  P.room(49, Y_MKT, 18, 8, 8, 8, { kind: null });
  P.room(33, Y_LOW, 30, 38, 32, 20);
  s.box(48.5, Y_MKT - 15, 25, 7.2, 30, 10.4, { mat: M_MASON, round: 0.1 });
  s.ramp([45, Y_MKT, 25], [21, Y_MKT - 13, 25], 10.4, { thick: 30, mat: M_MASON });
  s.box(17.5, Y_MKT - 23, 30, 7.2, 20, 20.4, { mat: M_MASON, round: 0.1 });
  s.ramp([21, Y_MKT - 13, 35], [45, Y_LOW, 35], 10.4, { thick: 30, mat: M_MASON });
  P.route('descent', [[64, Y_MKT, -22], [54, Y_MKT, -6], [49, Y_MKT, 6], [49, Y_MKT, 21], [45, Y_MKT, 25], [21, Y_MKT - 13, 25], [17.5, Y_MKT - 13, 30], [21, Y_MKT - 13, 35], [45, Y_LOW, 35], [48, Y_LOW, 39], [40, Y_LOW, 43]]);

  // ===== Deep Lift Head over the Deep Well
  P.room(40, Y_LOW, 51, 26, 14, 24);
  s.shaft(WELL.x, WELL.z, Y_L1, Y_LOW + 1, WELL.r, { mat: M_ORE, noise: 0.45 });
  const wellPitch = (Y_LOW - Y_L1) / WELL.turns;
  s.spiral(WELL.x, WELL.z, Y_L1, Y_LOW, WELL.rin, WELL.rout, WELL.turns, { thick: 2.2, mat: M_MASON });
  P.shapes.push({ t: 'ell', x: WELL.x, z: WELL.z, rx: WELL.r, rz: WELL.r, y: Y_LOW - 0.5, kind: 'shaft' });
  // (lane N: by 31.6, 55.3 to the stair's head, not over the well's lip)
  P.route('well', [[40, Y_LOW, 43], [30, Y_LOW, 47], [29.2, Y_LOW, 52], [30, Y_LOW, 54], [31.6, Y_LOW, 55.3], ...helix(WELL.x, WELL.z, WELL.walk, Y_L1, wellPitch, WELL.turns * 360 - 2, 6), [43, Y_L1, 51], [36, Y_L1, 47], [28, Y_L1, 46]]);

  // ===== The under-works: hall corridor, the Great Forge, the Foundry
  P.room(10, Y_LOW, 48, 36, 8, 8);
  P.room(-30, Y_LOW, 52, 44, 24, 36);
  for (const [x, z] of FORGE_PIERS) pier(x, Y_LOW, z, 3.6, 24);
  P.route('lower', [[40, Y_LOW, 43], [30, Y_LOW, 47], [-6, Y_LOW, 48], [-24, Y_LOW, 52]]);
  P.route('foundry', [[14, Y_LOW, 47]]);
  P.road('foundry', [[14, Y_LOW, 49], [14, Y_LOW, 64], [16, Y_FDRY, 80], [18, Y_FDRY, 97]], 3.9, { fl: 1.6, mat: M_ORE, noise: 0.35 });
  P.room(18, Y_FDRY, 116, 48, 18, 46);
  for (const [x, z] of FDRY_PIERS) pier(x, Y_FDRY, z, 3.2, 18);
  P.route('foundry', [[18, Y_FDRY, 116]]);

  // ===== The lost deep mine. The First Gallery: a sorting chamber with timbered galleries
  const orep = { mat: M_ORE, noise: 0.35, round: 0.5 };
  P.room(27, Y_L1, 44, 22, 8, 16, orep);
  P.room(19, Y_L1, 55, 30, 5.5, 6, orep);
  P.room(24, Y_L1, 30.5, 6, 5.5, 13, orep);
  P.room(35, Y_L1, 27, 26, 5.5, 6, orep);
  P.room(8, Y_L1, 40, 16, 5.5, 6, orep);
  // ...down to the Pump Halls, a round stope with a ledge spiralling to its floor
  P.route('deep2', [[28, Y_L1, 46], [24, Y_L1, 38], [24, Y_L1, 27.5], [44, Y_L1, 27]]);
  P.road('deep2', [...grade([[46, 27], [54, 30], [61, 24], [60.6, 20.5]], Y_L1, STOPE.top), [60, STOPE.top, 15.5]], 3.2, { fl: 1.3, mat: M_ORE, noise: 0.5 });
  s.shaft(STOPE.x, STOPE.z, Y_L2, -160, STOPE.r, { mat: M_ORE, noise: 0.7 });
  s.cavern(STOPE.x, -160, STOPE.z, STOPE.r, 10, STOPE.r, { mat: M_ORE, noise: 0.8 });
  const stopePitch = (STOPE.top - Y_L2) / STOPE.turns;
  s.spiral(STOPE.x, STOPE.z, Y_L2, STOPE.top, STOPE.rin, STOPE.rout, STOPE.turns, { thick: 2.2, mat: M_ORE });
  P.shapes.push({ t: 'ell', x: STOPE.x, z: STOPE.z, rx: STOPE.r, rz: STOPE.r, y: Y_L2, kind: 'ore' });
  P.route('deep2', [...helix(STOPE.x, STOPE.z, STOPE.walk, Y_L2, stopePitch, STOPE.turns * 360 - 3, 0), [70, Y_L2, -6], [STOPE.x, Y_L2, STOPE.z]]);
  // ...and around, down to the Engine Hall
  {
    const arc: [number, number][] = [[38, -6]];
    for (const a of [12, 34, 56, 78, 98, 112]) arc.push([Math.cos((a * Math.PI) / 180) * 37.5, Math.sin((a * Math.PI) / 180) * 37.5]);
    arc.push([-10.5, 27.5]);
    const pts = grade(arc, Y_L2, Y_ARENA);
    P.route('arena', [[STOPE.x, Y_L2, STOPE.z]]);
    P.road('arena', pts, 3.4, { fl: 1.4, mat: M_ORE, noise: 0.6 });
    P.route('arena', [[-3, Y_ARENA, 16], [0, Y_ARENA, 0]]);
  }
  s.shaft(ARENA.x, ARENA.z, Y_ARENA, -199, ARENA.r, { mat: M_MASON, noise: 0 });
  s.cavern(ARENA.x, -199, ARENA.z, ARENA.r, 13, ARENA.r, { mat: M_ROCK, noise: 0.8 });
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; pier(Math.cos(a) * 17, Y_ARENA, Math.sin(a) * 17, 3.4, 30); }
  P.shapes.push({ t: 'ell', x: ARENA.x, z: ARENA.z, rx: ARENA.r, rz: ARENA.r, y: Y_ARENA, kind: 'hall' });

  // ===== Natural caves. The Rootway north-west to Mossdeep and the Crawl Nest
  P.route('crawl', [[64, Y_MKT, -22], [52, Y_MKT, -22], [36, Y_MKT, -29]]);
  P.road('crawl', grade([[38, -40], [30, -56], [21, -74], [13, -92], [6, -104]], Y_MKT, Y_MOSS), 3.6, { fl: 1.5 });
  P.cave(6, Y_MOSS, -108, 16, 10, 14, 6);
  P.road('crawl', grade([[4, -112], [-2, -126], [-8, -144], [-14, -162], [-18, -176]], Y_MOSS, Y_NEST), [3.1, 2.7, 2.6, 2.9, 3.3], { fl: 1.25 });
  P.route('crawl', [[-38, Y_NEST, -168]]);
  P.cave(-38, Y_NEST, -168, 18, 7, 15, 5);
  P.cave(-62, Y_NEST, -157, 13, 6.5, 11, 4.5);
  P.road(null, [[-18, Y_NEST, -178], [-28, Y_NEST, -172.5], [-36, Y_NEST, -169]], 3.4, { fl: 1.5, map: false });
  P.road(null, [[-40, Y_NEST, -167], [-50, Y_NEST, -162.5], [-60, Y_NEST, -158]], 3.4, { fl: 1.5, map: false });
  P.cave(-18, Y_NEST, -180, 13, 6.5, 11, 4.5);
  P.cave(MAW.x, Y_NEST, MAW.z - 2, 10, 8, 9, 5.5);
  s.shaft(MAW.x, MAW.z, Y_NEST + 7, groundHeight(MAW.x, MAW.z) - 2.5, 4.2, { noise: 1 });
  P.route('maw', [[-45.5, Y_NEST, -177], [-38, Y_NEST, -168]]);

  // ===== Glimmerdeep, the crystal cavern (the cart's destination)
  P.cave(GLIM.x, Y_GLIM, GLIM.z, 36, 22, 34, 14, { mat: M_CRYS, kind: 'crystal' });
  P.route('glimmer', [[-38, Y_NEST, -168], [-58, Y_NEST, -160]]);
  P.road('glimmer', grade([[-62, -152], [-74, -138], [-71, -123], [-81, -111], [-86, -102], [-88, -95]], Y_NEST, -88), 3.3, { fl: 1.4 });
  s.ramp([-88, -88, -97], [-111, -96, -85], 6, { thick: 26, mat: M_ROCK, noise: 0.15 });
  s.box(-112.5, -106, -84.5, 7, 20, 7, { mat: M_ROCK, noise: 0.15, round: 0.4 });
  s.ramp([-113, -96, -82], [-114, Y_GLIM, -66], 6, { thick: 22, mat: M_ROCK, noise: 0.15 });
  P.route('glimmer', [[-111, -96, -85], [-113, -96, -82], [-114, Y_GLIM, -66], [-100, Y_GLIM, -60], [-84, Y_GLIM, -58]]);
  // the Long Drop: the chasm the line crosses on its trestle
  s.cavern(-30, -88, -20, 22, 34, 20, { noise: 1 });
  P.shapes.push({ t: 'ell', x: -30, z: -20, rx: 20, rz: 18, y: -122, kind: 'shaft' });

  // ===== Dripwing Roost: a tall chimney cavern
  P.route('batroost', [[-84, Y_GLIM, -58], [-114, Y_GLIM, -58]]);
  P.road('batroost', [[-116, Y_GLIM, -57.5], ...grade([[-120, -56.5], [-128, -54], [-140, -60], [-150, -50], [-148, -36], [-140, -26], [-148, -17]], Y_GLIM, Y_BAT)], 3.4, { fl: 1.4 });
  P.cave(-158, Y_BAT, -16, 26, 14, 24, 10);
  P.cave(-138, Y_BAT, -2, 12, 9, 11, 7);
  s.cone(-160, -18, Y_BAT + 6, -16, 12, 5, { noise: 1 });
  for (const [y, a, b] of [[-58, 7, 12.5], [-44, 6, 11], [-31, 5, 9]]) s.ring(-160, y, -18, a, b, 2.2, { noise: 0.6 });
  P.route('batroost', [[-156, Y_BAT, -18]]);

  // ===== The Undertarn: a black lake ringing a masonry island with two causeways
  P.route('undertarn', [[-156, Y_BAT, -18], [-154, Y_BAT, -2]]);
  P.road('undertarn', grade([[-154, -2], [-152, 14], [-148, 30], [-140, 46], [-134, 60], [-130, 74]], Y_BAT, Y_TARN), 3.4, { fl: 1.4 });
  P.cave(TARN.x, Y_TARN, TARN.z, 34, 16, 32, 10);
  s.shaft(TARN.x, TARN.z, Y_TARN - 6, Y_TARN + 0.4, TARN.lake, { noise: 0.35 });
  s.pillar(TARN.x, TARN.z, Y_TARN - 7, Y_TARN, TARN.island, TARN.island, { noise: 0, mat: M_MASON });
  for (const a of [(-3 * Math.PI) / 4, -Math.PI / 4]) s.box(TARN.x + Math.cos(a) * 14.5, Y_TARN - 4, TARN.z + Math.sin(a) * 14.5, 10.5, 8, 4.4, { yaw: a, mat: M_MASON, round: 0.1 });
  P.shapes.push({ t: 'ell', x: TARN.x, z: TARN.z, rx: TARN.lake, rz: TARN.lake, y: Y_TARN, kind: 'water' });
  P.shapes.push({ t: 'ell', x: TARN.x, z: TARN.z, rx: TARN.island, rz: TARN.island, y: Y_TARN + 0.1, kind: 'hall' });
  const cw = (a: number, r: number): P3 => [TARN.x + Math.cos(a) * r, Y_TARN, TARN.z + Math.sin(a) * r];
  P.route('undertarn', [[-140.5, Y_TARN, 80.5], cw((-3 * Math.PI) / 4, 19.5), cw((-3 * Math.PI) / 4, 8), [TARN.x, Y_TARN, TARN.z]]);
  P.route('forge_w', [[TARN.x, Y_TARN, TARN.z], cw(-Math.PI / 4, 8), cw(-Math.PI / 4, 19.5)]);
  P.road('forge_w', grade([[-110, 80], [-96, 78], [-84, 76], [-72, 70], [-62, 63], [-52, 57]], Y_TARN, Y_LOW), 3.6, { fl: 1.5 });
  P.route('forge_w', [[-24, Y_LOW, 52]]);

  // ===== the Glimmerdeep Line's tunnel (only adds air where the line runs through rock)
  {
    const tun: V3[] = [];
    for (let i = 0; i < CART_PATH.length; i += 3) { const p = CART_PATH[i]; if (p[0] < 30) tun.push([p[0], p[1] - 0.65 + 1.7, p[2]]); }
    tun.push([CART_PATH[CART_PATH.length - 1][0], CART_PATH[CART_PATH.length - 1][1] + 1.05, CART_PATH[CART_PATH.length - 1][2]]);
    s.tunnel(tun, 2.9, { floor: 1.7, noise: 0.5 });
    P.shapes.push({ t: 'path', pts: CART_PATH.filter((p) => p[0] < 30), w: 4, kind: 'cave' });
  }

  // ===== Ours: the open ways in from the surface
  P.routes.push(...carveWays(s));

  // ---- map labels
  const nm = (id: string, fallback: string): string => (PLACE_NAMES as Record<string, string>)[id] ?? fallback;
  P.label(nm('gatehall', 'The Gate Hall'), 112, -88, 1.2);
  P.label('Thanes\' Stair', 112, -28, 0.8);
  P.label('Lantern Court', 110, 4, 0.8);
  P.label(nm('market', 'The Market Hall'), 60, -24, 1.3);
  P.label(nm('cartstation', 'Railhead'), 84, 17, 0.85);
  P.label('The Switchback', 33, 30, 0.8);
  P.label(nm('deeplift', 'Deep Lift Head'), 44, 66, 0.85);
  P.label(nm('forge', 'The Great Forge'), -30, 54, 1.1);
  P.label(nm('foundry', 'The Foundry'), 18, 118, 1.1);
  P.label('Mossdeep', 6, -110, 0.8);
  P.label(nm('crawlnest', 'The Crawl Nest'), -40, -170, 1.0);
  P.label('The Maw', -50, -190, 0.75);
  P.label(nm('glimmer', 'Glimmerdeep'), -90, -64, 1.2);
  P.label('The Long Drop', -30, -22, 0.8);
  P.label(nm('batroost', 'Dripwing Roost'), -158, -18, 1.0);
  P.label(nm('undertarn', 'The Undertarn'), -128, 124, 1.1);
  P.label(nm('deep_l1', 'The First Gallery'), 18, 34, 0.8, true);
  P.label(nm('deep_l2', 'The Pump Halls'), 66, 8, 0.9, true);
  P.label(nm('deep_arena', 'The Taproot Engine'), 0, 2, 0.9, true);
  return P;
}

// ---------------------------------------------------------------------------------------------
// public API

/** Move the mine locs onto real floors of this layout (idempotent, cheap, no physics). */
export function placeMineLocs(): void {
  for (const id in LOC_POS) { const p = LOC_POS[id]; setLoc(id, p[0], p[1], p[2]); }
}

/** Walkable centre-lines connecting every place (floor height). */
export function mineRoutes(): { id: string; pts: [number, number, number][] }[] {
  return plan().routes.map((r) => ({ id: r.id, pts: r.pts.map((p) => [...p] as [number, number, number]) }));
}

let MAP: HTMLCanvasElement | null = null, PLAIN: HTMLCanvasElement | null = null;
/** The same map without its place names, for the minimap. */
export const minesPlainMap = (): HTMLCanvasElement => (minesMap(), PLAIN!);
/** 1024 x 1024 painted top-down map of the whole realm (world -250..250, north = -z up). */
export function minesMap(): HTMLCanvasElement {
  if (MAP) return MAP;
  const P = plan();
  const S = 1024, k = S / 500;
  const c = (MAP = document.createElement('canvas'));
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const X = (x: number): number => (x + 250) * k, Z = (z: number): number => (z + 250) * k;
  // rock: dark umber with grain
  ctx.fillStyle = '#26231d'; ctx.fillRect(0, 0, S, S);
  const rnd = rng(77);
  for (let i = 0; i < 9000; i++) { const l = 22 + rnd() * 26; ctx.fillStyle = `rgba(${l + 14},${l + 10},${l},${0.25 + rnd() * 0.3})`; ctx.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 2); }
  const depthK = (y: number): number => Math.max(0, Math.min(1, (-30 - y) / 200));
  const base: Record<Kind, [number, number, number]> = { hall: [168, 156, 132], cave: [128, 116, 96], ore: [140, 112, 84], crystal: [110, 150, 160], shaft: [44, 40, 36], water: [52, 82, 96] };
  const col = (kind: Kind, y: number, dark = 0): string => {
    const [r, g, b] = base[kind]; const f = (1 - 0.45 * depthK(y)) * (1 - dark);
    return `rgb(${(r * f) | 0},${(g * f) | 0},${(b * f) | 0})`;
  };
  const shapeY = (sh: Shape): number => (sh.t === 'path' ? sh.pts.reduce((a, p) => Math.max(a, p[1]), -999) : sh.y);
  const order = [...P.shapes].sort((a, b) => shapeY(a) - shapeY(b));
  const draw = (sh: Shape, grow: number): void => {
    ctx.beginPath();
    if (sh.t === 'rect') {
      ctx.save(); ctx.translate(X(sh.x), Z(sh.z)); ctx.rotate(sh.yaw);
      ctx.rect((-sh.sx / 2) * k - grow, (-sh.sz / 2) * k - grow, sh.sx * k + grow * 2, sh.sz * k + grow * 2); ctx.restore(); ctx.fill();
    } else if (sh.t === 'ell') {
      ctx.ellipse(X(sh.x), Z(sh.z), sh.rx * k + grow, sh.rz * k + grow, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.lineWidth = sh.w * k + grow * 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      sh.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Z(p[2])) : ctx.moveTo(X(p[0]), Z(p[2])))); ctx.stroke();
    }
  };
  for (const sh of order) {
    ctx.fillStyle = ctx.strokeStyle = 'rgba(12,10,8,0.85)'; draw(sh, 2.2);
    ctx.fillStyle = ctx.strokeStyle = col(sh.kind, shapeY(sh)); draw(sh, 0);
  }
  // the lost deep mine lies under everything: show its outline dashed over the levels above
  ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(214,190,150,0.6)'; ctx.lineWidth = 1.3;
  for (const sh of P.shapes) {
    if (shapeY(sh) > -150) continue;
    ctx.beginPath();
    if (sh.t === 'rect') { ctx.save(); ctx.translate(X(sh.x), Z(sh.z)); ctx.rotate(sh.yaw); ctx.strokeRect((-sh.sx / 2) * k, (-sh.sz / 2) * k, sh.sx * k, sh.sz * k); ctx.restore(); }
    else if (sh.t === 'ell') { ctx.ellipse(X(sh.x), Z(sh.z), sh.rx * k, sh.rz * k, 0, 0, Math.PI * 2); ctx.stroke(); }
    else { sh.pts.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Z(p[2])) : ctx.moveTo(X(p[0]), Z(p[2])))); ctx.stroke(); }
  }
  ctx.setLineDash([]);
  // masonry joints on the halls
  ctx.strokeStyle = 'rgba(60,52,40,0.25)'; ctx.lineWidth = 1;
  for (const sh of P.shapes) if (sh.t === 'rect' && sh.kind === 'hall') { ctx.save(); ctx.translate(X(sh.x), Z(sh.z)); ctx.rotate(sh.yaw); for (let x = -sh.sx / 2 + 3; x < sh.sx / 2; x += 3) { ctx.beginPath(); ctx.moveTo(x * k, (-sh.sz / 2) * k); ctx.lineTo(x * k, (sh.sz / 2) * k); ctx.stroke(); } ctx.restore(); }
  // piers
  ctx.fillStyle = 'rgba(40,34,26,0.9)';
  for (const z of GATE_PIERS) for (const x of [104, 120]) ctx.fillRect(X(x) - 3, Z(z) - 3, 6, 6);
  for (const [x, z] of [...FORGE_PIERS, ...FDRY_PIERS]) ctx.fillRect(X(x) - 3, Z(z) - 3, 6, 6);
  // the line
  ctx.strokeStyle = 'rgba(30,24,18,0.95)'; ctx.lineWidth = 3.2; ctx.setLineDash([]);
  ctx.beginPath(); CART_PATH.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Z(p[2])) : ctx.moveTo(X(p[0]), Z(p[2])))); ctx.stroke();
  ctx.strokeStyle = 'rgba(196,150,90,0.9)'; ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
  ctx.beginPath(); CART_PATH.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Z(p[2])) : ctx.moveTo(X(p[0]), Z(p[2])))); ctx.stroke(); ctx.setLineDash([]);
  // lift shaft and the maw
  for (const [x, z, r] of [[WELL.x, WELL.z, 2.2], [MAW.x, MAW.z, 4]]) { ctx.fillStyle = 'rgba(8,7,6,0.95)'; ctx.beginPath(); ctx.arc(X(x), Z(z), r * k, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#c4965a'; ctx.lineWidth = 1.2; ctx.stroke(); }
  // crystals and lake glints
  ctx.fillStyle = 'rgba(140,230,240,0.55)';
  for (let i = 0; i < 70; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 24; ctx.fillRect(X(GLIM.x + Math.cos(a) * r * 1.05), Z(GLIM.z + Math.sin(a) * r), 2, 2); }
  // names (the minimap takes the map as it is here, without them: they piled up at its size)
  PLAIN = document.createElement('canvas'); PLAIN.width = PLAIN.height = S; PLAIN.getContext('2d')!.drawImage(c, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const placed: number[][] = [];
  for (const l of P.labels) {
    ctx.font = `${l.deep ? 'italic ' : ''}600 ${Math.round(13 * l.size)}px Georgia, 'Times New Roman', serif`;
    // halls stacked over one another share a spot on the plan: step a name clear of those already set
    const px = Math.round(13 * l.size), w = ctx.measureText(l.name).width + 8, lx = X(l.x); let ly = Z(l.z);
    const hit = (y: number): boolean => placed.some((b) => Math.abs(b[0] - lx) < (b[2] + w) / 2 && Math.abs(b[1] - y) < (b[3] + px) / 2 + 2);
    for (let n = 1; n < 8 && hit(ly); n++) ly = Z(l.z) + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * (px + 4);
    placed.push([lx, ly, w, px]);
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(14,12,10,0.85)'; ctx.strokeText(l.name, lx, ly);
    ctx.fillStyle = l.deep ? '#cbb48a' : '#eadcbc'; ctx.fillText(l.name, lx, ly);
  }
  ctx.font = `italic 600 22px Georgia, serif`; ctx.fillStyle = 'rgba(234,220,188,0.75)'; ctx.fillText('Brakkenhold', X(60), Z(-150));
  return c;
}

export function rng(seed: number): () => number { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
