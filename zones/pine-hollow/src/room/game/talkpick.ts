// What E (or a tap on the prompt) acts on, when more than one thing is in reach (lane R).
// Not simply the nearest: the one in front of the player nearest the middle of the view, then the
// nearest. Something the quest wants ('?') or that offers a quest ('!') wins a close call. Things behind
// the view are only picked when the player all but touches them. Pure: no game state, for tests.

/** The view's yaw (CameraRig convention: forward = (-sin yaw, 0, -cos yaw)). */
interface Point { x: number; y: number; z: number }
export interface View { yaw: number; origin?: Point; direction?: Point }
type Sight = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;

/** A reticle through the torso or head wins. Otherwise take the closest
 * visible person in the forward half-plane, even if another has a quest. */
export function personCost(feet: Point, person: Point, view: View, visible: Sight): number {
  const dx = person.x-feet.x, dz = person.z-feet.z;
  if (-Math.sin(view.yaw)*dx-Math.cos(view.yaw)*dz < 0) return Infinity;
  const eye = view.origin ?? {x:feet.x,y:feet.y+1.55,z:feet.z};
  const ray = view.direction ?? {x:-Math.sin(view.yaw),y:0,z:-Math.cos(view.yaw)};
  const x = person.x-eye.x, z = person.z-eye.z, horizontal = ray.x*ray.x+ray.z*ray.z;
  const along = horizontal > 1e-6 ? (x*ray.x+z*ray.z)/horizontal : 0;
  const y = eye.y+along*ray.y-person.y;
  if (!visible(feet.x,feet.y+1.5,feet.z,person.x,person.y+1.5,person.z) ||
      !visible(eye.x,eye.y,eye.z,person.x,person.y+1.5,person.z)) return Infinity;
  const aimed = along>0 && y>=0.2 && y<=1.95 && Math.hypot(x-along*ray.x,z-along*ray.z)<0.42;
  return (aimed ? -2 : 0) + Math.hypot(dx,feet.y-person.y,dz)/10;
}

export function speakerTurn(yaw: number, target: number, dt: number): number {
  const d = Math.atan2(Math.sin(target-yaw),Math.cos(target-yaw));
  return yaw + d * (1-Math.exp(-12*dt));
}

/** How much an angle off the middle of the view costs, against a fraction of reach. */
export const PICK = {
  /** per radian off the view's middle, in fractions of reach */
  angle: 0.55,
  /** beyond this angle (radians) a thing is behind the view, picked only within `touch` metres */
  behind: 1.9, touch: 1.1,
  /** a quest's mark takes this much off the cost */
  mark: 0.35,
} as const;

/**
 * Cost of picking a thing `dx, dz` from the player (metres), `d` its distance, `reach` the most it can be,
 * `mark` its quest mark. Lower is better; Infinity is not pickable. With no view, plain distance.
 */
export function pickCost(dx: number, dz: number, d: number, reach: number, mark: string, view: View | null): number {
  if (d > reach) return Infinity;
  let c = d / reach;
  if (view && d > 0.05) {
    const fx = -Math.sin(view.yaw), fz = -Math.cos(view.yaw);
    const a = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / Math.hypot(dx, dz) || 0)));
    if (a > PICK.behind && d > PICK.touch) return Infinity;
    c += a * PICK.angle;
  }
  if (mark) c -= PICK.mark;
  return c;
}
