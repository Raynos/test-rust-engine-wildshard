// Silverbough: the elven realm in the crowns of the inner giants and around the Heartpine.
// Ring decks of silver wood wrap the nine inner giants (one to three tiers joined by spiral stairs
// round a carved trunk sleeve), long suspension bridges with real sag join them into a ring and to
// the Heartpine, where a crescent plaza hangs under the great south bough and a flying stair climbs
// round the colossal trunk to the Crown Gate. Everything walkable is built from box colliders.
import * as THREE from 'three';
import type { Physics } from '../../cuts/types.ts';
import { mulberry32 } from '../core/noise.ts';
import { Kit } from './kit.ts';
import type { MatId } from './kit.ts';
import type { Lamps } from './lamps.ts';
import { trees, Species, groundHeight, poi, MANA, GIANTS, WORLD_HALF } from './layout.ts';
import { HEART, HEART_CLEAR } from './heartpine.ts';
import { GIANT_CLEAR } from './treegen.ts';
import { climbPath } from './crownstair.ts';
import { setLoc } from './locs.ts';
import { baseMap } from '../../cuts/mapview.ts';
import { PLACE_NAMES } from '../game/data/places.ts';

type V3 = [number, number, number];
interface CanopyRoute { id: string; pts: V3[]; trunk?: { x: number; z: number; radius: number } }
const TAU = Math.PI * 2;
const S = Math.sin, C = Math.cos;
const polar = (cx: number, cz: number, a: number, r: number, y: number): V3 => [cx + S(a) * r, y, cz + C(a) * r];
const wrap = (a: number): number => { a %= TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ------------------------------------------------------------------------------------------------
// Heartpine frame
const GYM = (): number => groundHeight(MANA.x, MANA.z);
/** smooth trunk radius of the Heartpine at world height y */
const heartR = (y: number): number => HEART.radius(y - GYM());
/** visual trunk centre of the Heartpine at world height y (the tube wanders a little) */
function heartC(y: number): [number, number] { const r = y - GYM(); return [MANA.x + S(r * 0.02) * 2.2 * (r / 240), MANA.z + C(r * 0.017) * 2.2 * (r / 240)]; }

/** The crescent plaza under the great south bough. */
const PLAZA = { y: 130.5, a0: -1.15, a1: 1.05, R: (a: number): number => 22 + 10 * C(a * 1.45) };
/** The Crown Gate terrace and its door. */
const CREST = { y: 166, a0: 0.05, a1: 1.3, R: 17, door: 0.44 };
// Foliage pockets in the Heartpine crown for the plaza, the flying stair, the gate terrace and the
// south bridge. Filled at import so they exist before the Heartpine is built.
(() => {
  const cap = (a: V3, b: V3, r: number): void => { HEART_CLEAR.push({ a, b, r }); };
  for (let i = 0; i < 6; i++) {
    const a0 = lerp(PLAZA.a0, PLAZA.a1, i / 6), a1 = lerp(PLAZA.a0, PLAZA.a1, (i + 1) / 6);
    const r0 = Math.min(PLAZA.R(a0), PLAZA.R(a1)) * 0.6 + 6;
    cap(polar(0, 0, a0, r0, PLAZA.y - 1), polar(0, 0, a1, r0, PLAZA.y - 1), 6 + (PLAZA.R(a0) + PLAZA.R(a1)) * 0.12);
  }
  const w = climbPath();
  for (let i = 0; i + 6 < w.length; i += 6) cap([w[i][0], w[i][1] + 1.2, w[i][2]], [w[i + 6][0], w[i + 6][1] + 1.2, w[i + 6][2]], 3.2);
  cap(polar(0, 0, CREST.a0, 12.5, CREST.y + 1), polar(0, 0, CREST.a1, 12.5, CREST.y + 1), 4.5);
  const g0 = GIANTS[0];
  cap(polar(0, 0, -0.06, 30, PLAZA.y), [g0.x, 133, g0.z - 14], 3.5);
})();

// ------------------------------------------------------------------------------------------------
// Giants: where the real trunk is (the models lean), and how big the carved sleeve must be.
interface Giant { i: number; x: number; z: number; y0: number; sc: number; rs: number; c: number; s: number; lx: number; lz: number; col: number }
function loadGiants(): Giant[] {
  return trees().filter((t) => t.sp === Species.Giant).slice(0, 9).map((t, i) => {
    const r = mulberry32([11, 23, 37][t.variant % 3]); const lx = (r() - 0.5) * 9, lz = (r() - 0.5) * 9;
    return { i, x: t.x, z: t.z, y0: t.y, sc: t.s / 165, rs: t.r / 4.6, c: C(t.rot), s: S(t.rot), lx, lz, col: t.r * 0.92 };
  });
}
/** visual trunk centre x, z and radius of a giant at world height y */
function trunkAt(g: Giant, y: number): V3 {
  const t = Math.max(0, (y - g.y0) / g.sc / 165);
  const mx = g.lx * t * t * g.rs, mz = g.lz * t * t * g.rs;
  return [g.x + mx * g.c + mz * g.s, g.z - mx * g.s + mz * g.c, 4.6 * (1 - 0.8 * Math.pow(Math.min(1, t), 1.15)) * g.rs];
}

// ------------------------------------------------------------------------------------------------
// The plan: pure geometry, no physics, cached.
interface Gap { a: number; hw: number }
interface Deck {
  id: string; g: number; cx: number; cz: number; y: number; rIn: number; rOut: number; n: number; rot: number; kit: string;
  gaps: Gap[]; notch: [number, number] | null; notchR: number; base: boolean; top: boolean; rc: number;
  /** angular intervals of the inner band taken by stairs (keep props out) */ busy: [number, number][];
}
interface BridgeDef { id: string; a: V3; b: V3; ra: V3; rb: V3; kit: string; warm: boolean }
interface StairDef { id: string; g: number; cx: number; cz: number; rIn: number; rOut: number; a0: number; a1: number; y0: number; y1: number; kit: string }
interface ZipDef { id: string; pts: V3[]; launch: { d: string; a: number; p: V3 }; land: { d: string | null; a: number; p: V3 } }
interface Plan {
  giants: Giant[]; rc: number[]; decks: Map<string, Deck>; bridges: BridgeDef[]; stairs: StairDef[];
  climb: V3[]; plazaGaps: Gap[]; crestGaps: Gap[]; zips: ZipDef[]; lift: V3[]; dock: { p: V3; a: number }; liftStart: V3;
  locs: Record<string, V3>; routes: CanopyRoute[];
}

const TIERS: [string, number, number, number, string][] = [
  ['g3a', 3, 128, 13, 'east'], ['g3b', 3, 135.5, 9.5, 'east'],
  ['g2a', 2, 131, 12, 'east'], ['g2b', 2, 139.5, 9.5, 'east'], ['g2c', 2, 149, 11, 'east'],
  ['g1a', 1, 135, 16, 'east'],
  ['g0a', 0, 133, 15, 'south'],
  ['g8a', 8, 131, 11, 'south'],
  ['g7a', 7, 129, 12, 'west'], ['g7b', 7, 136.5, 9.5, 'west'],
  ['g6a', 6, 133, 12, 'west'], ['g6b', 6, 142, 11, 'west'],
  ['g5a', 5, 137, 14, 'north'],
  ['g4a', 4, 131, 12, 'north'], ['g4b', 4, 139, 9.5, 'north'], ['g4c', 4, 146.5, 11, 'north'],
];
const RING: [string, string][] = [['g3a', 'g2a'], ['g2a', 'g1a'], ['g1a', 'g0a'], ['g0a', 'g8a'], ['g8a', 'g7a'], ['g7b', 'g6a'], ['g6a', 'g5a'], ['g5a', 'g4b'], ['g4a', 'g3a']];
const WARM = new Set(['g1a-g0a', 'g8a-g7a', 'g5a-g4b', 'plaza-g0a', 'be-g2a']);

function edgeR(d: Deck, a: number): number {
  const step = TAU / d.n; const rel = a - d.rot; const k = Math.floor(rel / step); const mid = d.rot + (k + 0.5) * step;
  return d.rOut * C(step / 2) / C(a - mid);
}
const dpt = (d: Deck, a: number, r: number, dy = 0): V3 => polar(d.cx, d.cz, a, r, d.y + dy);
/** the ring walk runs this far inside the rim; props stay inside rOut - 2 */
const RING_IN = 1.1;
/** radius of the plaza walk: clear of the dais and the pavilions */
const arcR = (a: number): number => Math.min(23, PLAZA.R(a) - 2);
function ringRoute(d: Deck): V3[] { const r = d.rOut - RING_IN; const n = Math.ceil(TAU * r / 0.8); const out: V3[] = []; for (let i = 0; i <= n; i++) out.push(dpt(d, d.rot + (i / n) * TAU, r)); return out; }

let PLAN: Plan | null = null;
function plan(): Plan {
  if (PLAN) return PLAN;
  const giants = loadGiants();
  const decks = new Map<string, Deck>();
  // sleeve radius: wraps both the (straight) collider and the leaning visual trunk over the tiers
  const rc = giants.map((g) => {
    const ys = TIERS.filter((t) => t[1] === g.i).map((t) => t[2]);
    if (!ys.length) return 0;
    let r = g.col + 0.15;
    for (let y = Math.min(...ys) - 4; y <= Math.max(...ys) + 4; y += 1) { const t = trunkAt(g, y); r = Math.max(r, Math.hypot(t[0] - g.x, t[1] - g.z) + t[2] + 0.25); }
    return r;
  });
  for (const [id, gi, y, R, kit] of TIERS) {
    const g = giants[gi]; const same = TIERS.filter((t) => t[1] === gi);
    const n = Math.max(16, Math.round(TAU * R / 3.3));
    decks.set(id, { id, g: gi, cx: g.x, cz: g.z, y, rIn: rc[gi] - 0.15, rOut: R, n, rot: 0, kit, gaps: [], notch: null, notchR: 0, base: same[0][0] === id, top: same[same.length - 1][0] === id, rc: rc[gi], busy: [] });
  }
  for (const [id, x] of [['be', 62], ['bw', -62]] as const) decks.set(id, { id, g: -1, cx: x, cz: 10, y: 131, rIn: 0, rOut: 9, n: 18, rot: 0, kit: 'heart', gaps: [], notch: null, notchR: 0, base: true, top: true, rc: 0, busy: [] });

  // spiral stairs between the tiers of each giant (counter-clockwise, rising)
  const stairs: StairDef[] = [];
  for (const g of giants) {
    const ts = TIERS.filter((t) => t[1] === g.i);
    let a0 = Math.atan2(g.x - MANA.x, g.z - MANA.z) + 0.9;
    for (let k = 0; k + 1 < ts.length; k++) {
      const lo = decks.get(ts[k][0])!, hi = decks.get(ts[k + 1][0])!;
      const rIn = rc[g.i] + 0.2, rOut = rc[g.i] + 2.4, rMid = (rIn + rOut) / 2;
      const dy = hi.y - lo.y; const da = Math.min(5.3, dy / 0.34 / rMid); const a1 = a0 + da;
      stairs.push({ id: `st_${lo.id}_${hi.id}`, g: g.i, cx: g.x, cz: g.z, rIn, rOut, a0, a1, y0: lo.y, y1: hi.y, kit: lo.kit });
      // the upper deck: a vertex at the arrival, the inner band cut away over the last stretch of the stair
      hi.rot = a1; const step = TAU / hi.n; const slope = dy / (da * rMid);
      const ns = Math.ceil((3.3 / slope) / rMid / step);
      hi.notch = [a1 - ns * step, a1]; hi.notchR = rOut + 0.15;
      lo.busy.push([a0 - 0.6, a1 + 0.15]); hi.busy.push([a1 - ns * step - 0.1, a1 + 0.6]);
      a0 = a1 + 0.45;
    }
  }

  // the Whisper Lift docks on the lift-top deck, on the edge facing the clearing below
  const lb = poi('liftbase'); const g3 = giants[3]; const d3 = decks.get('g3a')!;
  const aL = Math.atan2(lb.x - g3.x, lb.z - g3.z);
  d3.rot = aL - Math.PI / d3.n;
  const dockR = d3.rOut * C(Math.PI / d3.n) + 1.7 + 0.06;
  const dock: V3 = dpt(d3, aL, dockR);
  d3.gaps.push({ a: aL, hw: 1.95 });
  const ux = S(aL + Math.PI), uz = C(aL + Math.PI); // from the clearing toward the tree
  const sx = lb.x + ux * 3.5, sz = lb.z + uz * 3.5; const liftStart: V3 = [sx, groundHeight(lb.x, lb.z) + 0.12, sz]; // on the landing dais
  const lift: V3[] = [liftStart, [sx, liftStart[1] + 2.5, sz]];
  const top: V3 = [dock[0], dock[1] - 3, dock[2]];
  const nl = Math.ceil(Math.hypot(top[0] - sx, top[1] - liftStart[1] - 2.5, top[2] - sz) / 6);
  for (let i = 1; i <= nl; i++) { const t = i / nl; lift.push([lerp(sx, top[0], t), lerp(liftStart[1] + 2.5, top[1], t), lerp(sz, top[2], t)]); }
  lift.push(dock);

  // plaza / gate terrace openings
  const plazaGaps: Gap[] = []; const crestGaps: Gap[] = [];
  const plazaEdge = (a: number): V3 => polar(MANA.x, MANA.z, a, PLAZA.R(a) - 0.02, PLAZA.y);

  // bridges
  const bridges: BridgeDef[] = [];
  const link = (A: Deck, B: Deck): void => {
    const aA = Math.atan2(B.cx - A.cx, B.cz - A.cz), aB = Math.atan2(A.cx - B.cx, A.cz - B.cz);
    const id = `${A.id}-${B.id}`;
    A.gaps.push({ a: aA, hw: 1.55 }); B.gaps.push({ a: aB, hw: 1.55 });
    bridges.push({ id, a: dpt(A, aA, edgeR(A, aA)), b: dpt(B, aB, edgeR(B, aB)), ra: dpt(A, aA, A.rOut - RING_IN), rb: dpt(B, aB, B.rOut - RING_IN), kit: A.kit, warm: WARM.has(id) });
  };
  for (const [a, b] of RING) link(decks.get(a)!, decks.get(b)!);
  const fromPlaza = (ap: number, B: Deck): void => {
    const P = plazaEdge(ap); const aB = Math.atan2(P[0] - B.cx, P[2] - B.cz); const id = `plaza-${B.id}`;
    plazaGaps.push({ a: ap, hw: 1.55 }); B.gaps.push({ a: aB, hw: 1.55 });
    bridges.push({ id, a: P, b: dpt(B, aB, edgeR(B, aB)), ra: polar(MANA.x, MANA.z, ap, arcR(ap), PLAZA.y), rb: dpt(B, aB, B.rOut - RING_IN), kit: 'heart', warm: WARM.has(id) });
  };
  fromPlaza(-0.06, decks.get('g0a')!); fromPlaza(0.9, decks.get('be')!); fromPlaza(-0.95, decks.get('bw')!);
  link(decks.get('be')!, decks.get('g2a')!); link(decks.get('bw')!, decks.get('g7a')!);
  // the bridge to the archive is the warm one
  for (const b of bridges) if (b.id === 'plaza-g0a') b.warm = true;

  // ziplines: Gale Perch to the plaza (the long one), the Aerie to the Moonwell
  const zips: ZipDef[] = [];
  const zip = (id: string, L: Deck, land: { d: Deck | null; a: number; p: V3 }): void => {
    const aZ = Math.atan2(land.p[0] - L.cx, land.p[2] - L.cz);
    const lp = dpt(L, aZ, edgeR(L, aZ) - 0.9); L.gaps.push({ a: aZ, hw: 1.45 });
    const A: V3 = [lp[0], lp[1] + 3.35, lp[2]], B: V3 = [land.p[0], land.p[1] + 3.35, land.p[2]];
    const len = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]); const sag = len * 0.03; const pts: V3[] = [];
    const n = Math.ceil(len / 4);
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([lerp(A[0], B[0], t), lerp(A[1], B[1], t) - sag * 4 * t * (1 - t), lerp(A[2], B[2], t)]); }
    zips.push({ id, pts, launch: { d: L.id, a: aZ, p: lp }, land: { d: land.d?.id ?? null, a: land.a, p: land.p } });
  };
  {
    const ap = -0.6; const p = polar(MANA.x, MANA.z, ap, PLAZA.R(ap) - 0.9, PLAZA.y); plazaGaps.push({ a: ap, hw: 1.45 });
    zip('zip_gale', decks.get('g6b')!, { d: null, a: ap, p });
    const g1 = decks.get('g1a')!, g2 = decks.get('g2c')!;
    const a1 = Math.atan2(g2.cx - g1.cx, g2.cz - g1.cz) + 0.55; g1.gaps.push({ a: a1, hw: 1.45 });
    zip('zip_aerie', g2, { d: g1, a: a1, p: dpt(g1, a1, edgeR(g1, a1) - 0.9) });
  }

  const climb = climbPath();
  crestGaps.push({ a: CREST.a0, hw: 0 });

  // named places: always on open deck, a few metres off the trunk
  const on = (id: string, a: number, r: number): V3 => dpt(decks.get(id)!, a, r);
  const outward = (d: string): number => { const q = decks.get(d)!; return Math.atan2(q.cx - MANA.x, q.cz - MANA.z); };
  const locs: Record<string, V3> = {
    lifttop: on('g3a', aL - 0.5, 9.0),
    plaza: polar(MANA.x, MANA.z, -0.1, 25, PLAZA.y),
    archive: on('g0a', outward('g0a') + 0.75, 9.5),
    moonwell: on('g1a', outward('g1a') - 0.62, 10.5),
    aerie: on('g2c', decks.get('g2c')!.rot + Math.PI + 0.9, 8.3),
    highbough: on('g4c', decks.get('g4c')!.rot + Math.PI + 0.6, 8.3),
    wardpost: on('g5a', outward('g5a') + 0.7, 9.5),
    zip_top: on('g6b', decks.get('g6b')!.rot + Math.PI - 0.4, 8.2),
    bridge_e: [62, 131, 10], bridge_w: [-62, 131, 10],
    crowngate: polar(MANA.x, MANA.z, CREST.door + 0.08, 12.6, CREST.y),
  };

  // walkable centre-lines
  const routes: CanopyRoute[] = [];
  for (const d of decks.values()) {
    if (d.g >= 0) routes.push({ id: 'ring_' + d.id, pts: ringRoute(d), trunk: { x: d.cx, z: d.cz, radius: d.rc } });
    else { const pts: V3[] = []; for (let i = 0; i <= 40; i++) pts.push(dpt(d, (i / 40) * TAU, d.rOut - 1.6)); routes.push({ id: 'ring_' + d.id, pts }); }
  }
  for (const b of bridges) {
    const pts: V3[] = [b.ra, b.a]; const L = Math.hypot(b.b[0] - b.a[0], b.b[2] - b.a[2]); const n = Math.ceil(L / 1.0); const sag = bridgeSag(L);
    for (let i = 1; i < n; i++) { const t = i / n; pts.push([lerp(b.a[0], b.b[0], t), lerp(b.a[1], b.b[1], t) - sag * 4 * t * (1 - t), lerp(b.a[2], b.b[2], t)]); }
    pts.push(b.b, b.rb); routes.push({ id: 'bridge_' + b.id, pts });
  }
  for (const s of stairs) {
    const rm = (s.rIn + s.rOut) / 2; const pts: V3[] = [polar(s.cx, s.cz, s.a0 - 0.35, rm, s.y0)];
    const n = Math.ceil((s.a1 - s.a0) * rm / 0.6);
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push(polar(s.cx, s.cz, lerp(s.a0, s.a1, t), rm, lerp(s.y0, s.y1, t))); }
    pts.push(polar(s.cx, s.cz, s.a1 + 0.35, rm, s.y1)); routes.push({ id: 'stair_' + s.id, pts });
    // spokes from the stair feet out to the deck rings
    const lo = [...decks.values()].find((d) => d.g === s.g && d.y === s.y0)!, hi = [...decks.values()].find((d) => d.g === s.g && d.y === s.y1)!;
    routes.push({ id: 'stairfoot_' + s.id, pts: [pts[0], dpt(lo, s.a0 - 0.35, lo.rOut - RING_IN)] });
    routes.push({ id: 'stairhead_' + s.id, pts: [pts[pts.length - 1], dpt(hi, s.a1 + 0.35, hi.rOut - RING_IN)] });
  }
  {
    const pts: V3[] = []; for (let i = 0; i <= 60; i++) { const a = lerp(PLAZA.a0 + 0.08, PLAZA.a1 - 0.08, i / 60); pts.push(polar(MANA.x, MANA.z, a, arcR(a), PLAZA.y)); }
    routes.push({ id: 'plaza_arc', pts });
    routes.push({ id: 'climb', pts: [polar(MANA.x, MANA.z, 0.95, arcR(0.95), PLAZA.y), polar(MANA.x, MANA.z, 0.98, 16.5, PLAZA.y), ...climb, polar(MANA.x, MANA.z, 0.25, 14.6, CREST.y)] });
    const cp: V3[] = []; for (let i = 0; i <= 30; i++) cp.push(polar(MANA.x, MANA.z, lerp(CREST.a0 + 0.06, CREST.a1 - 0.06, i / 30), 14.6, CREST.y));
    routes.push({ id: 'crest_arc', pts: cp });
  }
  routes.push({ id: 'lift_dock', pts: [dpt(d3, aL, edgeR(d3, aL) - 0.2), dpt(d3, aL, d3.rOut - RING_IN)] });
  for (const id in locs) {
    // a spoke from each named place to the nearest walkable line, so the graph check can reach it
    let best: V3 | null = null, bd = 1e9;
    for (const r of routes) for (const p of r.pts) { const dd = Math.hypot(p[0] - locs[id][0], p[2] - locs[id][2]) + Math.abs(p[1] - locs[id][1]) * 4; if (dd < bd) { bd = dd; best = p; } }
    if (best && bd > 0.5) routes.push({ id: 'to_' + id, pts: [locs[id], best] });
  }

  PLAN = { giants, rc, decks, bridges, stairs, climb, plazaGaps, crestGaps, zips, lift, dock: { p: dock, a: aL }, liftStart, locs, routes };
  return PLAN;
}
const bridgeSag = (L: number): number => Math.max(0.5, L * 0.032);

