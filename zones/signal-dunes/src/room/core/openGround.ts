// Open ground: may the hero stand here? (docs/SAVES.md)
//
// One rule used by everything that puts the hero somewhere: loading a save, resting, a respawn,
// every teleport, a camel's step-off, the motor's safety net and the Unstuck button. A spot is
// open ground when its numbers are finite, it is inside the play area, the hero's body there
// overlaps no solid (a slim capsule, the feet ball, the inside of a closed mesh), there is
// walkable ground under the feet within a short drop, it is not under the terrain (outside the
// Undercroft) and not deep in the Lastwater pool. `findOpenGround` searches rings outward (to
// ~10 m) for the nearest such spot; `reachFrom` keeps only spots the hero can walk to (no wall,
// gate or shell between).
//
// Rapier 0.21 is blind in two ways: a body wholly inside a closed trimesh touches nothing (it sees
// the skin only), and a capsule never touches the heightfield, even half sunk. So "inside a mesh"
// is a ray-crossing count per closed piece (meshAround), "under the ground" is a height test on the
// collider's own surface (landAt), and props are probed with balls and capsules, never the land.

import RAPIER from '@dimforge/rapier3d-compat';
import { G } from './g.ts';
import { GROUP, groups, raycastWorld } from './physics.ts';
import { lineClear, overlapsInto } from './unstuck.ts';
import { DUNGEON, PLAY_HALF } from '../world/zone.ts';
import { immersion } from '../world/waterLevel.ts';
import { PLAYER_MOTOR_TUNING } from '../entities/playerMotorTuning.ts';

/** The hero's capsule (the motor uses these numbers). */
export const HERO = {
  radius: 0.38,
  halfHeight: 0.51,
  /** Character-controller skin. */
  skin: 0.02,
  /** Capsule centre above the feet. */
  get feet() { return this.halfHeight + this.radius + this.skin; },
} as const;

export type SpotProblem = 'nan' | 'bounds' | 'buried' | 'solid' | 'no-ground' | 'steep' | 'water';

/** Highest the world goes / lowest the hero may be before the motor's kill floor. */
const TOP_Y = 250;
const MIN_Y = PLAYER_MOTOR_TUNING.killY + 10;
/** Walkable ground must be this close under the feet. */
const MAX_DROP = 1.2;
/** Deeper than this in the pool is not a place to put someone. */
const POOL_MAX_DEPTH = 0.6;
const STAND_NY = Math.cos((PLAYER_MOTOR_TUNING.maxWalkSlopeDeg * Math.PI) / 180);
/** Solid props only: the terrain is checked by height (it is a hollow sheet to Rapier). */
const QUERY_STATIC = groups(0xffff, GROUP.STATIC);
const QUERY_TERRAIN = groups(0xffff, GROUP.TERRAIN);
/** Feet this far under the land are buried (landAt: the collider's own height). */
export const UNDER_LAND = 0.3;
/** The feet ball: its radius, and its centre over the feet (0.1 m of sink in a prop touches). */
export const FEET_R = 0.2;
export const FEET_UP = 0.3;
/** A rescue spot this close needs no line of reach: no wall fits between. */
const REACH_NEAR = 0.9;
let feetBall: RAPIER.Ball | null = null;
const isHeightfield = (c: RAPIER.Collider) => c.shapeType() === RAPIER.ShapeType.HeightField;
const _n = { x: 0, y: 1, z: 0 };
const ID_ROT = { x: 0, y: 0, z: 0, w: 1 };
let probe: RAPIER.Capsule | null = null;

/** Inside the Undercroft's volume (the one place the hero is legitimately under the terrain). */
export function inUndercroft(x: number, y: number, z: number): boolean {
  return x > DUNGEON.min.x - 2 && x < DUNGEON.max.x + 2 && z > DUNGEON.min.z - 2 && z < DUNGEON.max.z + 2 &&
    y > DUNGEON.min.y - 4 && y < DUNGEON.max.y + 6;
}

