// Hinged doors on the forest floor: a leaf that swings on its hinge, with a collider that moves with it
// (posed kinematically each frame it turns: the character is a kinematic controller that reads collider
// poses, so no rigid body is needed). It opens away from whoever opens it, eases open and shut, holds
// still rather than sweep into anyone, gives way when walked into, and shuts itself when left alone.
// The kit builds them (Kit.hinge, src/world/kit.ts); main.ts drives them and shows the prompt.
// The rules as numbers are in ./swing.ts.
import type * as THREE from 'three';
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { doorShut, doorSwing } from '../../cuts/audio.ts';
import { SWING, awayFrom, ease, pressing, sweeps } from './swing.ts';
import type { Leaf } from './swing.ts';

export interface Hinge extends Leaf {
  id: string;
  /** floor height at the hinge, and the leaf's height */
  y: number; h: number;
  /** open angle now, and where it is going (0 = shut) */
  a: number; target: number;
  /** seconds with nobody near while open */
  idle: number;
  pivot: THREE.Object3D;
  handle: number;
  /** a wall-thick box filling the doorway, solid only while the door is shut (-1: none) */
  plug: number;
  physics: Physics;
}

/** Every hinged door built (read-only outside this module). */
export const HINGES: Hinge[] = [];

const _q = { x: 0, y: 0, z: 0, w: 1 };
function pose(d: Hinge): void {
  const yaw = d.yaw + d.a, c = Math.cos(yaw), s = Math.sin(yaw);
  d.pivot.rotation.y = yaw;
  _q.y = Math.sin(yaw / 2); _q.w = Math.cos(yaw / 2);
  d.physics.moveCollider(d.handle, d.hx + c * d.w / 2, d.y + d.h / 2, d.hz - s * d.w / 2, _q);
  if (d.plug >= 0) d.physics.setEnabled(d.plug, d.a === 0 && d.target === 0);
}

/** Register a built door: its pivot (already placed at the hinge) and its collider. */
export function addHinge(physics: Physics, id: string, pivot: THREE.Object3D, hx: number, y: number, hz: number, yaw: number, w: number, h: number, t: number, label: string): Hinge {
  const was = physics.label; physics.label = label;
  const handle = physics.addBox(hx, y + h / 2, hz, w / 2, h / 2, t / 2, undefined, 'wood', Layer.World);
  physics.label = was; physics.moving.add(handle);
  const d: Hinge = { id, hx, hz, yaw, w, t, y, h, a: 0, target: 0, idle: 0, pivot, handle, plug: -1, physics };
  pose(d); HINGES.push(d);
  return d;
}

/** The doorway's middle (where the leaf's centre is when shut). */
export function doorwayOf(d: Hinge, out: { x: number; y: number; z: number }): typeof out {
  out.x = d.hx + Math.cos(d.yaw) * d.w / 2; out.y = d.y; out.z = d.hz - Math.sin(d.yaw) * d.w / 2;
  return out;
}

const _c = { x: 0, y: 0, z: 0 };
const near = (d: Hinge, x: number, y: number, z: number, r: number): boolean => { doorwayOf(d, _c); return Math.abs(y - d.y) < 1.6 && Math.hypot(x - _c.x, z - _c.z) < r; };

/** The door whose prompt shows for a hunter standing at (x, y, z), or null. */
export function nearestHinge(x: number, y: number, z: number): Hinge | null {
  let best: Hinge | null = null, bd: number = SWING.reach;
  for (const d of HINGES) { if (!near(d, x, y, z, SWING.reach)) continue; const dd = Math.hypot(x - _c.x, z - _c.z); if (dd < bd) { bd = dd; best = d; } }
  return best;
}

function sound(d: Hinge, open: boolean): void {
  doorwayOf(d, _c);
  doorSwing(d.id, { x: _c.x, y: _c.y + 1.2, z: _c.z }, open);   // the creak, as long as the swing (src/audio/doors.ts)
}

/** Open (away from (x, z)) or shut, as the prompt asks. */
export function toggleHinge(d: Hinge, x: number, z: number): void {
  if (d.target !== 0) { d.target = 0; sound(d, false); }
  else { d.target = awayFrom(d, x, z); d.idle = 0; sound(d, true); }
  pose(d);
}

/** Set a door's angle at once (tests, a save); it stays there. */
export function setHinge(d: Hinge, a: number): void { d.a = a; d.target = a; d.idle = 0; pose(d); }

/** Is the door shut (or nearly)? */
export const isShut = (d: Hinge): boolean => Math.abs(d.a) < 0.05 && d.target === 0;

/**
 * Each frame: a hunter at feet (x, y, z) of radius r, walking along the unit (wx, wz) (0, 0 when
 * still), whose last move was stopped by collider `blockedBy` (-1 none). A door walked into opens away
 * from the hunter; an open door left alone shuts; no leaf ever turns into the hunter.
 */
export function updateHinges(dt: number, x: number, y: number, z: number, r: number, wx: number, wz: number, blockedBy: number): void {
  for (const d of HINGES) {
    const close = near(d, x, y, z, SWING.nearby + d.w);
    if (!close && d.a === 0 && d.target === 0) continue;
    const level = Math.abs(y - d.y) < 1.6;
    // walked into, or walked at: give way
    if (level && d.target === 0 && (blockedBy === d.handle || blockedBy === d.plug && d.plug >= 0 || ((wx !== 0 || wz !== 0) && pressing(d, x, z, wx, wz)))) { d.target = awayFrom(d, x, z); d.idle = 0; sound(d, true); pose(d); }
    // left alone: shut
    if (d.target !== 0) { d.idle = near(d, x, y, z, SWING.nearby) ? 0 : d.idle + dt; if (d.idle > SWING.idle) { d.target = 0; sound(d, false); } }
    if (d.a === d.target) continue;
    const next = ease(d.a, d.target, dt);
    if (level && sweeps(d, d.a, next, x, z, r)) continue;   // hold still: never shove the hunter
    d.a = next; pose(d);
    if (d.a === 0 && d.target === 0) { doorwayOf(d, _c); doorShut(d.id, { x: _c.x, y: _c.y + 1.1, z: _c.z }); } // the latch
  }
}
