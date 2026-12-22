import type { Vector3 } from 'three';
import { glowBridgeApproach, glowHalfWidth } from '../ways.ts';
import type { Way } from '../ways.ts';

/** The two beacons frame a straight, rideable chord. Its height comes
 * entirely from the board's suspension and the physical arch of light. */
export class GlowStrip {
  readonly entry: Vector3;
  readonly exit: Vector3;
  readonly start: Vector3;
  readonly yaw: number;
  readonly x: number;
  readonly z: number;
  readonly length: number;

  readonly way: Way;
  constructor(way: Way, reversed: boolean) { this.way = way;
    this.entry = (reversed ? way.to : way.from).pos;
    this.exit = (reversed ? way.from : way.to).pos;
    this.start = glowBridgeApproach(way, reversed);
    const x = this.exit.x - this.entry.x, z = this.exit.z - this.entry.z;
    this.length = Math.hypot(x, z);
    this.x = x / this.length;
    this.z = z / this.length;
    this.yaw = Math.atan2(x, z);
  }

  along(p: Vector3): number {
    return (p.x - this.entry.x) * this.x + (p.z - this.entry.z) * this.z;
  }

  across(p: Vector3): number {
    return (p.x - this.entry.x) * this.z - (p.z - this.entry.z) * this.x;
  }

  /** Look a few tiles ahead in either direction. Read only the slope,
   * leaving yaw in the hands of the rider. */
  pitch(p: Vector3): number {
    const s = this.along(p);
    const ahead = Math.min(this.length, Math.max(0, s + 10));
    const line = this.way.path;
    const reversed = this.entry !== this.way.from.pos;
    let last = this.entry;
    for (let i = 1; i < line.length; i++) {
      const next = line[reversed ? line.length - 1 - i : i];
      const end = this.along(next);
      if (end >= ahead) {
        const from = this.along(last);
        const y = last.y + (next.y - last.y) * (ahead - from) / Math.max(.001, end - from);
        return Math.atan2(y + .55 - p.y, Math.max(ahead - s, 3));
      }
      last = next;
    }
    return 0;
  }

  ready(p: Vector3): boolean {
    const s = this.along(p);
    return s >= -8 && s <= .55 && Math.abs(p.y - this.entry.y) <= 1.75 &&
      Math.abs(this.across(p)) <= glowHalfWidth(s) && this.way.open();
  }

  /** Only a stride *toward* the light launches. Passing across the road,
   * standing still or returning from the bridge leaves the board stowed. */
  walkingOut(p: Vector3, intent: Vector3, velocity: Vector3): boolean {
    return this.ready(p) && this.along(p) >= -5.16 &&
      intent.x * this.x + intent.z * this.z > Math.max(.19, .73 * intent.length()) &&
      velocity.x * this.x + velocity.z * this.z > 1;
  }
}