/** Inside the play area (with a margin for the soft boundary). */
export function inBounds(x: number, y: number, z: number, margin = 0.5): boolean {
  return Math.abs(x) <= PLAY_HALF + margin && Math.abs(z) <= PLAY_HALF + margin && y >= MIN_Y && y <= TOP_Y;
}

/** First solid surface straight down from (x, fromY, z) within `len` m: its y and slope, or null. */
export function groundBelow(x: number, fromY: number, z: number, len: number): { y: number; ny: number } | null {
  let h = raycastWorld(x, fromY, z, 0, -1, 0, len);
  // Rapier 0.21 heightfield bug: a vertical ray a hair below a grid line misses it (see the motor).
  if (!h.hit) h = raycastWorld(x + 0.0021, fromY, z + 0.0013, 0, -1, 0, len);
  if (!h.hit) return null;
  const y = h.y;
  let ny = Math.abs(h.ny);
  const t = G.terrain;
  if (t && h.surface === 'heightfield' && Math.abs(y - t.heightAt(x, z)) < 0.35) {
    // On the terrain: the smooth analytic normal, as the motor reads it.
    t.normalAt(x, z, _n, 0.6);
    ny = _n.y;
  }
  return { y, ny };
}

/** The terrain collider's own height at (x, z) (a ray, not the bilinear `heightAt`: on a steep cell
 *  they differ by metres, on walkable ground by up to 0.22 m). */
export function landAt(x: number, z: number): number {
  const W = G.physics, t = G.terrain;
  if (!W) return t ? t.heightAt(x, z) : -Infinity;
  const top = TOP_Y + 50;
  const ray = new RAPIER.Ray({ x: x + 0.0021, y: top, z: z + 0.0013 }, { x: 0, y: -1, z: 0 });
  const h = W.castRay(ray, top - MIN_Y + 50, true, undefined, QUERY_TERRAIN, undefined, undefined, isHeightfield);
  return h ? top - h.timeOfImpact : (t ? t.heightAt(x, z) : -Infinity);
}

/** Feet more than UNDER_LAND under the terrain (outside the Undercroft, the one place below it). */
export function underLand(x: number, y: number, z: number): boolean {
  return !inUndercroft(x, y, z) && y < landAt(x, z) - UNDER_LAND;
}

/**
 * The closed static mesh (a boulder, a ruin block) the point is inside, or null. Rapier sees only a
 * trimesh's skin, so this counts ray crossings: of five rays (up and four level ways, each a little
 * off the axes), four that cross one closed piece an odd number of times mean inside. Counted per
 * closed piece of a mesh (a run of triangles whose every edge has two faces): the dressing meshes
 * here merge many pieces, and some are open (a rock sat in the sand with no bottom, a single-sided
 * wall, a cloth); their faces are passed through, so a roofless room or a rock's open skirt never
 * reads as inside, and an open sheet beside a rock never flips its count.
 */