// The inner giants grow no limbs through the decks, bridges, zip cables or the lift shaft. Filled at
// import, before the forest builds its giants.
(() => {
  const P = plan();
  for (const g of P.giants) {
    const ds = [...P.decks.values()].filter((d) => d.g === g.i); if (!ds.length) continue;
    const ys = ds.map((d) => d.y); const R = Math.max(...ds.map((d) => d.rOut));
    GIANT_CLEAR.push({ a: [g.x, Math.min(...ys) - 4.5, g.z], b: [g.x, Math.max(...ys) + 4, g.z], r: R + 2.5, cyl: true });
  }
  for (const b of P.bridges) {
    const L = Math.hypot(b.b[0] - b.a[0], b.b[2] - b.a[2]); const m: V3 = [(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2 - bridgeSag(L) + 1.2, (b.a[2] + b.b[2]) / 2];
    GIANT_CLEAR.push({ a: [b.a[0], b.a[1] + 1.2, b.a[2]], b: m, r: 3.2 }, { a: m, b: [b.b[0], b.b[1] + 1.2, b.b[2]], r: 3.2 });
  }
  for (const z of P.zips) for (let i = 0; i < z.pts.length - 1; i += 3) GIANT_CLEAR.push({ a: z.pts[i], b: z.pts[Math.min(z.pts.length - 1, i + 3)], r: 2.2 });
  GIANT_CLEAR.push({ a: P.liftStart, b: P.dock.p, r: 3.2 });
})();

// ------------------------------------------------------------------------------------------------
// Public data
/** Walkable centre-lines (decks, bridges, stairs), for validation and the map. */
export function canopyRoutes(): CanopyRoute[] { return plan().routes; }
/** Zipline cables, start to end. */
export const CANOPY_ZIPS: { id: string; pts: [number, number, number][] }[] = [];
/** The Whisper Lift: platform floor from the clearing to flush with the lift-top deck. */
export const LIFT_PATH: [number, number, number][] = [];
function fillPublic(): void {
  if (LIFT_PATH.length) return;
  const p = plan();
  for (const z of p.zips) CANOPY_ZIPS.push({ id: z.id, pts: z.pts });
  LIFT_PATH.push(...p.lift);
}
/** Moves the canopy locations onto their decks. Idempotent; needs no physics. */
export function placeCanopyLocs(): void {
  const p = plan(); fillPublic();
  for (const id in p.locs) { const l = p.locs[id]; setLoc(id, l[0], l[1], l[2]); }
}

// ------------------------------------------------------------------------------------------------
// Building blocks
let rs = 31337; const rnd = (): number => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };

function lantern(k: Kit, x: number, y: number, z: number, cool = true, size = 1, lit = true): void {
  const s = 0.15 * size;
  k.log(cool ? 'moon' : 'glow', x, y - s, z, x, y + s, z, s * 0.6, { seg: 6 });
  k.log('bronze', x, y + s, z, x, y + s + 0.11 * size, z, s * 0.78, { seg: 6, r2: 0.02 });
  k.log('bronze', x, y - s - 0.06 * size, z, x, y - s, z, 0.02, { seg: 6, r2: s * 0.62 });
  if (lit) k.lamp(x, y, z, cool ? 0x9fe8ff : 0xffb070, cool ? 7 : 8.5, cool ? 12 : 11, cool ? 0.03 : 0.1);
}
function hang(k: Kit, x: number, y: number, z: number, drop: number, cool = true, lit = true): void {
  k.log('rope', x, y, z, x, y - drop, z, 0.01, { seg: 3 });
  lantern(k, x, y - drop - 0.2, z, cool, 1, lit);
}
const bead = (k: Kit, x: number, y: number, z: number, cool = true, s = 0.07): void => { k.log(cool ? 'moon' : 'glow', x, y - s * 0.75, z, x, y + s * 0.75, z, s * 0.52, { seg: 6, r2: s * 0.16, solid: false }); };   // a teardrop of glass, never a cube

/** Slender post-and-rail balustrade along a polyline at walking height; solid. */
function rail(k: Kit, pts: V3[], h = 1.05): void {
  const posts: V3[] = [pts[0]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]; const len = Math.hypot(b[0] - a[0], b[2] - a[2]); const m = Math.max(1, Math.ceil(len / 2.3));
    for (let j = 1; j <= m; j++) { const t = j / m; posts.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]); }
  }
  posts.forEach((p, i) => {
    k.log('silver', p[0], p[1] - 0.05, p[2], p[0], p[1] + h + 0.04, p[2], 0.05, { seg: 5, r2: 0.04 });
    if (i % 2 === 0) bead(k, p[0], p[1] + h + 0.1, p[2], true, 0.065);
  });
  for (let i = 0; i + 1 < posts.length; i++) {
    const a = posts[i], b = posts[i + 1]; const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (len < 0.05) continue;
    k.beam('silver', a[0], a[1] + h, a[2], b[0], b[1] + h, b[2], 0.075, 0.08);
    k.beam('silver', a[0], a[1] + 0.1, a[2], b[0], b[1] + 0.1, b[2], 0.04, 0.05);
    // a slender pointed arch springing between each pair of posts
    let pv: V3 = [a[0], a[1] + h * 0.2, a[2]];
    for (let j = 1; j <= 3; j++) {
      const t = j / 3; const e = Math.sin(Math.PI * t) ** 0.7; const q: V3 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + h * (0.2 + 0.66 * e), lerp(a[2], b[2], t)];
      k.beam('silver', pv[0], pv[1], pv[2], q[0], q[1], q[2], 0.028, 0.034); pv = q;
    }
    const hl = Math.hypot(b[0] - a[0], b[2] - a[2]);
    k.collider((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.62, (a[2] + b[2]) / 2, 0.12, 1.25, len + 0.05, 'wood', Math.atan2(b[0] - a[0], b[2] - a[2]), -Math.atan2(b[1] - a[1], hl));
  }
}

