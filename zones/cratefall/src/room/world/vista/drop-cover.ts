import type { Vector3 } from 'three';

/** Same half-extent and vertical offset as the freighter's Rapier box. */
export const DROP_HALF = 1.15, DROP_RISE = .95;
export interface DropCover {
  readonly x: number; readonly y: number; readonly z: number;
  readonly yaw: number;
  /** Drops too close to the player at touchdown are decorative. */
  readonly col: unknown;
  /** Half extents for timber retaining walls. Loose freight is square. */
  readonly halfX?: number; readonly halfZ?: number;
}
type Drops = readonly DropCover[] | undefined;
type Point = {x:number; y:number; z:number};

/** Segment against an axis-aligned box, after rotating into crate space.
 * Axes parallel to a face contribute no interval unless outside its slab. */
function crosses(x: number, z: number, dx: number, dz: number, h: number, hz: number, y = 0, dy = 0) {
  let lo = 0, hi = 1;
  if (Math.abs(dx) < 1e-7) { if (Math.abs(x) >= h) return false; }
  else {
    const a = (-h-x)/dx, b = (h-x)/dx;
    lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
  }
  if (Math.abs(dz) < 1e-7) { if (Math.abs(z) >= hz) return false; }
  else {
    const a = (-hz-z)/dz, b = (hz-z)/dz;
    lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
  }
  if (Math.abs(dy) < 1e-7) { if (Math.abs(y) >= DROP_HALF) return false; }
  else {
    const a = (-DROP_HALF-y)/dy, b = (DROP_HALF-y)/dy;
    lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
  }
  return lo < hi;
}

/** A drop between eye and target prevents a lock or a melee strike. */
export function dropBetween(drops: Drops, eye: Point, target: Point, height: number) {
  if (!drops?.length) return false;
  const dx = target.x-eye.x, dz = target.z-eye.z, dy = target.y+height-eye.y-1.2;
  for (const b of drops) {
    const x = eye.x-b.x, z = eye.z-b.z;
    if (!b.col || Math.abs(x) > Math.abs(dx)+1.64 || Math.abs(z) > Math.abs(dz)+1.64) continue;
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    if (crosses(c*x-s*z,s*x+c*z,c*dx-s*dz,s*dx+c*dz,b.halfX ?? DROP_HALF,b.halfZ ?? DROP_HALF,eye.y+1.2-b.y-DROP_RISE,dy)) return true;
  }
  return false;
}

/** Correct a chassis pushed into a crate by knockback, separation or a
 * fresh landing. Use rounded corners so contact slides around the timber. */
export function clearDrops(drops: Drops, p: Point, radius: number, lift = 0) {
  if (!drops?.length) return false;
  let moved = false;
  for (const b of drops) {
    const dx = p.x-b.x, dz = p.z-b.z;
    if (!b.col || Math.abs(dx) > 1.64+radius || Math.abs(dz) > 1.64+radius ||
      p.y+lift >= b.y+DROP_RISE+DROP_HALF) continue;
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    let x = c*dx-s*dz, z = s*dx+c*dz;
    const hx=b.halfX ?? DROP_HALF, hz=b.halfZ ?? DROP_HALF;
    const nx = x-Math.max(-hx,Math.min(hx,x));
    const nz = z-Math.max(-hz,Math.min(hz,z));
    const ds = nx*nx+nz*nz;
    if (ds >= radius*radius) continue;
    if (ds > 1e-8) {
      const k = (radius+.001)/Math.sqrt(ds)-1;
      x += nx*k; z += nz*k;
    } else if (hx-Math.abs(x)<hz-Math.abs(z)) x = (x<0 ? -1 : 1)*(hx+radius+.001);
    else z = (z<0 ? -1 : 1)*(hz+radius+.001);
    p.x = b.x+c*x+s*z; p.z = b.z-s*x+c*z;
    moved = true;
  }
  return moved;
}

/** Pick a visible corner on the shorter side of the nearest blocking drop.
 * The padded waypoint clears a moving shoulder before the robot turns back
 * toward its goal. Returning a direction preserves acceleration and gait. */
export function skirtDrop(drops: Drops, p: Point, goal: Point, radius: number, out: Vector3) {
  if (!drops?.length) return false;
  let nearest = (6+DROP_HALF+radius)**2;
  let found = false;
  for (const b of drops) {
    const px = p.x-b.x, pz = p.z-b.z, d2 = px*px+pz*pz;
    if (!b.col || d2 >= nearest || p.y > b.y+DROP_RISE+DROP_HALF) continue;
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw);
    const x = c*px-s*pz, z = s*px+c*pz;
    let gx = c*(goal.x-b.x)-s*(goal.z-b.z), gz = s*(goal.x-b.x)+c*(goal.z-b.z);
    const hx = (b.halfX ?? DROP_HALF)+radius, hz = (b.halfZ ?? DROP_HALF)+radius;
    // The hero can stand closer to a wall than a wide chassis. Score
    // corners against the reachable face. An interior goal would charge
    // every corner for a second turn and send the robot back to its own.
    if (Math.abs(gx)<hx && Math.abs(gz)<hz) {
      if (hx-Math.abs(gx)<hz-Math.abs(gz)) gx=gx<0 ? -hx : hx;
      else gz=gz<0 ? -hz : hz;
    }
    if (!crosses(x,z,gx-x,gz-z,hx,hz)) continue;
    const cornerX = hx+.19, cornerZ = hz+.19;
    let best = Infinity;
    for (let i=0; i<4; i++) {
      const sx = i&1 ? 1 : -1, sz = i&2 ? 1 : -1;
      // Eligible corners share the nearest face with this robot.
      if (x*sx < hx-.02 && z*sz < hz-.02 && (x*sx < 0 || z*sz < 0)) continue;
      const wx = sx*cornerX, wz = sz*cornerZ;
      const ax = wx-x, az = wz-z, step = Math.hypot(ax,az);
      if (step < .05) continue;
      // Opposite faces require a second corner. Include that edge in the
      // score so steering keeps its side even on a symmetric approach.
      let cost = step + Math.hypot(gx-wx,gz-wz);
      if (gx*sx < hx && gz*sz < hz) cost = step +
        Math.min(2*cornerX+Math.hypot(gx+wx,gz-wz),2*cornerZ+Math.hypot(gx-wx,gz+wz));
      if (cost >= best) continue;
      best = cost; nearest = d2; found = true;
      out.set((c*ax+s*az)/step,0,(-s*ax+c*az)/step);
    }
  }
  return found;
}