export function meshAround(x: number, y: number, z: number): RAPIER.Collider | null {
  const W = G.physics;
  if (!W) return null;
  const odd = new Map<string, { c: RAPIER.Collider; n: number }>();
  const count = new Map<string, number>();
  const ray = new RAPIER.Ray({ x, y, z }, { x: 0, y: 1, z: 0 });
  for (let d = 0; d < MESH_DIRS.length; d++) {
    const D = MESH_DIRS[d];
    count.clear();
    ray.origin = { x, y, z };
    ray.dir = { x: D.x, y: D.y, z: D.z };
    let left = 60;
    for (let k = 0; k < 64 && left > 0; k++) {
      const h = W.castRayAndGetNormal(ray, left, false, undefined, QUERY_STATIC, undefined, undefined, isTrimesh);
      if (!h) break;
      const info = meshInfo(h.collider);
      let f = h.featureId ?? -1;
      // (parry numbers a triangle's back face after all the front faces in some builds)
      if (info && f >= info.comp.length && f < 2 * info.comp.length) f -= info.comp.length;
      if (info && f >= 0 && f < info.comp.length && info.closed[info.comp[f]]) {
        const key = `${h.collider.handle}:${info.comp[f]}`;
        count.set(key, (count.get(key) ?? 0) + 1);
        if (!odd.has(key)) odd.set(key, { c: h.collider, n: 0 });
      }
      const t = h.timeOfImpact + 1e-3;
      ray.origin = { x: ray.origin.x + D.x * t, y: ray.origin.y + D.y * t, z: ray.origin.z + D.z * t };
      left -= t;
    }
    for (const [k, n] of count) if (n % 2) odd.get(k)!.n++;
    let best = 0;
    for (const e of odd.values()) best = Math.max(best, e.n);
    if (best + (MESH_DIRS.length - 1 - d) < 4) return null; // no piece can reach four odd rays now
  }
  for (const e of odd.values()) if (e.n >= 4) return e.c;
  return null;
}

const MESH_DIRS = [[0.0123, 1, 0.0071], [1, 0.0093, 0.0137], [-1, 0.0111, -0.0089], [0.0101, 0.0079, 1], [-0.0131, 0.0067, -1]]
  .map(([x, y, z]) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; });
const isTrimesh = (c: RAPIER.Collider) => c.shapeType() === RAPIER.ShapeType.TriMesh;

/** Per static mesh: each triangle's piece (connected by welded vertices), and which pieces are closed. */
interface MeshInfo { comp: Int32Array; closed: Uint8Array }
const meshInfos = new Map<number, MeshInfo | null>();

function meshInfo(c: RAPIER.Collider): MeshInfo | null {
  const h = c.handle;
  let info = meshInfos.get(h);
  if (info !== undefined) return info;
  info = buildMeshInfo(c.vertices(), c.indices());
  meshInfos.set(h, info);
  return info;
}

function buildMeshInfo(v: Float32Array | null | undefined, ix: Uint32Array | null | undefined): MeshInfo | null {
  if (!v || !ix || ix.length < 3) return null;
  // Weld vertices at 1 mm (pieces often repeat a corner per face).
  const weld = new Int32Array(v.length / 3);
  const ids = new Map<string, number>();
  for (let i = 0; i < weld.length; i++) {
    const k = `${Math.round(v[i * 3] * 1000)},${Math.round(v[i * 3 + 1] * 1000)},${Math.round(v[i * 3 + 2] * 1000)}`;
    let id = ids.get(k);
    if (id === undefined) { id = ids.size; ids.set(k, id); }
    weld[i] = id;
  }
  const parent = new Int32Array(ids.size).map((_, i) => i);
  const find = (a: number): number => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const nt = (ix.length / 3) | 0;
  const edges = new Map<number, number>();
  const n = ids.size;
  const edgeKey = (a: number, b: number) => (a < b ? a * n + b : b * n + a);
  for (let t = 0; t < nt; t++) {
    const a = weld[ix[t * 3]], b = weld[ix[t * 3 + 1]], c = weld[ix[t * 3 + 2]];
    parent[find(b)] = find(a);
    parent[find(c)] = find(a);
    for (const k of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) edges.set(k, (edges.get(k) ?? 0) + 1);
  }
  const comp = new Int32Array(nt);
  const closed = new Uint8Array(n).fill(1);
  for (let t = 0; t < nt; t++) {
    const a = weld[ix[t * 3]], b = weld[ix[t * 3 + 1]], c = weld[ix[t * 3 + 2]];
    const r = find(a);
    comp[t] = r;
    if (edges.get(edgeKey(a, b)) !== 2 || edges.get(edgeKey(b, c)) !== 2 || edges.get(edgeKey(c, a)) !== 2) closed[r] = 0;
  }
  return { comp, closed };
}