function lampPost(k: Kit, x: number, y: number, z: number, a: number, cool = true, h = 3.1): void {
  k.log('silver', x, y - 0.05, z, x, y + h, z, 0.065, { seg: 6, r2: 0.045 });
  k.log('silver', x, y - 0.05, z, x, y + 0.45, z, 0.11, { seg: 6, r2: 0.065 });
  const ax = x + S(a) * 0.62, az = z + C(a) * 0.62;
  k.beam('silver', x, y + h - 0.12, z, (x + ax) / 2, y + h + 0.06, (z + az) / 2, 0.045, 0.05);
  k.beam('silver', (x + ax) / 2, y + h + 0.06, (z + az) / 2, ax, y + h - 0.02, az, 0.04, 0.045);
  bead(k, x, y + h + 0.05, z, cool, 0.08);
  hang(k, ax, y + h - 0.04, az, 0.28, cool);
  k.collider(x, y + h / 2, z, 0.18, h, 0.18);
}

/** A leaf of silk: from `base` along yaw/pitch, pointed, edges folded down; with a silver midrib. */
function leaf(k: Kit, base: V3, yaw: number, pitch: number, len: number, width: number, droop = 0.12, fold = 0.25, rib = true): void {
  const dx = S(yaw) * C(pitch), dy = -S(pitch), dz = C(yaw) * C(pitch); const sx = C(yaw), sz = -S(yaw);
  const N = 7; const M: V3[] = [], L: V3[] = [], R: V3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N; const w = (width / 2) * Math.pow(S(Math.PI * Math.pow(t, 0.75)), 0.9);
    const m: V3 = [base[0] + dx * len * t, base[1] + dy * len * t - droop * len * t * t, base[2] + dz * len * t];
    M.push(m); L.push([m[0] + sx * w, m[1] - fold * w, m[2] + sz * w]); R.push([m[0] - sx * w, m[1] - fold * w, m[2] - sz * w]);
  }
  for (let i = 0; i < N; i++) {
    k.tri('silk', [M[i], M[i + 1], L[i + 1]], false); k.tri('silk', [M[i], L[i + 1], L[i]], false);
    k.tri('silk', [M[i], R[i], R[i + 1]], false); k.tri('silk', [M[i], R[i + 1], M[i + 1]], false);
  }
  if (rib) for (let i = 0; i < N; i += 2) { const a = M[i], b = M[Math.min(N, i + 2)]; k.beam('silver', a[0], a[1] + 0.03, a[2], b[0], b[1] + 0.03, b[2], 0.05, 0.05); }
}

/** Petal-roofed pavilion: posts round a ring, leaves from a spired apex. */
function pavilion(k: Kit, cx: number, y: number, cz: number, R: number, H: number, n: number, rot: number, cool = true): void {
  for (let i = 0; i < n; i++) {
    const a = rot + ((i + 0.5) / n) * TAU, b = rot + ((i + 1.5) / n) * TAU;
    const p = polar(cx, cz, a, R, y), q = polar(cx, cz, b, R, y);
    k.log('silver', p[0], y - 0.05, p[2], p[0], y + H, p[2], 0.075, { seg: 6, r2: 0.055 });
    k.log('silver', p[0], y - 0.05, p[2], p[0], y + 0.35, p[2], 0.12, { seg: 6, r2: 0.075 });
    k.beam('silver', p[0], y + H, p[2], q[0], y + H, q[2], 0.09, 0.12);
    const m = polar(cx, cz, (a + b) / 2, R * C(Math.PI / n), y + H - 0.45);
    k.beam('silver', p[0], y + H - 0.9, p[2], m[0], m[1], m[2], 0.04, 0.05); k.beam('silver', m[0], m[1], m[2], q[0], y + H - 0.9, q[2], 0.04, 0.05);
    k.collider(p[0], y + H / 2, p[2], 0.2, H, 0.2);
  }
  const apex: V3 = [cx, y + H + R * 0.55, cz];
  const pitch = Math.atan2(R * 0.55 + 0.25, R * 1.05);
  for (let i = 0; i < n; i++) leaf(k, apex, rot + (i / n) * TAU, pitch, R * 1.5, (TAU * R / n) * 1.45, 0.1, 0.3, true);
  k.log('bronze', cx, apex[1] - 0.15, cz, cx, apex[1] + 1.3, cz, 0.09, { seg: 6, r2: 0.01 });
  bead(k, cx, apex[1] + 0.55, cz, cool, 0.16);
  hang(k, cx, y + H + 0.2, cz, 0.7, cool);
}

/** An open band (no caps) round a vertical axis, facing out. */
function ring(k: Kit, mat: MatId, cx: number, cz: number, r: number, y0: number, y1: number, n = 32): void {
  for (let i = 0; i < n; i++) { const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU; k.quad(mat, [polar(cx, cz, a0, r, y0), polar(cx, cz, a1, r, y0), polar(cx, cz, a1, r, y1), polar(cx, cz, a0, r, y1)]); }
}

/** Frustum of quads between two rings (centre, radius, height). */
function frustum(k: Kit, mat: MatId, a: V3, ra: number, b: V3, rb: number, n = 18): void {
  for (let i = 0; i < n; i++) {
    const f0 = (i / n) * TAU, f1 = ((i + 1) / n) * TAU;
    k.quad(mat, [polar(a[0], a[2], f0, ra, a[1]), polar(a[0], a[2], f1, ra, a[1]), polar(b[0], b[2], f1, rb, b[1]), polar(b[0], b[2], f0, rb, b[1])]);
  }
}

// ------------------------------------------------------------------------------------------------
// Decks
function deckRails(k: Kit, d: Deck, inset = 0.12): void {
  const step = TAU / d.n; let run: V3[] = [];
  const flush = (): void => { if (run.length > 1) rail(k, run); run = []; };
  for (let j = 0; j < d.n; j++) {
    const a0 = d.rot + j * step, a1 = a0 + step; const p0 = dpt(d, a0, d.rOut - inset), p1 = dpt(d, a1, d.rOut - inset);
    const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]); const m = Math.max(1, Math.ceil(len / 2.3));
    for (let i = 0; i < m; i++) {
      const t0 = i / m, t1 = (i + 1) / m;
      const q0: V3 = [lerp(p0[0], p1[0], t0), d.y, lerp(p0[2], p1[2], t0)], q1: V3 = [lerp(p0[0], p1[0], t1), d.y, lerp(p0[2], p1[2], t1)];
      const am = Math.atan2((q0[0] + q1[0]) / 2 - d.cx, (q0[2] + q1[2]) / 2 - d.cz);
      const blocked = d.gaps.some((g) => Math.abs(wrap(am - g.a)) * d.rOut < g.hw + (len / m) / 2);
      if (blocked) { flush(); continue; }
      if (!run.length) run.push(q0);
      run.push(q1);
    }
  }
  flush();
}

function deck(k: Kit, d: Deck, P: Plan): void {
  const step = TAU / d.n; const y = d.y; const T = 0.32;
  const inNotch = (j: number): boolean => { if (!d.notch) return false; const am = d.rot + (j + 0.5) * step; const n0 = d.notch[0], n1 = d.notch[1]; let a = am; while (a < n0) a += TAU; while (a > n0 + TAU) a -= TAU; return a < n1; };
  for (let j = 0; j < d.n; j++) {
    const a0 = d.rot + j * step, a1 = a0 + step; const ri = inNotch(j) ? d.notchR : d.rIn;
    const m = Math.max(1, Math.ceil((d.rOut - ri) / 3.2));
    for (let b = 0; b < m; b++) {
      const r0 = lerp(ri, d.rOut, b / m), r1 = lerp(ri, d.rOut, (b + 1) / m);
      k.quad('silver', [dpt(d, a0, r1), dpt(d, a1, r1), dpt(d, a1, r0), dpt(d, a0, r0)]);
    }
    k.quad('silver', [dpt(d, a0, ri, -T), dpt(d, a1, ri, -T), dpt(d, a1, d.rOut, -T), dpt(d, a0, d.rOut, -T)]);
    // fascia, bronze trim, joist
    const o0 = dpt(d, a0, d.rOut, -0.17), o1 = dpt(d, a1, d.rOut, -0.17);
    k.beam('silver', o0[0], o0[1], o0[2], o1[0], o1[1], o1[2], 0.16, 0.36);
    k.beam('bronze', o0[0], o0[1] + 0.2, o0[2], o1[0], o1[1] + 0.2, o1[2], 0.18, 0.04);
    const i0 = dpt(d, a0, ri + 0.1, -0.45), e0 = dpt(d, a0, d.rOut - 0.15, -0.45);
    k.beam('silver', i0[0], i0[1], i0[2], e0[0], e0[1], e0[2], 0.12, 0.24);
    if (inNotch(j)) { const n0 = dpt(d, a0, ri, -0.17), n1 = dpt(d, a1, ri, -0.17); k.beam('silver', n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], 0.14, 0.36); }
    // collider: the sector as a box out to the polygon edge
    // colliders: the wedge in radial bands, each box as wide as the wedge at its outer end (little spill sideways)
    const am = a0 + step / 2; const ro = d.rOut * C(step / 2); const nb = Math.max(1, Math.ceil((ro - ri) / 2.6));
    for (let b = 0; b < nb; b++) {
      const r0 = lerp(ri, ro, b / nb), r1 = lerp(ri, ro, (b + 1) / nb); const c = dpt(d, am, (r0 + r1) / 2, -0.15);
      k.collider(c[0], c[1], c[2], 2 * r1 * Math.tan(step / 2) + 0.06, 0.3, r1 - r0 + 0.02, 'wood', am);
    }
  }
  deckRails(k, d);
  // rail round the stairwell
  if (d.notch) {
    const pts: V3[] = [dpt(d, d.notch[0], d.rIn + 0.05)];
    const ns = Math.round((d.notch[1] - d.notch[0]) / step);
    for (let j = 0; j <= ns; j++) pts.push(dpt(d, d.notch[0] + j * step, d.notchR + 0.08));
    rail(k, pts.slice(0, -1));
  }
  // lamp posts at the rim, between the openings
  const nl = Math.max(3, Math.round(d.rOut / 3.4));
  for (let i = 0; i < nl; i++) {
    let a = d.rot + ((i + 0.5) / nl) * TAU;
    if (d.gaps.some((g) => Math.abs(wrap(a - g.a)) * d.rOut < g.hw + 1.2)) a += 0.32;
    if (d.gaps.some((g) => Math.abs(wrap(a - g.a)) * d.rOut < g.hw + 1.0)) continue;
    const p = dpt(d, a, edgeR(d, a) - 0.42); lampPost(k, p[0], y, p[2], a + Math.PI, i % 3 !== 1);
  }
  // under-structure: knee braces into the trunk under the lowest deck, hangers above the others
  if (d.g >= 0) {
    const g = P.giants[d.g];
    if (d.base) {
      for (let j = 0; j < d.n; j += 2) {
        const a = d.rot + j * step; const t = trunkAt(g, y - 7);
        const p0: V3 = [g.x + S(a) * (d.rc + 0.05), y - 6.5, g.z + C(a) * (d.rc + 0.05)];
        const p1 = dpt(d, a, lerp(d.rc, d.rOut, 0.45), -2.4), p2 = dpt(d, a, d.rOut * 0.86, -0.5);
        k.beam('silver', p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.16, 0.22); k.beam('silver', p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.14, 0.2);
        void t;
      }
    } else {
      for (let j = 0; j < d.n; j += 3) {
        const a = d.rot + j * step; const t = trunkAt(g, y + 11);
        const p = dpt(d, a, d.rOut - 0.2, 0.0); k.log('rope', p[0], p[1], p[2], t[0] + S(a) * t[2], y + 11, t[1] + C(a) * t[2], 0.03, { seg: 4 });
      }
    }
  } else {
    // free-hanging platform: a carved pendant keel and stays up to the bough above
    const c: V3 = [d.cx, d.y, d.cz];
    frustum(k, 'silver', [c[0], c[1] - T, c[2]], d.rOut * 0.96, [c[0], c[1] - 2.2, c[2]], d.rOut * 0.55, d.n);
    frustum(k, 'dark', [c[0], c[1] - 2.2, c[2]], d.rOut * 0.55, [c[0], c[1] - 6.5, c[2]], 0.25, d.n);
    lantern(k, c[0], c[1] - 7.0, c[2], true, 2.2);
    for (let j = 0; j < 6; j++) { const a = d.rot + (j / 6) * TAU; const p = dpt(d, a, d.rOut * 0.88, -2.0); bead(k, p[0], p[1], p[2], true, 0.12); }
  }
}

