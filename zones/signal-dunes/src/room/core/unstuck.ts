// Never stuck: the inside test, the reach test and the no-progress watch (docs/SAVES.md).
// The same file in every clean room; only the import of Rapier may differ.
//
// Rapier 0.21 has two blind spots that let a hero stand "on open ground" inside a solid:
//  - a point inside a closed TRIMESH reads as open: overlap tests and rays see only its surface
//    (boxes, cylinders and convex hulls are seen whole). insideMesh() counts ray crossings instead.
//  - a capsule never hits a HEIGHTFIELD in intersectionWithShape, even half sunk; a ball does.
//    Probe with balls.
// And whatever geometry a check cannot see, the NoProgressWatch sees the hero going nowhere.

import type RAPIER from '@dimforge/rapier3d-compat';

type Rapier = typeof RAPIER;
type World = RAPIER.World;
type Collider = RAPIER.Collider;
export interface P3 { x: number; y: number; z: number }

/** up and four level ways, each a little off the axes so no ray runs along a box's edge */
const DIRS: P3[] = [[0.0123, 1, 0.0071], [1, 0.0093, 0.0137], [-1, 0.0111, -0.0089], [0.0101, 0.0079, 1], [-0.0131, 0.0067, -1]]
  .map(([x, y, z]) => { const l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l }; });
/** of the five rays, this many crossing an odd number of faces means inside (one may graze an edge) */
const ODD = 4;

/**
 * The trimesh that (x, y, z) is inside, or null. Each of five rays counts, mesh by mesh, the faces it crosses
 * (cast, step 1 mm past the face, cast again) out to `reach` m; a mesh crossed an odd number of times by four of
 * the five rays holds the point. Counted per mesh, an open sheet the rays pass (a roof, a tread) cannot flip
 * the answer for another. `groups` and `filter` choose the meshes that count: leave out open surfaces that are
 * not volumes (a terrain surface).
 */
export function insideMesh(R: Rapier, world: World, x: number, y: number, z: number, groups?: number, filter?: (c: Collider) => boolean, reach = 60): Collider | null {
  // (a Ray keeps the very objects it is given: hand it copies, or setting its dir rewrites DIRS)
  const ray = new R.Ray({ x, y, z }, { ...DIRS[0] });
  const mesh = (c: Collider) => c.shapeType() === R.ShapeType.TriMesh && (!filter || filter(c));
  /** per mesh: how many rays crossed it an odd number of times so far */
  const odd = new Map<number, { c: Collider; n: number }>();
  const count = new Map<number, number>();
  for (let d = 0; d < DIRS.length; d++) {
    const D = DIRS[d];
    count.clear();
    let left = reach, hits = 0;
    ray.origin.x = x; ray.origin.y = y; ray.origin.z = z;
    ray.dir.x = D.x; ray.dir.y = D.y; ray.dir.z = D.z;
    while (hits < 64 && left > 0) {
      const h = world.castRay(ray, left, false, undefined, groups, undefined, undefined, mesh);
      if (!h) break;
      hits++;
      const k = h.collider.handle;
      count.set(k, (count.get(k) ?? 0) + 1);
      if (!odd.has(k)) odd.set(k, { c: h.collider, n: 0 });
      const t = h.timeOfImpact + 1e-3;
      ray.origin.x += D.x * t; ray.origin.y += D.y * t; ray.origin.z += D.z * t;
      left -= t;
    }
    for (const [k, n] of count) if (n % 2) odd.get(k)!.n++;
    // (no mesh can reach ODD odd rays with the rays left: outside)
    let best = 0;
    for (const e of odd.values()) best = Math.max(best, e.n);
    if (best + (DIRS.length - 1 - d) < ODD) return null;
  }
  for (const e of odd.values()) if (e.n >= ODD) return e.c;
  return null;
}

/** Add to `out` the handle of every collider a ball of radius r at (x, y, z) overlaps. */
export function overlapsInto(R: Rapier, world: World, x: number, y: number, z: number, r: number, groups: number | undefined, out: Set<number>): Set<number> {
  world.intersectionsWithShape({ x, y, z }, { x: 0, y: 0, z: 0, w: 1 }, new R.Ball(r), (c) => { out.add(c.handle); return true; }, undefined, groups);
  return out;
}

/** Nothing solid on the straight line from a to b, but the colliders in `skip` (the ones the hero stands in). */
export function lineClear(R: Rapier, world: World, a: P3, b: P3, groups: number | undefined, skip: ReadonlySet<number>): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
  if (L < 1e-4) return true;
  const ray = new R.Ray({ x: a.x, y: a.y, z: a.z }, { x: dx / L, y: dy / L, z: dz / L });
  return world.castRay(ray, L, true, undefined, groups, undefined, undefined, skip.size ? (c) => !skip.has(c.handle) : undefined) === null;
}