/** The feet ball (FEET_R, FEET_UP over the feet, inside the capsule) is in a solid prop: feet sunk. */
export function feetSunk(x: number, y: number, z: number): boolean {
  const W = G.physics;
  if (!W) return false;
  feetBall ??= new RAPIER.Ball(FEET_R);
  return W.intersectionWithShape({ x, y: y + FEET_UP, z }, ID_ROT, feetBall, undefined, QUERY_STATIC) !== null;
}

/** A body with its feet at (x, y, z) has a solid prop in it: not open. A slim capsule where the
 *  hero's stands and one lifted 0.12 m, and the feet ball. Rapier sees a mesh's skin only: see
 *  meshAround for its inside. */
export function propOverlap(x: number, y: number, z: number): boolean {
  return bodyPenetrated(x, y + HERO.feet, z) || slimBody(x, y + HERO.feet + 0.12, z);
}

/**
 * Something solid is in the hero's body (its capsule centre at (x, cy, z)): a capsule 6 cm inside
 * the hero's own, or the feet ball. The motor's controller never lets a prop that close by itself,
 * so a touch here is a body held in a solid, not one leaning on a wall or standing on a slope.
 */
export function bodyPenetrated(x: number, cy: number, z: number): boolean {
  return slimBody(x, cy, z) || feetSunk(x, cy - HERO.feet, z);
}

function slimBody(x: number, cy: number, z: number): boolean {
  const W = G.physics;
  if (!W) return false;
  probe ??= new RAPIER.Capsule(HERO.halfHeight, HERO.radius - 0.06);
  let hit = false;
  W.intersectionsWithShape({ x, y: cy, z }, ID_ROT, probe, () => { hit = true; return false; }, undefined, QUERY_STATIC);
  return hit;
}

/** Does a hero body standing with its feet at (x, y, z) overlap a solid (body, feet, or inside a mesh)? */
export function bodyBlocked(x: number, y: number, z: number): boolean {
  // A single open surface covers the dormant mountain. Old saves inside it
  // must escape that solid, even when standing exactly on the terrain floor.
  if (y+.08 < (G.ridge?.surface(x,z) ?? -Infinity)) return true;
  return propOverlap(x, y, z) || meshAround(x, y + 0.9, z) !== null;
}

/** In a solid or under the land: a body here is held, whatever the ground under it. */
export function embeddedAt(x: number, y: number, z: number): boolean {
  if (!Number.isFinite(x + y + z)) return false;
  return underLand(x, y, z) || bodyBlocked(x, y, z);
}

/** The solids a body with its feet at (x, y, z) stands in: a way out of them is not a wall. */
export function embeddingOf(x: number, y: number, z: number): Set<number> {
  const W = G.physics, s = new Set<number>();
  if (!W) return s;
  overlapsInto(RAPIER, W, x, y + FEET_UP, z, FEET_R, QUERY_STATIC, s);
  overlapsInto(RAPIER, W, x, y + HERO.radius + 0.08, z, HERO.radius - 0.02, QUERY_STATIC, s);
  overlapsInto(RAPIER, W, x, y + 1.4, z, HERO.radius - 0.02, QUERY_STATIC, s);
  if (y+.08 < (G.ridge?.surface(x,z) ?? -Infinity)) s.add(G.ridge.handle);
  const m = meshAround(x, y + 0.9, z);
  if (m) s.add(m.handle);
  return s;
}

/**
 * A body with its feet at `from` can get to `to`: nothing solid (a wall, a gate, a door, a shell) on
 * the line at the knees and the chest, but the solids it stands in. The terrain is left out (a
 * rescue from under the sand goes up through it). A spot within REACH_NEAR m needs no line: no wall
 * fits between.
 */