/** Carved sleeve round a giant's trunk between its tiers; carries the collider the tree lacks at this girth. */
function sleeve(k: Kit, physics: Physics, g: Giant, R: number, y0: number, y1: number, floors: number[]): void {
  // the wall itself is an invisible cylinder; what shows is a carved lattice cage with the bark behind it
  physics.addCylinder(g.x, (y0 + y1) / 2, g.z, (y1 - y0) / 2, R, 'wood');
  // an arcade of slender tapered posts and pointed arches, one storey per tier, the bark showing through
  const n = Math.max(14, Math.round((TAU * R) / 1.75)); const half = R * Math.sin(Math.PI / n);
  const bands = [y0 + 0.1, ...floors.map((f) => f + 0.06).filter((f) => f > y0 + 0.5 && f < y1 - 0.5), y1 - 0.05];
  const PHI = 1.05;
  for (let j = 0; j + 1 < bands.length; j++) {
    const ya = bands[j], yb = bands[j + 1]; const h = yb - ya; const H = Math.min(1.7, h * 0.42); const ys = yb - 0.1 - H;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU, am = ((i + 0.5) / n) * TAU; const p = polar(g.x, g.z, a0, R, ya);
      k.log('silver', p[0], ya, p[2], p[0], yb, p[2], 0.1, { seg: 5, r2: 0.07 });
      if (h > 3) { const q = polar(g.x, g.z, a0, R + 0.06, 0); k.log('bronze', q[0], ya + 0.25, q[2], q[0], ya + 0.55, q[2], 0.13, { seg: 5, r2: 0.09 }); }
      // the arch: two curved ribs from the posts meeting in a point under the band
      const c = polar(g.x, g.z, am, R * Math.cos(Math.PI / n), 0); const tx = Math.cos(am), tz = -Math.sin(am);
      for (const sg of [-1, 1]) {
        let prev: V3 | null = null;
        for (let k2 = 0; k2 <= 4; k2++) {
          const t = k2 / 4; const u = (1 - (1 - Math.cos(t * PHI)) / (1 - Math.cos(PHI))) * half * sg; const y = ys + (H * Math.sin(t * PHI)) / Math.sin(PHI);
          const q: V3 = [c[0] + tx * u, y, c[2] + tz * u];
          if (prev) k.beam('silver', prev[0], prev[1], prev[2], q[0], q[1], q[2], 0.06, 0.1);
          prev = q;
        }
      }
      // a moon bead hangs in every other arch
      if (i % 2 === 0 && h > 3) bead(k, c[0], ys + H * 0.55, c[2], true, 0.07);
    }
  }
  for (const y of bands) ring(k, 'bronze', g.x, g.z, R + 0.12, y - 0.06, y + 0.08, 36);
  // inside the cage each floor runs right up to the bark
  for (const y of floors) {
    const t = trunkAt(g, y);
    for (let i = 0; i < 32; i++) {
      const a0 = (i / 32) * TAU, a1 = ((i + 1) / 32) * TAU;
      k.quad('silver', [polar(g.x, g.z, a0, R, y - 0.01), polar(g.x, g.z, a1, R, y - 0.01), polar(t[0], t[1], a1, t[2] + 0.05, y - 0.01), polar(t[0], t[1], a0, t[2] + 0.05, y - 0.01)]);
    }
  }
  // the top of the arcade is a broad sill round the bark
  const tt = trunkAt(g, y1), tb = trunkAt(g, y0 - 3.5);
  for (let i = 0; i < 36; i++) { const a0 = (i / 36) * TAU, a1 = ((i + 1) / 36) * TAU; k.quad('silver', [polar(g.x, g.z, a0, R + 0.14, y1 + 0.02), polar(g.x, g.z, a1, R + 0.14, y1 + 0.02), polar(tt[0], tt[1], a1, tt[2] + 0.04, y1 + 0.02), polar(tt[0], tt[1], a0, tt[2] + 0.04, y1 + 0.02)]); }
  frustum(k, 'dark', [tb[0], y0 - 3.5, tb[1]], tb[2] + 0.12, [g.x, y0, g.z], R + 0.05, 32);
}

function spiral(k: Kit, s: StairDef): void {
  const rm = (s.rIn + s.rOut) / 2, w = s.rOut - s.rIn; const da = s.a1 - s.a0, dy = s.y1 - s.y0;
  const N = Math.max(4, Math.round(dy / 0.19)); const rise = dy / N, dA = da / N;
  for (let i = 0; i < N; i++) {
    const a = s.a0 + (i + 0.5) * dA; const p = polar(s.cx, s.cz, a, rm, s.y0 + (i + 0.75) * rise - 0.035);
    k.box(i % 6 === 5 ? 'dark' : 'silver', p[0], p[1], p[2], w, 0.07, dA * rm + 0.05, { yaw: a + Math.PI / 2, solid: false });
    if (i % 4 === 0) { const q = polar(s.cx, s.cz, a, s.rIn - 0.15, s.y0 + (i + 0.5) * rise - 0.3), o = polar(s.cx, s.cz, a, s.rOut - 0.05, s.y0 + (i + 0.5) * rise - 0.12); k.beam('silver', q[0], q[1], q[2], o[0], o[1], o[2], 0.08, 0.14); }
  }
  const M = Math.ceil(da * rm / 1.1); const edge: V3[] = [];
  for (let i = 0; i < M; i++) {
    const t0 = i / M, t1 = (i + 1) / M; const a0 = s.a0 + da * t0, a1 = s.a0 + da * t1;
    const p0 = polar(s.cx, s.cz, a0, rm, s.y0 + dy * t0), p1 = polar(s.cx, s.cz, a1, rm, s.y0 + dy * t1);
    const hl = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]); const pitch = -Math.atan2(p1[1] - p0[1], hl);
    k.collider((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 - 0.11 / C(pitch), (p0[2] + p1[2]) / 2, w + 0.25, 0.22, Math.hypot(hl, p1[1] - p0[1]) + 0.08, 'wood', Math.atan2(p1[0] - p0[0], p1[2] - p0[2]), pitch);
    const q0 = polar(s.cx, s.cz, a0, s.rOut + 0.02, s.y0 + dy * t0 - 0.15), q1 = polar(s.cx, s.cz, a1, s.rOut + 0.02, s.y0 + dy * t1 - 0.15);
    k.beam('silver', q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.08, 0.3);
    edge.push(polar(s.cx, s.cz, a0, s.rOut - 0.1, s.y0 + dy * t0));
  }
  edge.push(polar(s.cx, s.cz, s.a1, s.rOut - 0.1, s.y1));
  rail(k, edge);
  const mid = polar(s.cx, s.cz, (s.a0 + s.a1) / 2, s.rOut + 0.25, (s.y0 + s.y1) / 2 + 1.9); hang(k, mid[0], mid[1], mid[2], 0.3, true);
}

// ------------------------------------------------------------------------------------------------
// Bridges
function bridge(k: Kit, b: BridgeDef): void {
  const A = b.a, B = b.b; const dx = B[0] - A[0], dz = B[2] - A[2]; const L = Math.hypot(dx, dz); const yaw = Math.atan2(dx, dz);
  const ux = dx / L, uz = dz / L, sx = uz, sz = -ux; const w = 2.3; const sag = bridgeSag(L);
  const H = (t: number): number => lerp(A[1], B[1], t) - sag * 4 * t * (1 - t);
  const at = (t: number, side = 0, up = 0): V3 => [A[0] + dx * t + sx * side, H(t) + up, A[2] + dz * t + sz * side];
  const cool = !b.warm;
  // planks
  const np = Math.round(L / 0.34);
  for (let i = 0; i < np; i++) {
    // each plank a single board face (the dark soffit below closes the gaps), a touch uneven
    const tA = (i + 0.06) / np, tB = (i + 0.94) / np; const h0 = w / 2 + (rnd() - 0.5) * 0.06, h1 = w / 2 + (rnd() - 0.5) * 0.06, dz = (rnd() - 0.5) * 0.012;
    k.quad(i % 11 === 5 ? 'dark' : 'silver', [at(tA, -h0, dz), at(tB, -h1, dz), at(tB, h1, -dz), at(tA, h0, -dz)]);
  }
  // colliders, stringers, rails' colliders
  const ns = Math.ceil(L / 1.0);
  for (let i = 0; i < ns; i++) {
    const t0 = i / ns, t1 = (i + 1) / ns; const p0 = at(t0), p1 = at(t1); const hl = L / ns; const dy = p1[1] - p0[1];
    const pitch = -Math.atan2(dy, hl), len = Math.hypot(hl, dy); const m: V3 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
    k.collider(m[0], m[1] - 0.12 / C(pitch), m[2], w + 0.3, 0.24, len + 0.06, 'wood', yaw, pitch);
    for (const s of [-1, 1]) {
      k.collider(m[0] + sx * s * (w / 2 + 0.1), m[1] + 0.62, m[2] + sz * s * (w / 2 + 0.1), 0.1, 1.25, len + 0.04, 'wood', yaw, pitch);
      const q0 = at(t0, s * (w / 2 - 0.06), -0.13), q1 = at(t1, s * (w / 2 - 0.06), -0.13);
      k.beam('dark', q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.1, 0.16);
    }
    k.quad('dark', [at(t0, -w / 2, -0.1), at(t0, w / 2, -0.1), at(t1, w / 2, -0.1), at(t1, -w / 2, -0.1)]);
    if (i % 3 === 1) { const c0 = at((t0 + t1) / 2, -w / 2 - 0.12, -0.22), c1 = at((t0 + t1) / 2, w / 2 + 0.12, -0.22); k.beam('dark', c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], 0.12, 0.12); }
  }
  // flat landing colliders reaching into the decks
  for (const [p, dir] of [[A, -1], [B, 1]] as const) k.collider(p[0] + ux * dir * 0.45, p[1] - 0.15, p[2] + uz * dir * 0.45, w + 0.3, 0.3, 1.2, 'wood', yaw);
  // suspension: main cables from the gate arches, hangers, a hand rope, lantern strings
  const hc = (t: number): number => 1.2 + 3.1 * Math.pow(2 * t - 1, 2);
  const nc = Math.max(8, Math.ceil(L / 2.6));
  for (const s of [-1, 1]) {
    for (let i = 0; i < nc; i++) {
      const t0 = i / nc, t1 = (i + 1) / nc; const c0 = at(t0, s * (w / 2 + 0.08), hc(t0)), c1 = at(t1, s * (w / 2 + 0.08), hc(t1));
      k.log('rope', c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], 0.04, { seg: 4 });
      const h0 = at(t0, s * (w / 2 + 0.02), 1.0), h1 = at(t1, s * (w / 2 + 0.02), 1.0);
      k.log('rope', h0[0], h0[1], h0[2], h1[0], h1[1], h1[2], 0.025, { seg: 4 });
      if (i > 0) { const d0 = at(t0, s * (w / 2 + 0.05), -0.05); k.log('rope', c0[0], c0[1], c0[2], d0[0], d0[1], d0[2], 0.014, { seg: 3 }); }
      if (i % 2 === (s > 0 ? 0 : 1)) { const m = at((t0 + t1) / 2, s * (w / 2 + 0.08), hc((t0 + t1) / 2) - 0.12); bead(k, m[0], m[1], m[2], cool, 0.075); }
    }
    // gate arches at both ends: leaning posts, pointed arch
    for (const t of [0, 1]) {
      const inward = t === 0 ? 1 : -1;
      const f = at(t, s * (w / 2 + 0.16), 0), top = at(t + inward * 0.012, s * (w / 2 + 0.08), 4.5);
      k.log('silver', f[0], f[1] - 0.3, f[2], top[0], top[1], top[2], 0.11, { seg: 6, r2: 0.07 });
      const apex = at(t, 0, 5.5); const mid = at(t, s * (w / 2) * 0.55, 5.25);
      k.beam('silver', top[0], top[1], top[2], mid[0], mid[1], mid[2], 0.1, 0.13); k.beam('silver', mid[0], mid[1], mid[2], apex[0], apex[1], apex[2], 0.09, 0.12);
      if (s > 0) { k.log('bronze', apex[0], apex[1] - 0.05, apex[2], apex[0], apex[1] + 0.7, apex[2], 0.06, { seg: 5, r2: 0.01 }); hang(k, apex[0], apex[1] - 0.05, apex[2], 0.5, cool); bead(k, apex[0], apex[1] + 0.25, apex[2], cool, 0.12); }
      k.collider(f[0], f[1] + 2, f[2], 0.24, 4.2, 0.24);
    }
  }
  // hanging lanterns along the span
  const nlan = Math.max(1, Math.round(L / 13));
  for (let i = 1; i <= nlan; i++) { const t = i / (nlan + 1); const s = i % 2 ? 1 : -1; const c = at(t, s * (w / 2 + 0.3), hc(t) - 0.05); hang(k, c[0], c[1], c[2], Math.max(0.2, hc(t) - 1.9), i % 2 === 0 ? cool : !cool); }
}

/** A ribbon walkway (the flying stair): treads, ramp colliders, stringers, railings both sides. */
function ribbon(k: Kit, pts: V3[], w: number, o: { supports?: (p: V3, n: [number, number]) => void; lampEvery?: number } = {}): void {
  // horizontal normals
  const nrm = (i: number): [number, number] => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l]; };
  const side = (i: number, s: number, up = 0): V3 => { const n = nrm(i); return [pts[i][0] + n[0] * s, pts[i][1] + up, pts[i][2] + n[1] * s]; };
  let acc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]; const hl = Math.hypot(b[0] - a[0], b[2] - a[2]); const dy = b[1] - a[1]; const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
    const pitch = -Math.atan2(dy, hl); const len = Math.hypot(hl, dy);
    k.collider((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.12 / C(pitch), (a[2] + b[2]) / 2, w + 0.3, 0.24, len + 0.08, 'wood', yaw, pitch);
    for (const s of [-1, 1]) { const q0 = side(i, s * (w / 2 + 0.02), -0.2), q1 = side(i + 1, s * (w / 2 + 0.02), -0.2); k.beam('silver', q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.1, 0.36); }
    // treads: ramp boards where gentle, flat steps where steep
    const slope = dy / Math.max(0.01, hl); const steep = slope > 0.16;
    const run = steep ? Math.max(0.3, 0.19 / slope) : 0.34;
    const n = Math.max(1, Math.round(hl / run));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n; const x = lerp(a[0], b[0], t), z = lerp(a[2], b[2], t); const yy = steep ? a[1] + dy * ((j + 0.75) / n) : lerp(a[1], b[1], t);
      k.box((acc + j) % 13 === 6 ? 'dark' : 'silver', x, yy - 0.04, z, w, 0.07, hl / n - (steep ? -0.03 : 0.035), { yaw, pitch: steep ? 0 : pitch, solid: false });
    }
    acc += n;
  }
  for (const s of [-1, 1]) { const line: V3[] = []; for (let i = 0; i < pts.length; i += 2) line.push(side(i, s * (w / 2 - 0.08))); line.push(side(pts.length - 1, s * (w / 2 - 0.08))); rail(k, line); }
  if (o.supports) for (let i = 4; i < pts.length - 2; i += 8) o.supports(pts[i], nrm(i));
  if (o.lampEvery) for (let i = 6; i < pts.length - 3; i += o.lampEvery) { const n = nrm(i); const s = (i / o.lampEvery) % 2 ? 1 : -1; const p = side(i, s * (w / 2 - 0.35)); lampPost(k, p[0], p[1], p[2], Math.atan2(-n[0] * s, -n[1] * s), (i / o.lampEvery) % 3 !== 0, 2.8); }
}

