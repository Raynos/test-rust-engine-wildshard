// The world stamp: a fingerprint of the solid world the hero walks in (docs/SAVES.md).
//
// A save carries the stamp of the world it was written in. On load, a saved position is
// trusted only when the stamp matches the world just built; any other stamp (a remaster
// grew a rock, moved a ledge, raised the ground) and the hero starts at the quest's
// designed respawn instead. Nobody bumps it by hand: it is computed from the built
// geometry itself, every static Rapier collider (shape, size, place, mesh data), plus
// any ground the game samples outside Rapier. Change the world and the stamp changes.
//
// Take it once, right after the world is built and BEFORE a save is applied, so it never
// depends on where the hero stands or what the save unlocked.
//
// Left out on purpose: sensors, disabled colliders, colliders on a body that moves (dynamic or
// kinematic: mobs, platforms, the boat), and whatever `skip` names. A character controller's own
// collider usually has NO body (it is moved by hand), so it looks static: pass `skip` to leave it
// out (e.g. by its collision group), or the stamp follows the hero around.
// collisionGroups() is read for `skip` only.

/** The slice of a Rapier collider this reads (structural, so any rapier3d-compat version fits). */
export interface StampCollider {
  isSensor(): boolean;
  isEnabled(): boolean;
  parent(): { isFixed(): boolean } | null;
  shapeType(): number;
  translation(): { x: number; y: number; z: number };
  rotation(): { x: number; y: number; z: number; w: number };
  halfExtents(): { x: number; y: number; z: number } | null;
  radius(): number;
  halfHeight(): number;
  roundRadius(): number;
  vertices(): Float32Array;
  indices(): Uint32Array | null | undefined;
  heightfieldHeights(): Float32Array;
  heightfieldScale(): { x: number; y: number; z: number } | null;
  heightfieldNRows(): number;
  heightfieldNCols(): number;
  collisionGroups(): number;
}
export interface StampWorld { colliders: { forEach(f: (c: StampCollider) => void): void } }

/** Ground (or water, or a kill floor) the game samples outside Rapier: sampled on a grid. */
export interface StampField {
  minX: number; maxX: number; minZ: number; maxZ: number;
  /** grid cells per side (default 64, so 65 x 65 samples) */
  n?: number;
  sample(x: number, z: number): number;
}

// Rapier's ShapeType numbers (stable across 0.12 .. 0.21)
const BALL = 0, CUBOID = 1, CAPSULE = 2, SEGMENT = 3, POLYLINE = 4, TRIANGLE = 5, TRIMESH = 6, HEIGHTFIELD = 7,
  CONVEX = 9, CYLINDER = 10, CONE = 11, ROUND_CUBOID = 12, ROUND_TRIANGLE = 13, ROUND_CYLINDER = 14, ROUND_CONE = 15,
  ROUND_CONVEX = 16;

/** Two independent 32-bit FNV-1a style lanes fed with integers. */
class Hash {
  private a = 0x811c9dc5 | 0;
  private b = 0x01000193 ^ 0x5bd1e995;
  int(v: number): void {
    v |= 0;
    this.a = Math.imul(this.a ^ v, 0x01000193);
    this.b = Math.imul(this.b ^ ((v << 7) | (v >>> 25)), 0x5bd1e995) ^ (this.b >>> 15);
  }
  /** a length in metres, to the centimetre */
  cm(v: number): void { this.int(Number.isFinite(v) ? Math.round(v * 100) : 0x7fffffff); }
  str(s: string): void { for (let i = 0; i < s.length; i++) this.int(s.charCodeAt(i)); this.int(s.length); }
  hex(): string { return (this.a >>> 0).toString(16).padStart(8, '0') + (this.b >>> 0).toString(16).padStart(8, '0'); }
}

function colliderHash(c: StampCollider): string {
  const h = new Hash(), type = c.shapeType();
  h.int(type);
  const t = c.translation();
  h.cm(t.x); h.cm(t.y); h.cm(t.z);
  let q = c.rotation();
  if (q.w < 0) q = { x: -q.x, y: -q.y, z: -q.z, w: -q.w }; // q and -q are the same turn
  for (const v of [q.x, q.y, q.z, q.w]) h.int(Math.round(v * 1e4));
  switch (type) {
    case BALL: h.cm(c.radius()); break;
    case CUBOID: case ROUND_CUBOID: { const e = c.halfExtents(); if (e) { h.cm(e.x); h.cm(e.y); h.cm(e.z); } break; }
    case CAPSULE: case CYLINDER: case CONE: case ROUND_CYLINDER: case ROUND_CONE: h.cm(c.radius()); h.cm(c.halfHeight()); break;
    case HEIGHTFIELD: {
      const s = c.heightfieldScale();
      if (s) { h.cm(s.x); h.cm(s.y); h.cm(s.z); }
      h.int(c.heightfieldNRows()); h.int(c.heightfieldNCols());
      for (const v of c.heightfieldHeights()) h.int(Math.round(v * 1000));
      break;
    }
    case TRIMESH: case POLYLINE: case CONVEX: case ROUND_CONVEX: case SEGMENT: case TRIANGLE: case ROUND_TRIANGLE: {
      const vs = c.vertices();
      h.int(vs.length);
      for (const v of vs) h.cm(v);
      const ix = type === TRIMESH || type === POLYLINE ? c.indices() : null;
      if (ix) { h.int(ix.length); for (const i of ix) h.int(i); }
      break;
    }
    default: break; // compound / voxels / half-space: type and pose only
  }
  if (type >= ROUND_CUBOID && type <= ROUND_CONVEX) h.cm(c.roundRadius());
  return h.hex();
}

/**
 * The world's stamp: 16 hex digits. Same built world, same stamp; any static collider
 * added, removed, moved, turned or resized, or any sampled field changed, and it differs.
 * `salt`: bump only to force every saved position out on purpose (rarely needed).
 * `skip`: colliders that are not the world (the hero's own controller collider, a mob's).
 */
export function worldStamp(world: StampWorld, opts: { fields?: StampField[]; salt?: string; skip?: (c: StampCollider) => boolean } = {}): string {
  const parts: string[] = [];
  world.colliders.forEach((c) => {
    if (c.isSensor() || !c.isEnabled()) return;
    const body = c.parent();
    if (body && !body.isFixed()) return;
    if (opts.skip?.(c)) return;
    parts.push(colliderHash(c));
  });
  parts.sort(); // creation order does not shape the world
  const h = new Hash();
  h.str(opts.salt ?? '');
  h.int(parts.length);
  for (const p of parts) h.str(p);
  for (const f of opts.fields ?? []) {
    const n = f.n ?? 64;
    h.cm(f.minX); h.cm(f.maxX); h.cm(f.minZ); h.cm(f.maxZ); h.int(n);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      h.cm(f.sample(f.minX + ((f.maxX - f.minX) * i) / n, f.minZ + ((f.maxZ - f.minZ) * j) / n));
    }
  }
  return h.hex();
}