export function reachable(from: Spot, to: Spot, skip: ReadonlySet<number> = embeddingOf(from.x, from.y, from.z)): boolean {
  if (Math.hypot(to.x - from.x, to.z - from.z) <= REACH_NEAR) return true;
  const W = G.physics;
  if (!W) return true;
  for (const h of [0.6, 1.4]) {
    if (!lineClear(RAPIER, W, { x: from.x, y: from.y + h, z: from.z }, { x: to.x, y: to.y + h, z: to.z }, QUERY_STATIC, skip)) return false;
  }
  return true;
}

/** An `accept` for findOpenGround: only spots a body with its feet at `from` can reach. */
export function reachFrom(from: Spot): (s: Spot) => boolean {
  const f = { x: from.x, y: from.y, z: from.z };
  const skip = embeddingOf(f.x, f.y, f.z);
  return (s) => reachable(f, s, skip);
}

/** Why a hero with feet at (x, y, z) could not stand there, or null if it is open ground. */
export function spotProblem(x: number, y: number, z: number): SpotProblem | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return 'nan';
  if (!inBounds(x, y, z)) return 'bounds';
  if (underLand(x, y, z)) return 'buried';
  if (bodyBlocked(x, y, z)) return 'solid';
  const g = groundBelow(x, y + 0.5, z, 0.5 + MAX_DROP);
  if (!g) return 'no-ground';
  if (g.ny < STAND_NY) return 'steep';
  if (Math.abs(g.y - y) > 0.05 && bodyBlocked(x, g.y, z)) return 'solid';
  if (immersion(x,g.y,z,G.terrain)>POOL_MAX_DEPTH) return 'water';
  return null;
}

export function isOpenGround(x: number, y: number, z: number): boolean {
  return spotProblem(x, y, z) === null;
}

/** The ground a hero would stand on at (x, z), looking from a little above `yRef`. */
export function groundNear(x: number, z: number, yRef: number): number | null {
  const t = G.terrain;
  const under = inUndercroft(x, yRef, z);
  const g = groundBelow(x, yRef + 2.5, z, 8);
  if (g && (under || !t || g.y >= t.heightAt(x, z) - 0.3)) return g.y;
  if (!under && t) {
    // Searching from under the ground (or over a drop): stand on the surface instead.
    const th = t.heightAt(x, z);
    const s = groundBelow(x, th + 2.5, z, 4);
    return s ? s.y : th;
  }
  return null;
}

export interface Spot { x: number; y: number; z: number }

/** Open ground on the terrain itself (not on a rock or a roof): for things placed at terrain height. */
export function onTerrain(s: Spot): boolean {
  const t = G.terrain;
  return !t || Math.abs(s.y - t.heightAt(s.x, s.z)) < 0.4;
}

/**
 * Nearest open ground to (x, y, z): the spot itself if it is open, else rings outward to `maxR`
 * metres (`minR` skips spots closer than that: an Unstuck press that should move the hero).
 * Null if nothing within reach is open.
 */
export function findOpenGround(
  x: number, y: number, z: number, maxR = 10, minR = 0, accept?: (s: Spot) => boolean,
): Spot | null {
  const ok = (sx: number, sy: number, sz: number) => isOpenGround(sx, sy, sz) && (!accept || accept({ x: sx, y: sy, z: sz }));
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const yRef = Number.isFinite(y) ? y : (G.terrain?.heightAt(x, z) ?? 0);
  if (minR <= 0) {
    const gy = groundNear(x, z, yRef);
    if (gy !== null && Math.abs(gy - yRef) < 3 && ok(x, gy, z)) return { x, y: gy + 0.02, z };
  }
  const start = Math.max(0.75, minR);
  for (let r = start; r <= maxR + 1e-6; r += r < 3 ? 0.75 : 1) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.9));
    const a0 = r * 1.7; // stagger the rings so the spokes do not line up
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI * 2;
      const cx = x + Math.cos(a) * r, cz = z + Math.sin(a) * r;
      const gy = groundNear(cx, cz, yRef);
      if (gy === null) continue;
      if (ok(cx, gy, cz)) return { x: cx, y: gy + 0.02, z: cz };
    }
  }
  return null;
}