// ------------------------------------------------------------------------------------------------
// The Heartpine: plaza, bench ring, flying stair, gate terrace, door
function bench(k: Kit, a0: number, a1: number, r: number, y: number): void {
  const n = Math.max(1, Math.ceil((a1 - a0) * r / 1.4));
  for (let i = 0; i < n; i++) {
    const b0 = lerp(a0, a1, i / n), b1 = lerp(a0, a1, (i + 1) / n), am = (b0 + b1) / 2; const len = 2 * r * S((b1 - b0) / 2) + 0.02;
    const c = polar(MANA.x, MANA.z, am, r + 0.3, y);
    k.box('silver', c[0], y + 0.44, c[2], len, 0.09, 0.62, { yaw: am + Math.PI / 2, solid: false });
    const f = polar(MANA.x, MANA.z, am, r + 0.05, y); k.box('dark', f[0], y + 0.2, f[2], len, 0.4, 0.08, { yaw: am + Math.PI / 2, solid: false });
    const g = polar(MANA.x, MANA.z, am, r + 0.002, y); k.box('moon', g[0], y + 0.12, g[2], len, 0.03, 0.02, { yaw: am + Math.PI / 2, solid: false });
    k.collider(c[0], y + 0.8, c[2], len, 1.6, 0.66, 'wood', am + Math.PI / 2);
  }
}

/** A polar slab round the Heartpine: floor quads, underside, fascia and colliders. */
function polarSlab(k: Kit, y: number, a0: number, a1: number, rIn: number, Rf: (a: number) => number, da = 0.06): void {
  const K = Math.ceil((a1 - a0) / da); const M = 4;
  for (let i = 0; i < K; i++) {
    const b0 = lerp(a0, a1, i / K), b1 = lerp(a0, a1, (i + 1) / K); const R0 = Rf(b0), R1 = Rf(b1);
    for (let m = 0; m < M; m++) {
      const u0 = m / M, u1 = (m + 1) / M;
      k.quad('silver', [polar(0, 0, b0, lerp(rIn, R0, u1), y), polar(0, 0, b1, lerp(rIn, R1, u1), y), polar(0, 0, b1, lerp(rIn, R1, u0), y), polar(0, 0, b0, lerp(rIn, R0, u0), y)]);
    }
    k.quad('dark', [polar(0, 0, b0, rIn, y - 0.4), polar(0, 0, b1, rIn, y - 0.4), polar(0, 0, b1, R1, y - 0.4), polar(0, 0, b0, R0, y - 0.4)]);
    const o0 = polar(0, 0, b0, R0, y - 0.2), o1 = polar(0, 0, b1, R1, y - 0.2);
    k.beam('silver', o0[0], o0[1], o0[2], o1[0], o1[1], o1[2], 0.18, 0.44); k.beam('bronze', o0[0], o0[1] + 0.24, o0[2], o1[0], o1[1] + 0.24, o1[2], 0.2, 0.04);
    if (i % 2 === 0) { const j0 = polar(0, 0, b0, rIn + 0.2, y - 0.55), j1 = polar(0, 0, b0, R0 - 0.2, y - 0.55); k.beam('dark', j0[0], j0[1], j0[2], j1[0], j1[1], j1[2], 0.16, 0.3); }
  }
  // colliders: coarser polar cells
  const Kc = Math.ceil((a1 - a0) / 0.12);
  for (let i = 0; i < Kc; i++) {
    const b0 = lerp(a0, a1, i / Kc), b1 = lerp(a0, a1, (i + 1) / Kc), am = (b0 + b1) / 2; const R = Math.max(Rf(b0), Rf(b1));
    for (let m = 0; m < 3; m++) {
      const r0 = lerp(rIn, R, m / 3), r1 = lerp(rIn, R, (m + 1) / 3); const c = polar(0, 0, am, (r0 + r1) / 2, y - 0.15);
      k.collider(c[0], c[1], c[2], 2 * r1 * S((b1 - b0) / 2) + 0.08, 0.3, r1 - r0 + 0.04, 'wood', am);
    }
  }
}

function plazaAndClimb(k: Kit, P: Plan): void {
  const y = PLAZA.y; const rI = heartR(y) * 0.84; const rB = heartR(y) * 1.06 + 0.9;
  polarSlab(k, y, PLAZA.a0, PLAZA.a1, rI, PLAZA.R);
  bench(k, PLAZA.a0 + 0.02, PLAZA.a1 - 0.02, rB, y);
  // inlaid moon ring
  for (let i = 0; i < 40; i++) { const b0 = lerp(PLAZA.a0 + 0.03, PLAZA.a1 - 0.03, i / 40), b1 = lerp(PLAZA.a0 + 0.03, PLAZA.a1 - 0.03, (i + 1) / 40); const am = (b0 + b1) / 2; const c = polar(0, 0, am, 19.2, y + 0.006); k.box('moon', c[0], c[1], c[2], 2 * 19.2 * S((b1 - b0) / 2) - 0.12, 0.012, 0.07, { yaw: am + Math.PI / 2, solid: false }); }
  // rim rail with openings, and the two horn ends
  {
    let run: V3[] = []; const K = Math.ceil((PLAZA.a1 - PLAZA.a0) / 0.06);
    const flush = (): void => { if (run.length > 1) rail(k, run); run = []; };
    for (let i = 0; i <= K; i++) {
      const a = lerp(PLAZA.a0, PLAZA.a1, i / K); const p = polar(0, 0, a, PLAZA.R(a) - 0.14, y);
      if (P.plazaGaps.some((g) => Math.abs(a - g.a) * PLAZA.R(a) < g.hw + 0.4)) { flush(); continue; }
      run.push(p);
    }
    flush();
    rail(k, [polar(0, 0, PLAZA.a0 + 0.008, rB + 0.65, y), polar(0, 0, PLAZA.a0 + 0.008, PLAZA.R(PLAZA.a0) - 0.14, y)]);
    rail(k, [polar(0, 0, PLAZA.a1 - 0.008, rB + 0.65, y), polar(0, 0, PLAZA.a1 - 0.008, 14.7, y)]);
    rail(k, [polar(0, 0, PLAZA.a1 - 0.008, 18.3, y), polar(0, 0, PLAZA.a1 - 0.008, PLAZA.R(PLAZA.a1) - 0.14, y)]);
  }
  // great brackets under the plaza into the trunk
  for (let i = 0; i <= 10; i++) {
    const a = lerp(PLAZA.a0 + 0.05, PLAZA.a1 - 0.05, i / 10); const R = PLAZA.R(a);
    const p0 = polar(0, 0, a, heartR(y - 12) * 0.98, y - 12), p1 = polar(0, 0, a, lerp(rI, R, 0.5), y - 3.4), p2 = polar(0, 0, a, R - 0.4, y - 0.6);
    k.beam('silver', p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.32, 0.42); k.beam('silver', p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], 0.26, 0.36);
    if (i % 2 === 0) { const l = polar(0, 0, a, R - 0.6, y - 0.6); hang(k, l[0], l[1], l[2], 1.4, i % 4 === 0); }
  }
  // the Speaker's dais under the bough, with a moon gate behind it
  {
    const a = -0.42, c = polar(0, 0, a, 17.8, y);
    for (const [r, h] of [[3.7, 0.2], [3.05, 0.4], [2.4, 0.6]] as const) { k.log('silver', c[0], y - 0.05, c[2], c[0], y + h, c[2], r, { seg: 28, solid: true }); ring(k, 'bronze', c[0], c[2], r + 0.02, y + h - 0.05, y + h - 0.005, 28); }
    k.box('moon', c[0], y + 0.612, c[2], 1.1, 0.01, 0.06, { yaw: a, solid: false }); k.box('moon', c[0], y + 0.612, c[2], 0.06, 0.01, 1.1, { yaw: a, solid: false });
    k.anchor('npc:speaker', c[0] - S(a) * 0.4, c[2] - C(a) * 0.4, y + 0.6);
    // the moon gate: two tall carved posts and a pointed arch, a ring of moon beads inside
    const g = polar(0, 0, a, 14.95, y); const tx = C(a), tz = -S(a);
    for (const s of [-1, 1]) {
      const f: V3 = [g[0] + tx * s * 2.1, y, g[2] + tz * s * 2.1];
      k.log('silver', f[0], y - 0.05, f[2], f[0], y + 4.2, f[2], 0.16, { seg: 8, r2: 0.12 }); k.collider(f[0], y + 2, f[2], 0.34, 4, 0.34);
      const m: V3 = [g[0] + tx * s * 1.3, y + 5.6, g[2] + tz * s * 1.3];
      k.beam('silver', f[0], y + 4.2, f[2], m[0], m[1], m[2], 0.16, 0.2); k.beam('silver', m[0], m[1], m[2], g[0], y + 6.3, g[2], 0.14, 0.18);
      hang(k, f[0] - tx * s * 0.45, y + 4.15, f[2] - tz * s * 0.45, 0.6, true);
      leaf(k, [g[0], y + 6.3, g[2]], a + Math.PI / 2 * s, 0.35, 3.2, 1.5, 0.1, 0.3);
    }
    for (let i = 0; i < 16; i++) { const f = (i / 16) * TAU; bead(k, g[0] + tx * S(f) * 1.25, y + 3.2 + C(f) * 1.25, g[2] + tz * S(f) * 1.25, true, 0.09); }
    k.lamp(g[0], y + 3.2, g[2], 0x9fe8ff, 12, 16, 0.02);
  }
  // pavilions on the horns, lamp posts round the rim, banners at the bridgeheads
  pavilion(k, ...xz(polar(0, 0, 0.6, 18.6, y)), 2.8, 3.1, 6, 0.4, false);
  pavilion(k, ...xz(polar(0, 0, -0.86, 17.2, y)), 2.6, 3.0, 6, -0.2, true);
  // the plaza's people: one at each pavilion, one by the bench, a sentinel out on the rim
  { const A = (id: string, a: number, r: number): void => { const q = polar(0, 0, a, r, y); k.anchor('npc:' + id, q[0], q[2], y); };
    A('weaver', 0.67, 18.9); A('herbalist', -0.93, 17.5); A('songkeeper', 0.12, rB + 1.5); A('sentinel', lerp(PLAZA.a0, PLAZA.a1, 0.82), PLAZA.R(lerp(PLAZA.a0, PLAZA.a1, 0.82)) - 1.6); }
  for (let i = 0; i < 9; i++) {
    const a = lerp(PLAZA.a0 + 0.12, PLAZA.a1 - 0.1, (i + 0.5) / 9);
    if (P.plazaGaps.some((g) => Math.abs(a - g.a) * PLAZA.R(a) < g.hw + 1.4)) continue;
    const p = polar(0, 0, a, PLAZA.R(a) - 0.55, y); lampPost(k, p[0], y, p[2], a + Math.PI, i % 3 !== 1, 3.4);
  }
  for (const g of P.plazaGaps) for (const s of [-1, 1]) {
    const a = g.a + s * (g.hw + 0.35) / PLAZA.R(g.a); const p = polar(0, 0, a, PLAZA.R(a) - 0.5, y);
    k.log('silver', p[0], y - 0.05, p[2], p[0], y + 5.2, p[2], 0.07, { seg: 6, r2: 0.04 }); bead(k, p[0], y + 5.25, p[2], true, 0.1);
    // a swallow-tailed pennant from a short bronze arm
    const t0 = polar(0, 0, a, PLAZA.R(a) - 0.55, y + 4.95), t1 = polar(0, 0, a, PLAZA.R(a) - 1.35, y + 4.95);
    k.beam('bronze', t0[0], t0[1] + 0.04, t0[2], t1[0], t1[1] + 0.04, t1[2], 0.05, 0.05);
    const m0 = polar(0, 0, a, PLAZA.R(a) - 0.6, y + 2.0), m1 = polar(0, 0, a, PLAZA.R(a) - 1.3, y + 2.0), tip = polar(0, 0, a, PLAZA.R(a) - 0.95, y + 2.55);
    k.quad('silk', [t0, t1, m1, m0], true); k.tri('silk', [m0, tip, polar(0, 0, a, PLAZA.R(a) - 0.6, y + 1.35)]); k.tri('silk', [tip, m1, polar(0, 0, a, PLAZA.R(a) - 1.3, y + 1.35)]);
    bead(k, tip[0], y + 4.7, tip[2], true, 0.09);
  }
  // the flying stair up round the trunk
  ribbon(k, P.climb, 3.0, {
    lampEvery: 14,
    supports: (p, n) => {
      const a = Math.atan2(p[0], p[2]); const rt = heartR(p[1] - 6) * 0.98; const ri = Math.hypot(p[0], p[2]) - 1.4;
      const t0 = polar(0, 0, a, rt, p[1] - 6), q = polar(0, 0, a, ri, p[1] - 0.35);
      k.beam('silver', t0[0], t0[1], t0[2], q[0], q[1], q[2], 0.2, 0.26);
      const o = [p[0] + n[0] * 1.5, p[1] + 1.05, p[2] + n[1] * 1.5] as V3, o2 = [p[0] - n[0] * 1.5, p[1] + 1.05, p[2] - n[1] * 1.5] as V3;
      const outer = Math.hypot(o[0], o[2]) > Math.hypot(o2[0], o2[2]) ? o : o2;
      const up = polar(0, 0, a, heartR(p[1] + 9) * 0.99, p[1] + 9);
      k.log('rope', outer[0], outer[1], outer[2], up[0], up[1], up[2], 0.035, { seg: 4 });
    },
  });
  // the Crown Gate terrace and the door in the bark
  const yc = CREST.y; const rIc = heartR(yc) * 0.84; const rBc = heartR(yc) * 1.06 + 1.2;
  polarSlab(k, yc, CREST.a0, CREST.a1, rIc, () => CREST.R);
  bench(k, CREST.door + 0.38, CREST.a1 - 0.02, rBc, yc);
  {
    let run: V3[] = []; const K = Math.ceil((CREST.a1 - CREST.a0) / 0.06);
    for (let i = 0; i <= K; i++) run.push(polar(0, 0, lerp(CREST.a0, CREST.a1, i / K), CREST.R - 0.14, yc));
    rail(k, run); run = [];
    rail(k, [polar(0, 0, CREST.a1 - 0.008, rBc + 0.65, yc), polar(0, 0, CREST.a1 - 0.008, CREST.R - 0.14, yc)]);
    rail(k, [polar(0, 0, CREST.a0 + 0.008, heartR(yc) * 0.97, yc), polar(0, 0, CREST.a0 + 0.008, 12.9, yc)]);
    for (let i = 0; i <= 6; i++) { const a = lerp(CREST.a0 + 0.05, CREST.a1 - 0.05, i / 6); const p0 = polar(0, 0, a, heartR(yc - 9) * 0.98, yc - 9), p1 = polar(0, 0, a, CREST.R - 0.5, yc - 0.6); k.beam('silver', p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], 0.3, 0.38); }
    for (const a of [CREST.a0 + 0.3, CREST.a1 - 0.25]) { const p = polar(0, 0, a, CREST.R - 0.6, yc); lampPost(k, p[0], yc, p[2], a + Math.PI, true, 3.6); }
  }
  door(k, yc);
}
const xz = (p: V3): [number, number, number] => [p[0], p[1], p[2]];