/**
 * The no-progress watch. It does not look at the geometry at all: it sees a body that is pushed (or jumps,
 * or wants to fall) and goes nowhere.
 *
 * A wall stops a body too, so going nowhere is not enough. What tells a trap from a wall: a wall lets the
 * body go some other way. A push is dead when the stick held one way for NO_PROGRESS.dead s moves the body
 * less than NO_PROGRESS.move m. The watch judges while the body stays within NO_PROGRESS.region m of where
 * it began (leaving that is progress: it starts over). Dead pushes at least NO_PROGRESS.spread apart (one
 * way, then back), with the stick held NO_PROGRESS.hold s in all: a trap. A player walking into a wall, a
 * fence or a corner has dead pushes within 90 degrees at most and is never moved; the way back or along is
 * open and walks out of the region. A jump that goes nowhere is never a trap by itself: jumping into a
 * wall, or under a leaning rock, rises nothing and the way back is open (break-it round three).
 */
export const NO_PROGRESS = {
  /** seconds pushed in the region before the watch judges */
  hold: 1.5,
  /** a push that moves the body less than this (m) is dead */
  move: 0.05,
  /** seconds one push must last to be judged */
  dead: 0.25,
  /** leaving this radius (m) round where the watch began is progress: it starts over */
  region: 0.2,
  /** a stick this far over is a push */
  push: 0.3,
  /** dead pushes at least this far apart (rad) are a trap (a corner's dead pushes span 90 degrees) */
  spread: (3 * Math.PI) / 4,
  /** a body pushed this long (s), and still as long, is not kept as a safe spot nor saved */
  suspect: 0.3,
} as const;

const SECTORS = 32;
const sectorOf = (x: number, z: number) => Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 1) * SECTORS) % SECTORS;

export class NoProgressWatch {
  /** seconds pushed (or jumping, or falling) since the body came into the region */
  held = 0;
  /** seconds since the body last moved NO_PROGRESS.move, input or not */
  still = 0;
  private readonly region = { x: NaN, y: NaN, z: NaN };
  private readonly at = { x: NaN, y: NaN, z: NaN };
  /** the push being judged: its sector, where it began, how long it has lasted */
  private readonly push = { k: -1, x: 0, y: 0, z: 0, t: 0 };
  private deadWays = 0;

  /**
   * One tick. `free`: the body moves by itself now (on foot, in the air or swimming; not scripted, mounted,
   * rooted, rolling or carried). (pushX, pushZ): the stick in world space. `jump`: a jump that really started
   * this tick (the controller gave it jump speed; never a press it refused).
   * `falling`: off the ground and wanting down.
   */
  step(dt: number, p: P3, free: boolean, pushX: number, pushZ: number, jump: boolean, falling: boolean): void {
    const R = this.region, A = this.at, N = NO_PROGRESS;
    if (!free || !(Math.hypot(p.x - R.x, p.y - R.y, p.z - R.z) <= N.region)) { this.reset(p); if (!free) return; }
    if (Math.hypot(p.x - A.x, p.y - A.y, p.z - A.z) > N.move) { A.x = p.x; A.y = p.y; A.z = p.z; this.still = 0; } else this.still += dt;
    // the push being judged: dead when held NO_PROGRESS.dead s with the body within NO_PROGRESS.move of where it began
    const P = this.push, pushing = Math.hypot(pushX, pushZ) > N.push;
    if (pushing) {
      const k = sectorOf(pushX, pushZ);
      if (k !== P.k || Math.hypot(p.x - P.x, p.y - P.y, p.z - P.z) > N.move) { P.k = k; P.x = p.x; P.y = p.y; P.z = p.z; P.t = 0; }
      if ((P.t += dt) >= N.dead) this.deadWays |= 1 << k;
    } else P.k = -1;
    if (pushing || jump || falling) this.held += dt;
  }

  /** start over from here (the body left the region, or was put somewhere) */
  reset(p: P3): void {
    const R = this.region, A = this.at;
    R.x = A.x = p.x; R.y = A.y = p.y; R.z = A.z = p.z;
    this.held = 0; this.still = 0; this.deadWays = 0;
    this.push.k = -1;
  }

  /** dead pushes at least NO_PROGRESS.spread apart: a trap, not a wall (a dead jump alone never is) */
  get tried(): boolean {
    const w = this.deadWays, need = Math.ceil((NO_PROGRESS.spread / (2 * Math.PI)) * SECTORS);
    for (let i = 0; i < SECTORS; i++) {
      if (!(w & (1 << i))) continue;
      for (let j = i + 1; j < SECTORS; j++) if (w & (1 << j) && Math.min(j - i, SECTORS - (j - i)) >= need) return true;
    }
    return false;
  }

  /** held long enough in the region, and either tried the ways out, or `embedded` (a geometric test agrees) with the body still */
  trapped(embedded: boolean): boolean { return this.held >= NO_PROGRESS.hold && (this.tried || (embedded && this.still >= NO_PROGRESS.dead)); }

  /** pushed and going nowhere for a moment: this spot is not kept as safe nor saved */
  get suspect(): boolean { return this.held >= NO_PROGRESS.suspect && this.still >= NO_PROGRESS.suspect; }
}
