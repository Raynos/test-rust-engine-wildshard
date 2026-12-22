import type { Vector3 } from 'three';
import { ease } from './craft.ts';

/** Coordinates in the same frame as the resident. The grip is at the centre
 * of the curved handle. Its phase comes from the flight rig's clock. */
export function planeGrip(time: number, unfurl: number, out: Vector3): Vector3 {
  const slip = ease(0.34, 0.57, unfurl);
  const stop = ease(0, 0.017, unfurl);
  const work = (Math.sin(3.7 * time) - 0.25 * Math.sin(7.4 * time)) * 0.32 * (1-stop)+.106*stop;
  return out.set(-15.12 + work * (1 - slip) + slip * 0.56,
    1.242 - 0.07 * slip - 0.97 * ease(0.53, 0.63, unfurl), -5.73 + 0.98 * slip);
}

export function shearsGrip(time: number, unfurl: number, out: Vector3): Vector3 {
  const cycle = 0.75 * time;
  const stroke = cycle - Math.floor(cycle);
  const travel = ease(0.02, 0.75, stroke) - ease(0.8, 1, stroke);
  const lift = 0.073 * Math.sin(Math.PI * ease(0.78, 1, stroke));
  return out.set(12.78 + 0.43 * travel, 1.029 + lift, -7.34 + 0.05 * Math.sin(4.4 * time));
}

export function pestleGrip(time: number, unfurl: number, out: Vector3): Vector3 {
  const w = 4.15 * time;
  return out.set(-5.84 + 0.092 * Math.sin(w), 1.36 + 0.047 * Math.sin(2 * w), 5.65 + 0.09 * Math.cos(w));
}