function door(k: Kit, y: number): void {
  // a portal block stands proud of the bark (the Heartpine is not cut): a dark opening, a carved pointed frame
  const a = CREST.door; const [ox, oz] = heartC(y + 2); const rt = heartR(y + 2);
  const n: [number, number] = [S(a), C(a)], t: [number, number] = [C(a), -S(a)];
  const sx = ox + n[0] * rt, sz = oz + n[1] * rt;
  const W = 3.0, Hs = 3.5, Ha = 5.0, Wo = W / 2 + 0.7, Ho = Ha + 1.1, D0 = 0.6, F = 1.4, B = -0.8;
  const P3 = (u: number, v: number, d: number): V3 => [sx + t[0] * u + n[0] * d, y + v, sz + t[1] * u + n[1] * d];
  // the darkness
  k.quad('black', [P3(-W / 2, 0, D0), P3(W / 2, 0, D0), P3(W / 2, Hs, D0), P3(-W / 2, Hs, D0)]);
  k.tri('black', [P3(-W / 2, Hs, D0), P3(W / 2, Hs, D0), P3(0, Ha, D0)], false);
  // block faces round the opening
  k.quad('dark', [P3(-Wo, 0, F), P3(-W / 2, 0, F), P3(-W / 2, Hs, F), P3(-Wo, Hs, F)]);
  k.quad('dark', [P3(W / 2, 0, F), P3(Wo, 0, F), P3(Wo, Hs, F), P3(W / 2, Hs, F)]);
  k.quad('dark', [P3(-Wo, Hs, F), P3(-W / 2, Hs, F), P3(0, Ha, F), P3(0, Ho, F)]);
  k.quad('dark', [P3(W / 2, Hs, F), P3(Wo, Hs, F), P3(0, Ho, F), P3(0, Ha, F)]);
  for (const sg of [-1, 1]) {
    const u = sg * Wo, ui = (sg * W) / 2;
    k.quad('dark', [P3(u, 0, B), P3(u, 0, F), P3(u, Hs, F), P3(u, Hs, B)], true);
    k.quad('dark', [P3(u, Hs, B), P3(u, Hs, F), P3(0, Ho, F), P3(0, Ho, B)], true);
    k.quad('dark', [P3(ui, 0, D0), P3(ui, 0, F), P3(ui, Hs, F), P3(ui, Hs, D0)], true);
    k.quad('dark', [P3(ui, Hs, D0), P3(ui, Hs, F), P3(0, Ha, F), P3(0, Ha, D0)], true);
  }
  k.quad('floor', [P3(-W / 2, 0.03, F), P3(W / 2, 0.03, F), P3(W / 2, 0.03, D0), P3(-W / 2, 0.03, D0)]);
  // carved frame: posts, pointed arch, an outer hood moulding, keystone
  for (const sg of [-1, 1]) {
    const f = P3(sg * (W / 2 + 0.2), 0, F + 0.12), top = P3(sg * (W / 2 + 0.2), Hs, F + 0.12);
    k.beam('silver', f[0], f[1] - 0.05, f[2], top[0], top[1], top[2], 0.38, 0.3);
    const m = P3(sg * (W / 2 + 0.05) * 0.55, Hs + (Ha - Hs) * 0.72 + 0.2, F + 0.12), ap = P3(0, Ha + 0.38, F + 0.12);
    k.beam('silver', top[0], top[1], top[2], m[0], m[1], m[2], 0.34, 0.3); k.beam('silver', m[0], m[1], m[2], ap[0], ap[1], ap[2], 0.32, 0.3);
    const o0 = P3(sg * Wo, 0, F + 0.06), o1 = P3(sg * Wo, Hs, F + 0.06), o2 = P3(sg * Wo * 0.5, Hs + (Ho - Hs) * 0.72, F + 0.06), o3 = P3(0, Ho + 0.1, F + 0.06);
    k.beam('silver', o0[0], o0[1], o0[2], o1[0], o1[1], o1[2], 0.2, 0.18); k.beam('silver', o1[0], o1[1], o1[2], o2[0], o2[1], o2[2], 0.2, 0.18); k.beam('silver', o2[0], o2[1], o2[2], o3[0], o3[1], o3[2], 0.2, 0.18);
    ring(k, 'bronze', o1[0], o1[2], 0.16, Hs - 0.1, Hs + 0.12, 8);
    const l = P3(sg * (Wo + 0.55), 3.4, F + 0.4); hang(k, l[0], l[1], l[2], 0.25, true);
    const b = P3(sg * (Wo + 0.4), 0, F + 0.9); k.log('bronze', b[0], y - 0.02, b[2], b[0], y + 1.1, b[2], 0.22, { seg: 8, r2: 0.34 }); k.box('moon', b[0], y + 1.11, b[2], 0.42, 0.04, 0.42, { yaw: a, solid: false }); k.lamp(b[0], y + 1.6, b[2], 0x9fe8ff, 10, 14, 0.05);
    k.collider(b[0], y + 0.55, b[2], 0.6, 1.1, 0.6, 'metal', a);
    const pc = P3(sg * (Wo + W / 2) / 2, Hs / 2, (B + F) / 2); k.collider(pc[0], pc[1], pc[2], Wo - W / 2, Hs + 0.2, F - B, 'wood', a);
  }
  const bc = P3(0, Ha / 2, D0 - 0.1); k.collider(bc[0], bc[1], bc[2], W, Ha, 0.2, 'wood', a);
  const key = P3(0, Ho + 0.25, F + 0.15); k.box('bronze', key[0], key[1], key[2], 0.5, 0.5, 0.25, { yaw: a, roll: Math.PI / 4, solid: false });
  // the sealed sigil glimmering in the dark
  for (let i = 0; i < 24; i++) { const f = (i / 24) * TAU; const q = P3(S(f) * 0.85, Hs - 1.3 + C(f) * 0.85, D0 + 0.04); bead(k, q[0], q[1], q[2], true, 0.06); }
  for (let i = 0; i < 6; i++) { const f = (i / 6) * TAU + 0.26; const q = P3(S(f) * 0.42, Hs - 1.3 + C(f) * 0.42, D0 + 0.04); bead(k, q[0], q[1], q[2], true, 0.09); }
  k.lamp(sx + n[0] * 2.2, y + 2.4, sz + n[1] * 2.2, 0x9fe8ff, 9, 10, 0.04);
  const sill = P3(0, 0.08, F + 0.6); k.box('floor', sill[0], sill[1], sill[2], W + 1.6, 0.16, 1.2, { yaw: a });
}

// ------------------------------------------------------------------------------------------------
// Set dressing for the named decks
function onDeck(d: Deck, a: number, r: number): V3 { return dpt(d, a, r); }
/** The angle nearest `want` where a prop of half-width `half` at radius `r` keeps clear of the stairs. */
function freeAt(d: Deck, want: number, r: number, half: number): number {
  const hw = Math.asin(Math.min(0.99, half / r)) + 0.05;
  const ok = (a: number): boolean => !d.busy.some(([b0, b1]) => Math.abs(wrap(a - (b0 + b1) / 2)) < (b1 - b0) / 2 + hw);
  for (let k = 0; k < 64; k++) for (const sg of [1, -1]) { const a = want + sg * k * 0.05; if (ok(a)) return a; }
  return want;
}

function shelf(k: Kit, x: number, y: number, z: number, yaw: number): void {
  const c = C(yaw), s = S(yaw);
  k.box('dark', x, y + 1.15, z, 1.7, 2.3, 0.5, { yaw });
  for (let l = 0; l < 4; l++) {
    const yy = y + 0.35 + l * 0.52; const fx = x + s * 0.27, fz = z + c * 0.27;
    k.box('silver', fx, yy - 0.04, fz, 1.6, 0.05, 0.1, { yaw, solid: false });
    for (let i = 0; i < 7; i++) {
      if (rnd() < 0.18) continue; const u = -0.68 + i * 0.226 + (rnd() - 0.5) * 0.04; const px = fx + c * u, pz = fz - s * u; const r = 0.05 + rnd() * 0.02;
      k.log(rnd() < 0.8 ? 'silk' : 'bronze', px - s * 0.18, yy + r, pz - c * 0.18, px + s * 0.08, yy + r, pz + c * 0.08, r, { seg: 5 });
    }
  }
  k.box('bronze', x, y + 2.33, z, 1.78, 0.06, 0.56, { yaw, solid: false });
}

function dressArchive(k: Kit, d: Deck): void {
  const a = Math.atan2(d.cx - MANA.x, d.cz - MANA.z); const c = onDeck(d, a, 8.6); const R = 3.9;
  pavilion(k, c[0], d.y, c[2], R, 3.5, 8, a + Math.PI / 8, false);
  for (let i = 0; i < 5; i++) { const f = a + Math.PI + (i - 2) * 0.62; const p = polar(c[0], c[2], f, 3.25, d.y); shelf(k, p[0], d.y, p[2], f + Math.PI); }
  k.box('silver', c[0], d.y + 0.78, c[2], 1.8, 0.07, 0.9, { yaw: a }); k.collider(c[0], d.y + 0.4, c[2], 1.8, 0.8, 0.9, 'wood', a);
  for (const s of [-1, 1]) for (const e of [-1, 1]) { const p = polar(c[0], c[2], a + Math.PI / 2, s * 0.75, d.y); const q = polar(p[0], p[2], a, e * 0.35, d.y); k.log('silver', q[0], d.y, q[2], q[0], d.y + 0.76, q[2], 0.04, { seg: 5 }); }
  for (let i = 0; i < 4; i++) { const p = polar(c[0], c[2], a + Math.PI / 2, -0.6 + i * 0.4, d.y + 0.82); k.box(i % 2 ? 'silk' : 'dark', p[0], p[1] + 0.03, p[2], 0.3, 0.06, 0.22, { yaw: a + i, solid: false }); }
  lantern(k, c[0], d.y + 1.0, c[2], false, 0.7);
  const lec = polar(c[0], c[2], a, 1.8, d.y); k.log('silver', lec[0], d.y, lec[2], lec[0], d.y + 1.05, lec[2], 0.06, { seg: 6 }); k.box('dark', lec[0], d.y + 1.1, lec[2], 0.6, 0.05, 0.45, { yaw: a, pitch: 0.4, solid: false });
  k.anchor('npc:archivist', ...ax(polar(c[0], c[2], a, 1.0, d.y)));
  k.anchor('bench:archive', ...ax(polar(c[0], c[2], a + Math.PI / 2, 1.6, d.y)));   // lane V: the table is the hunter's bench (src/game/hobby)
  for (let i = 0; i < 3; i++) { const p = polar(c[0], c[2], a + Math.PI + (i - 1) * 1.2, 1.4, d.y + 2.6); bead(k, p[0], p[1], p[2], true, 0.14); }
}
const ax = (p: V3): [number, number, number] => [p[0], p[2], p[1]];

function dressMoonwell(k: Kit, d: Deck): void {
  const a = Math.atan2(d.cx - MANA.x, d.cz - MANA.z); const c = onDeck(d, a, 10.0); const R = 3.3;
  k.log('silver', c[0], d.y - 0.05, c[2], c[0], d.y + 0.62, c[2], R, { seg: 32, solid: true });
  // the moon-glass orb that keeps the well alight
  k.log('moon', c[0], d.y + 1.3, c[2], c[0], d.y + 1.75, c[2], 0.05, { seg: 10, r2: 0.05 }); k.log('moon', c[0], d.y + 1.38, c[2], c[0], d.y + 1.68, c[2], 0.26, { seg: 10 });
  for (let i = 0; i < 3; i++) { const f = (i / 3) * TAU; const p = polar(c[0], c[2], f, R - 0.2, d.y + 0.64); const q = polar(c[0], c[2], f, 0.32, d.y + 1.52); k.beam('bronze', p[0], p[1], p[2], q[0], q[1], q[2], 0.035, 0.035); }
  ring(k, 'bronze', c[0], c[2], R + 0.04, d.y + 0.58, d.y + 0.66, 32);
  k.log('moonpool', c[0], d.y + 0.5, c[2], c[0], d.y + 0.64, c[2], R - 0.35, { seg: 32 });
  for (let i = 0; i < 6; i++) {
    const f = a + (i / 6) * TAU + 0.26; const p = polar(c[0], c[2], f, R + 0.55, d.y);
    k.log('silver', p[0], d.y - 0.05, p[2], p[0], d.y + 2.6, p[2], 0.07, { seg: 6, r2: 0.04 });
    const q = polar(c[0], c[2], f, R - 0.25, d.y + 2.9); k.beam('silver', p[0], d.y + 2.6, p[2], q[0], q[1], q[2], 0.05, 0.06);
    hang(k, q[0], q[1], q[2], 0.45, true, i % 2 === 0);
  }
  for (let i = 0; i < 24; i++) { const f = (i / 24) * TAU; const p = polar(c[0], c[2], f, R - 0.12, d.y + 0.645); bead(k, p[0], p[1], p[2], true, 0.06); }
  k.lamp(c[0], d.y + 1.6, c[2], 0x8fdcff, 14, 18, 0.06);
  for (const s of [-1, 1]) leaf(k, polar(c[0], c[2], a + Math.PI + s * 0.9, R + 0.9, d.y + 3.4), a + s * 0.9, 0.3, 3.6, 2.2);
}

function dressWardpost(k: Kit, d: Deck): void {
  const a = Math.atan2(d.cx - MANA.x, d.cz - MANA.z); const c = onDeck(d, a, 8.6);
  pavilion(k, c[0], d.y, c[2], 2.8, 3.0, 5, a, true);
  // weapon racks facing out over the forest
  for (const off of [-0.55, -0.3, 0.3, 0.55]) {
    const p = onDeck(d, a + off, d.rOut - 3.1); const yaw = a + off;
    const cx = C(yaw), sx = S(yaw);
    for (const e of [-1, 1]) k.log('silver', p[0] + cx * e * 0.8, d.y, p[2] - sx * e * 0.8, p[0] + cx * e * 0.8, d.y + 1.7, p[2] - sx * e * 0.8, 0.05, { seg: 5 });
    k.beam('silver', p[0] - cx * 0.85, d.y + 1.6, p[2] + sx * 0.85, p[0] + cx * 0.85, d.y + 1.6, p[2] - sx * 0.85, 0.06, 0.06);
    k.beam('silver', p[0] - cx * 0.85, d.y + 0.35, p[2] + sx * 0.85, p[0] + cx * 0.85, d.y + 0.35, p[2] - sx * 0.85, 0.06, 0.06);
    for (let i = 0; i < 4; i++) {
      const u = -0.6 + i * 0.4; const bx = p[0] + cx * u, bz = p[2] - sx * u;
      if (off < 0) { // longbows: a curved stave and its string
        const t0: V3 = [bx, d.y + 0.3, bz], t1: V3 = [bx + sx * 0.18, d.y + 1.0, bz + cx * 0.18], t2: V3 = [bx, d.y + 1.75, bz];
        k.beam('dark', t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], 0.035, 0.04); k.beam('dark', t1[0], t1[1], t1[2], t2[0], t2[1], t2[2], 0.035, 0.04);
        k.log('rope', t0[0], t0[1], t0[2], t2[0], t2[1], t2[2], 0.006, { seg: 3 });
      } else { // spears with leaf blades
        k.log('silver', bx, d.y + 0.05, bz, bx + sx * 0.06, d.y + 2.1, bz + cx * 0.06, 0.025, { seg: 4 });
        k.box('bronze', bx + sx * 0.065, d.y + 2.25, bz + cx * 0.065, 0.08, 0.3, 0.015, { yaw, solid: false });
      }
    }
    k.collider(p[0], d.y + 0.9, p[2], 1.8, 1.8, 0.4, 'wood', yaw);
  }
  // round shields on the guard pavilion posts, a brazier
  for (let i = 0; i < 5; i++) { const f = a + ((i + 0.5) / 5) * TAU; const p = polar(c[0], c[2], f, 2.95, d.y + 1.5); k.log('silver', p[0] - S(f) * 0.04, p[1], p[2] - C(f) * 0.04, p[0] + S(f) * 0.04, p[1], p[2] + C(f) * 0.04, 0.42, { seg: 12 }); k.log('bronze', p[0] + S(f) * 0.04, p[1], p[2] + C(f) * 0.04, p[0] + S(f) * 0.09, p[1], p[2] + C(f) * 0.09, 0.12, { seg: 8 }); }
  const b = onDeck(d, a + 1.0, 8.0); k.log('bronze', b[0], d.y, b[2], b[0], d.y + 0.9, b[2], 0.26, { seg: 8, r2: 0.42 }); k.box('glow', b[0], d.y + 0.92, b[2], 0.5, 0.06, 0.5, { solid: false }); k.lamp(b[0], d.y + 1.5, b[2], 0xffa050, 12, 14, 0.25); k.collider(b[0], d.y + 0.45, b[2], 0.8, 0.9, 0.8, 'metal');
  k.fires.push({ x: b[0], y: d.y + 1.0, z: b[2], size: 0.5 });
  k.anchor('npc:sorrel', ...ax(polar(c[0], c[2], a + Math.PI, 3.6, d.y)));
}

function dressAerie(k: Kit, d: Deck): void {
  const a = d.rot + Math.PI; const c = onDeck(d, a, 7.0); const R = 2.0;
  // the nest: a woven ring of sticks and a soft bed of down
  for (let i = 0; i < 46; i++) {
    const f = (i / 46) * TAU + rnd() * 0.2, r = R + (rnd() - 0.5) * 0.5, l = 1.2 + rnd() * 1.2, h = 0.15 + rnd() * 0.55;
    const p = polar(c[0], c[2], f, r, d.y + h); const q = polar(p[0], p[2], f + 1.3 + rnd() * 0.6, l, d.y + h + (rnd() - 0.4) * 0.4);
    k.log('bark', p[0], p[1], p[2], q[0], q[1], q[2], 0.04 + rnd() * 0.04, { seg: 4 });
  }
  // the bowl: an outer wall of woven bark, a rim, the inner slope down to a bed of pale down
  const C3 = (r: number, y: number): [V3, number] => [[c[0], d.y + y, c[2]], r];
  frustum(k, 'bark', ...C3(R + 0.5, -0.02), ...C3(R + 0.28, 0.82), 20); frustum(k, 'bark', ...C3(R + 0.28, 0.82), ...C3(R - 0.1, 0.82), 20);
  frustum(k, 'bark', ...C3(R - 0.1, 0.82), ...C3(R - 0.75, 0.32), 20); frustum(k, 'silk', ...C3(R - 0.75, 0.32), ...C3(0.02, 0.38), 20);
  // the bowl's wall as drawn (lane N): sixteen staves whose outer faces lie on the wall at knee height
  // (R + 0.38), corners and all inside it; eight wider boxes stuck out 0.15 m past the drawn base and
  // left the ring walk a 0.74 m slot against the rail posts, which wedged the hunter
  for (let i = 0; i < 16; i++) { const f = (i / 16) * TAU; const p = polar(c[0], c[2], f, R + 0.13, d.y + 0.45); k.collider(p[0], p[1], p[2], 2 * (R + 0.13) * Math.tan(Math.PI / 16) + 0.04, 0.9, 0.5, 'wood', f); }
  for (let i = 0; i < 3; i++) { const p = polar(c[0], c[2], i * 2.1, 0.6, d.y + 0.3); k.log('moon', p[0], p[1] + 0.04, p[2], p[0], p[1] + 0.34, p[2], 0.15, { seg: 8, r2: 0.07 }); }
  // owl perches out over the void
  for (const off of [-0.5, 0.5, 1.3]) { const p = onDeck(d, a + off, d.rOut - 0.4); const q = onDeck(d, a + off, d.rOut + 1.6); k.log('silver', p[0], d.y + 1.0, p[2], q[0], d.y + 1.6, q[2], 0.06, { seg: 5 }); k.beam('silver', q[0] - 0.35, d.y + 1.6, q[2], q[0] + 0.35, d.y + 1.6, q[2], 0.06, 0.06); }
  leaf(k, polar(c[0], c[2], a, -2.4, d.y + 3.9), a, 0.18, 4.6, 3.0);
  for (const s of [-1, 1]) { const p = polar(c[0], c[2], a + s * 1.4, 1.4, d.y); k.log('silver', p[0], d.y, p[2], p[0], d.y + 3.7, p[2], 0.07, { seg: 6 }); }
  hang(k, c[0], d.y + 3.4, c[2], 0.4, true);
}

function dressHighbough(k: Kit, d: Deck): void {
  const a = freeAt(d, d.rot + Math.PI, 7.5, 2.4); const c = onDeck(d, a, 7.5);
  pavilion(k, c[0], d.y, c[2], 2.1, 2.8, 6, a, true);
  const t = onDeck(d, a + 0.9, 7.6); k.log('silver', t[0], d.y, t[2], t[0], d.y + 1.2, t[2], 0.06, { seg: 5 }); k.log('bronze', t[0] - 0.4, d.y + 1.35, t[2], t[0] + 0.5, d.y + 1.55, t[2] + 0.1, 0.07, { seg: 8, r2: 0.05 });
  const b = onDeck(d, a - 0.9, 7.6); k.log('bronze', b[0], d.y, b[2], b[0], d.y + 1.6, b[2], 0.09, { seg: 6 }); k.log('moon', b[0], d.y + 1.6, b[2], b[0], d.y + 2.1, b[2], 0.22, { seg: 8, r2: 0.05 }); k.lamp(b[0], d.y + 1.9, b[2], 0x9fe8ff, 14, 20, 0.05); k.collider(b[0], d.y + 0.8, b[2], 0.3, 1.6, 0.3, 'metal');
}

function stall(k: Kit, p: V3, yaw: number, warm: boolean): void {
  const c = C(yaw), s = S(yaw);
  k.box('silver', p[0], p[1] + 0.5, p[2], 2.4, 1.0, 0.7, { yaw }); k.box('bronze', p[0], p[1] + 1.02, p[2], 2.5, 0.04, 0.78, { yaw, solid: false });
  for (const e of [-1, 1]) { const q: V3 = [p[0] + c * e * 1.15 - s * 0.55, p[1], p[2] - s * e * 1.15 - c * 0.55]; k.log('silver', q[0], q[1], q[2], q[0], q[1] + 2.4, q[2], 0.05, { seg: 5 }); }
  leaf(k, [p[0] - s * 0.7, p[1] + 2.6, p[2] - c * 0.7], yaw, 0.2, 2.4, 2.8, 0.1, 0.3);
  for (let i = 0; i < 5; i++) { const u = -0.9 + i * 0.45; k.box(i % 2 ? 'silk' : 'bronze', p[0] + c * u, p[1] + 1.12, p[2] - s * u, 0.28, 0.16, 0.28, { yaw: yaw + i, solid: false }); }
  hang(k, p[0] - s * 0.55, p[1] + 2.35, p[2] - c * 0.55, 0.25, !warm);
}

function dressLanterns(k: Kit, d: Deck): void {
  // the lantern-wrights: a frame hung with lanterns of every colour of light
  const a = Math.atan2(d.cx - MANA.x, d.cz - MANA.z); const c = onDeck(d, a, 7.2);
  pavilion(k, c[0], d.y, c[2], 2.2, 3.0, 6, a, false);
  for (let i = 0; i < 9; i++) { const f = (i / 9) * TAU; const p = polar(c[0], c[2], f, 1.6, d.y + 2.7); hang(k, p[0], p[1], p[2], 0.3 + (i % 3) * 0.25, i % 2 === 0, i % 3 === 0); }
  k.box('silver', c[0], d.y + 0.45, c[2], 1.4, 0.9, 0.7, { yaw: a });
}

function dressGeneric(k: Kit, d: Deck, P: Plan): void {
  const a = d.rot + Math.PI + 0.4;
  if (d.id === 'g6a') { stall(k, onDeck(d, a, 8.2), a + Math.PI, true); stall(k, onDeck(d, a + 0.65, 8.2), a + 0.65 + Math.PI, false); }
  else if (d.id === 'g7a') {
    // weavers: silk banners on a tall frame
    const c = onDeck(d, a, 8.0); const yaw = a + Math.PI / 2; const cx = C(yaw), sx = S(yaw);
    for (const e of [-1, 1]) { k.log('silver', c[0] + cx * e * 1.6, d.y, c[2] - sx * e * 1.6, c[0] + cx * e * 1.6, d.y + 3.6, c[2] - sx * e * 1.6, 0.07, { seg: 6 }); k.collider(c[0] + cx * e * 1.6, d.y + 1.8, c[2] - sx * e * 1.6, 0.2, 3.6, 0.2); }
    k.beam('silver', c[0] - cx * 1.8, d.y + 3.5, c[2] + sx * 1.8, c[0] + cx * 1.8, d.y + 3.5, c[2] - sx * 1.8, 0.08, 0.1);
    for (let i = 0; i < 4; i++) { const u = -1.2 + i * 0.8; const top: V3 = [c[0] + cx * u, d.y + 3.45, c[2] - sx * u]; k.quad('silk', [[top[0] - cx * 0.3, top[1], top[2] + sx * 0.3], [top[0] + cx * 0.3, top[1], top[2] - sx * 0.3], [top[0] + cx * 0.22, top[1] - 2.6 - i * 0.2, top[2] - sx * 0.22], [top[0] - cx * 0.22, top[1] - 2.6 - i * 0.2, top[2] + sx * 0.22]], true); }
  } else if (d.id === 'g3a') {
    // welcome: two benches and a leaf canopy by the lift
    const p = onDeck(d, P.dock.a + 0.75, 8.0); leaf(k, [p[0], d.y + 3.6, p[2]], P.dock.a + Math.PI, 0.25, 4.0, 3.0);
    for (const s of [-1, 1]) { const q = onDeck(d, P.dock.a + 0.75 + s * 0.28, 8.3); k.box('silver', q[0], d.y + 0.44, q[2], 1.6, 0.08, 0.5, { yaw: P.dock.a + 0.75 + Math.PI / 2 }); k.box('dark', q[0], d.y + 0.2, q[2], 1.4, 0.4, 0.3, { yaw: P.dock.a + 0.75 + Math.PI / 2, solid: false }); }
  } else if (d.id === 'g2a' || d.id === 'g4a' || d.id === 'g8a') {
    if (d.id === 'g8a') dressLanterns(k, d);
    else { const f = freeAt(d, a, 7.5, 2.4); pavilion(k, ...xz(onDeck(d, f, 7.5)), 2.1, 2.8, 5, f, d.id === 'g4a'); }
  }
}

// ------------------------------------------------------------------------------------------------
// Lift: base station in the clearing, guide cables, the dock gantry
function lift(kb: Kit, kd: Kit, P: Plan): void {
  const s = P.liftStart, d = P.dock.p; const a = P.dock.a;
  const hx = d[0] - s[0], hz = d[2] - s[2], hl = Math.hypot(hx, hz); const sx = hz / hl, sz = -hx / hl; // sideways
  // the landing dais in the clearing is built with the other ground sites; here only the cable anchors beside it
  for (const e of [-1, 1]) {
    const f: V3 = [s[0] + sx * e * 2.35, s[1], s[2] + sz * e * 2.35];
    kb.log('bronze', f[0], s[1] - 0.4, f[2], f[0], s[1] + 1.1, f[2], 0.2, { seg: 8, r2: 0.12 });
    kb.log('bronze', f[0], s[1] + 1.0, f[2], f[0], s[1] + 1.25, f[2], 0.17, { seg: 8, r2: 0.05 });
    kb.collider(f[0], s[1] + 0.55, f[2], 0.4, 1.3, 0.4, 'metal');
  }
  // guide cables up to the dock
  for (const e of [-1, 1]) kb.log('rope', s[0] + sx * e * 2.35, s[1] + 1.15, s[2] + sz * e * 2.35, d[0] + sx * e * 1.95, d[1] + 5.4, d[2] + sz * e * 1.95, 0.035, { seg: 5 });
  // dock gantry on the deck edge, out over the void
  const n: [number, number] = [S(a), C(a)], t: [number, number] = [C(a), -S(a)];
  for (const e of [-1, 1]) {
    const f: V3 = [d[0] - n[0] * 1.95 + t[0] * e * 2.05, d[1], d[2] - n[1] * 1.95 + t[1] * e * 2.05];
    kd.log('silver', f[0], d[1] - 0.4, f[2], f[0], d[1] + 6.0, f[2], 0.15, { seg: 8, r2: 0.1 }); kd.collider(f[0], d[1] + 2.8, f[2], 0.3, 6, 0.3);
    const o: V3 = [d[0] + n[0] * 0.2 + t[0] * e * 1.95, d[1] + 5.4, d[2] + n[1] * 0.2 + t[1] * e * 1.95];
    kd.beam('silver', f[0], d[1] + 5.8, f[2], o[0], o[1] + 0.2, o[2], 0.12, 0.16);
    kd.log('bronze', o[0] - n[0] * 0.18, o[1], o[2] - n[1] * 0.18, o[0] + n[0] * 0.18, o[1], o[2] + n[1] * 0.18, 0.3, { seg: 12 });
    hang(kd, f[0] + n[0] * 0.3, d[1] + 5.3, f[2] + n[1] * 0.3, 0.35, true);
  }
  kd.beam('silver', d[0] - n[0] * 1.95 - t[0] * 2.3, d[1] + 6.0, d[2] - n[1] * 1.95 - t[1] * 2.3, d[0] - n[0] * 1.95 + t[0] * 2.3, d[1] + 6.0, d[2] - n[1] * 1.95 + t[1] * 2.3, 0.18, 0.24);
  // a bronze threshold strip where the platform meets the deck
  const th: V3 = [d[0] - n[0] * 1.76, d[1] + 0.005, d[2] - n[1] * 1.76]; kd.box('bronze', th[0], th[1], th[2], 3.6, 0.012, 0.12, { yaw: a, solid: false });
}

function zipGantry(k: Kit, p: V3, a: number, cool: boolean): void {
  const t: [number, number] = [C(a), -S(a)];
  for (const e of [-1, 1]) {
    const f: V3 = [p[0] + t[0] * e * 1.25, p[1], p[2] + t[1] * e * 1.25];
    k.log('silver', f[0], p[1] - 0.05, f[2], f[0], p[1] + 3.9, f[2], 0.1, { seg: 6, r2: 0.07 }); k.collider(f[0], p[1] + 1.9, f[2], 0.22, 3.9, 0.22);
    hang(k, f[0], p[1] + 3.5, f[2], 0.35, cool);
  }
  k.beam('silver', p[0] - t[0] * 1.45, p[1] + 3.75, p[2] - t[1] * 1.45, p[0] + t[0] * 1.45, p[1] + 3.75, p[2] + t[1] * 1.45, 0.14, 0.18);
  k.log('bronze', p[0] - S(a) * 0.15, p[1] + 3.35, p[2] - C(a) * 0.15, p[0] + S(a) * 0.15, p[1] + 3.35, p[2] + C(a) * 0.15, 0.22, { seg: 10 });
  leaf(k, [p[0], p[1] + 4.1, p[2]], a + Math.PI, 0.25, 2.8, 2.6);
}

function zipline(k: Kit, z: ZipDef): void {
  for (let i = 0; i + 1 < z.pts.length; i++) { const a = z.pts[i], b = z.pts[i + 1]; k.log('rope', a[0], a[1], a[2], b[0], b[1], b[2], 0.035, { seg: 4 }); if (i % 3 === 1) bead(k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.08, (a[2] + b[2]) / 2, true, 0.06); }
}

// ------------------------------------------------------------------------------------------------
export function buildCanopy(physics: Physics, lamps: Lamps): THREE.Group {
  const P = plan(); fillPublic();
  const root = new THREE.Group(); root.name = 'canopy';
  const kits = new Map<string, Kit>(); const K = (id: string): Kit => { let k = kits.get(id); if (!k) { k = new Kit(0, 0, 0, 0); kits.set(id, k); } return k; };
  // giants: sleeve, decks, stairs
  for (const g of P.giants) {
    const ds = [...P.decks.values()].filter((d) => d.g === g.i); if (!ds.length) continue;
    sleeve(K(ds[0].kit), physics, g, P.rc[g.i], ds[0].y - 0.4, ds[ds.length - 1].y + 1.4, ds.map((d) => d.y));
  }
  for (const d of P.decks.values()) deck(K(d.kit), d, P);
  for (const s of P.stairs) spiral(K(s.kit), s);
  for (const b of P.bridges) bridge(K(b.kit), b);
  plazaAndClimb(K('heart'), P);
  // platform pavilions on the two bridge islands
  for (const id of ['be', 'bw']) {
    const d = P.decks.get(id)!; const k = K('heart');
    pavilion(k, d.cx, d.y, d.cz, 2.3, 3.2, 6, 0.3, id === 'be');
    for (let i = 0; i < 6; i++) { const a = 0.3 + ((i + 0.5) / 6) * TAU; const p = dpt(d, a, 2.3, 0); k.box('silver', p[0], d.y + 0.44, p[2], 1.1, 0.08, 0.42, { yaw: a + Math.PI / 2, solid: false }); }
    // stays up to the bough overhead
    const top: V3 = id === 'be' ? [58, 168, 24] : [-60, 158.4, 4];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.2; const p = dpt(d, a, d.rOut - 0.25, 1.0); k.log('rope', p[0], p[1], p[2], top[0], top[1], top[2], 0.04, { seg: 4 }); }
  }
  dressArchive(K('south'), P.decks.get('g0a')!);
  dressMoonwell(K('east'), P.decks.get('g1a')!);
  dressWardpost(K('north'), P.decks.get('g5a')!);
  dressAerie(K('east'), P.decks.get('g2c')!);
  dressHighbough(K('north'), P.decks.get('g4c')!);
  for (const d of P.decks.values()) dressGeneric(K(d.kit), d, P);
  // zips
  for (const z of P.zips) {
    const L = P.decks.get(z.launch.d)!; zipGantry(K(L.kit), z.launch.p, z.launch.a, true); zipline(K(L.kit), z);
    const landA = z.land.d ? Math.atan2(z.land.p[0] - P.decks.get(z.land.d)!.cx, z.land.p[2] - P.decks.get(z.land.d)!.cz) : z.land.a;
    zipGantry(K(z.land.d ? P.decks.get(z.land.d)!.kit : 'heart'), z.land.p, landA, false);
  }
  lift(K('liftbase'), K('east'), P);
  let tris = 0;
  for (const [id, k] of kits) {
    lamps.add(k.lamps, k.fires, k.smokes);
    const g = k.finish(physics, 'canopy_' + id);
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) tris += (m.geometry.index?.count ?? 0) / 3; });
    root.add(g);
  }
  placeCanopyLocs();
  (window as unknown as Record<string, unknown>).__canopy = { routes: canopyRoutes, zips: CANOPY_ZIPS, lift: LIFT_PATH, locs: P.locs, tris, materials: new Set(root.children.flatMap((c) => c.children.map((m) => m.name.split(':')[1]))).size, plan: P };
  return root;
}

// ------------------------------------------------------------------------------------------------
// Map
let MAP: HTMLCanvasElement | null = null;
/** Painted top-down map of Silverbough over the whole zone (north = -z up). */
export function canopyMap(): HTMLCanvasElement {
  if (MAP) return MAP;
  const P = plan(); fillPublic();
  const N = 1024, k = N / (WORLD_HALF * 2);
  const c = MAP = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d')!;
  const X = (x: number): number => (x + WORLD_HALF) * k, Y = (z: number): number => (z + WORLD_HALF) * k;
  // the forest far below, sunk into shadow
  g.filter = 'saturate(0.5) brightness(0.56) blur(1.5px)'; g.drawImage(baseMap(), 0, 0, N, N); g.filter = 'none';
  g.fillStyle = 'rgba(16,24,22,0.25)'; g.fillRect(0, 0, N, N);
  // crowns
  for (const gt of P.giants) { const gr = g.createRadialGradient(X(gt.x), Y(gt.z), 2, X(gt.x), Y(gt.z), 30 * k); gr.addColorStop(0, 'rgba(44,66,48,0.75)'); gr.addColorStop(1, 'rgba(44,66,48,0)'); g.fillStyle = gr; g.beginPath(); g.arc(X(gt.x), Y(gt.z), 30 * k, 0, TAU); g.fill(); }
  { const gr = g.createRadialGradient(X(0), Y(0), 10 * k, X(0), Y(0), 95 * k); gr.addColorStop(0, 'rgba(48,70,46,0.7)'); gr.addColorStop(1, 'rgba(48,70,46,0)'); g.fillStyle = gr; g.beginPath(); g.arc(X(0), Y(0), 95 * k, 0, TAU); g.fill(); }
  const DECK = '#d9d6c4', EDGE = 'rgba(30,34,28,0.9)', GLOW = 'rgba(159,232,255,0.85)';
  // bridges and the climb
  g.lineCap = 'round'; g.lineJoin = 'round';
  const path = (pts: V3[]): void => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(X(p[0]), Y(p[2])) : g.moveTo(X(p[0]), Y(p[2])))); };
  for (const pass of [0, 1]) {
    g.strokeStyle = pass ? DECK : EDGE; g.lineWidth = (pass ? 2.3 : 4.2) * k;
    for (const b of P.bridges) path([b.a, b.b]), g.stroke();
    path(P.climb); g.stroke();
  }
  g.setLineDash([2 * k, 3 * k]); g.strokeStyle = GLOW; g.lineWidth = 1.2;
  for (const b of P.bridges) { path([b.a, b.b]); g.stroke(); }
  g.setLineDash([]);
  // decks
  const poly = (d: Deck, r: number): void => { g.beginPath(); for (let j = 0; j <= d.n; j++) { const p = dpt(d, d.rot + (j / d.n) * TAU, r); if (j) g.lineTo(X(p[0]), Y(p[2])); else g.moveTo(X(p[0]), Y(p[2])); } g.closePath(); };
  const decks = [...P.decks.values()].sort((a, b) => a.y - b.y);
  for (const d of decks) {
    poly(d, d.rOut); g.fillStyle = EDGE; g.fill(); poly(d, d.rOut - 0.6); g.fillStyle = d.top && !d.base ? '#ebe7d6' : DECK; g.fill();
    g.strokeStyle = 'rgba(120,110,80,0.6)'; g.lineWidth = 1; g.stroke();
  }
  for (const gt of P.giants) if (P.rc[gt.i]) { g.fillStyle = '#4b3a28'; g.beginPath(); g.arc(X(gt.x), Y(gt.z), P.rc[gt.i] * k, 0, TAU); g.fill(); g.strokeStyle = '#b9853e'; g.lineWidth = 1.2; g.stroke(); }
  // plaza and gate terrace
  const slab = (y: number, a0: number, a1: number, rIn: number, Rf: (a: number) => number): void => {
    g.beginPath(); for (let i = 0; i <= 40; i++) { const a = lerp(a0, a1, i / 40); const p = polar(0, 0, a, Rf(a), 0); if (i) g.lineTo(X(p[0]), Y(p[2])); else g.moveTo(X(p[0]), Y(p[2])); }
    for (let i = 40; i >= 0; i--) { const a = lerp(a0, a1, i / 40); const p = polar(0, 0, a, rIn, 0); g.lineTo(X(p[0]), Y(p[2])); }
    g.closePath(); g.fillStyle = DECK; g.fill(); g.strokeStyle = EDGE; g.lineWidth = 1.6; g.stroke(); void y;
  };
  slab(PLAZA.y, PLAZA.a0, PLAZA.a1, heartR(PLAZA.y) * 0.95, PLAZA.R);
  slab(CREST.y, CREST.a0, CREST.a1, heartR(CREST.y) * 0.95, () => CREST.R);
  { const gr = g.createRadialGradient(X(0), Y(0), 2, X(0), Y(0), heartR(PLAZA.y) * k); gr.addColorStop(0, '#3a2c1c'); gr.addColorStop(0.85, '#4f3c26'); gr.addColorStop(1, '#e3c27a'); g.fillStyle = gr; g.beginPath(); g.arc(X(0), Y(0), heartR(PLAZA.y) * k, 0, TAU); g.fill(); }
  // ziplines and the lift
  g.setLineDash([5, 4]); g.strokeStyle = GLOW; g.lineWidth = 1.6;
  for (const z of P.zips) { path(z.pts); g.stroke(); }
  path([P.liftStart, P.dock.p]); g.strokeStyle = 'rgba(227,194,122,0.9)'; g.stroke(); g.setLineDash([]);
  g.fillStyle = '#e3c27a'; g.beginPath(); g.arc(X(P.liftStart[0]), Y(P.liftStart[2]), 4, 0, TAU); g.fill();
  // lanterns: a scatter of cool points along every walk
  g.fillStyle = 'rgba(190,240,255,0.9)';
  for (const r of P.routes) for (let i = 0; i < r.pts.length; i += 9) { const p = r.pts[i]; g.beginPath(); g.arc(X(p[0]), Y(p[2]), 1.1, 0, TAU); g.fill(); }
  // names
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
  const label = (text: string, x: number, z: number, size: number, dy: number): void => {
    g.font = `600 ${size}px ${SERIF}`; g.strokeStyle = 'rgba(8,10,8,0.85)'; g.lineWidth = 3.2; g.strokeText(text, X(x), Y(z) + dy); g.fillStyle = '#f1ecdf'; g.fillText(text, X(x), Y(z) + dy);
  };
  const names = PLACE_NAMES as Record<string, string>;
  for (const id in P.locs) {
    const l = P.locs[id]; const dx = l[0], dz = l[2];
    g.save(); g.translate(X(dx), Y(dz)); g.rotate(Math.PI / 4); g.fillStyle = 'rgba(20,22,18,0.9)'; g.strokeStyle = '#9fe8ff'; g.lineWidth = 1.3; g.fillRect(-3, -3, 6, 6); g.strokeRect(-3, -3, 6, 6); g.restore();
    const n = names[id] ?? id; const below = id === 'crowngate' || id === 'bridge_e' || id === 'bridge_w' ? -12 : 12;
    label(n, dx, dz, id === 'plaza' ? 15 : 12, below);
  }
  label('The Heartpine', 0, -24, 13, 0);
  return c;
}
