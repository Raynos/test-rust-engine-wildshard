/**
 * The wind as a road: rivers of wind between the islands, updrafts that
 * throw you high, and the gusts that blow across open ground.
 */
import { CatmullRomCurve3, Vector3 } from 'three';
import { smoothstep } from '../util/noise.ts';

export type FlowKind = 'river' | 'updraft' | 'gust';

export interface FlowSample {
  /** 0 outside, 1 in the heart of the flow. */
  strength: number;
  /** Carry velocity in m/s. */
  vel: Vector3;
  kind: FlowKind | null;
  id: string;
  /** Nearest point on the flow's centre line. */
  center: Vector3;
  /** Optional vector from the sampled centre to the bend ahead, in metres. */
  lookAhead?: Vector3;
  radius?: number;
  top?: number;
}

export interface FlowField {
  river?(id: string): River | undefined;
  sample(p: Vector3, out: FlowSample, preferred?: string, rider?: FlowRider): FlowSample;
}

export interface FlowRider {
  /** Unit horizontal direction of travel or committed steering. */
  heading: Vector3;
  current: string;
}

export interface River {
  id: string;
  curve: CatmullRomCurve3;
  radius: number;
  speed: number;
  length: number;
  /** Pre-sampled centre line for fast queries. */
  pts: Vector3[];
  /** When false the river is hidden and carries nothing (story gating). */
  active: boolean;
  /** A loop (first point = last): it has no mouths, the current never lets go at the seam. */
  closed: boolean;
  /** An optional circuit whose start and landing are on this island. */
  readonly localIsland?: string;
  min: Vector3;
  max: Vector3;
  /** A freshly taken line has steering priority over a finished crossing. */
  draft: boolean;
  exitSpeed: number;
  /** Calm the final metres of a river so its landing can be used on foot. */
  exitFade: number;
  /** Give another crossing priority at the mouth unless the rider selects this one. */
  secondaryMouth: boolean;
  /** Blend into the next straight before a tight elbow. Metres before the corner. */
  turnLead?: number;
  /** A return lane beside an opposing departure only takes riders moving with it. */
  alignedEntry: boolean;
}

export interface Updraft {
  id: string;
  x: number;
  z: number;
  y0: number;
  y1: number;
  radius: number;
  speed: number;
  active: boolean;
}

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();

export class Flows implements FlowField {
  readonly rivers: River[] = [];
  readonly updrafts: Updraft[] = [];
  /** Ambient wind direction (xz, unit) and strength in m/s. */
  readonly ambient = new Vector3(0.86, 0, 0.5);
  ambientSpeed = 2.2;

  addRiver(id: string, points: Vector3[], radius = 7, speed = 26, active = true, options: {
    curve?: CatmullRomCurve3; draft?: boolean; exitSpeed?: number; exitFade?: number; secondaryMouth?: boolean; alignedEntry?: boolean;
    localIsland?: string;
    turnLead?: number;
  } = {}): River {
    const closed = points.length > 3 && points[0].distanceToSquared(points[points.length - 1]) < 1;
    const curve = options.curve ?? new CatmullRomCurve3(closed ? points.slice(0, -1) : points, closed, 'catmullrom', 0.5);
    const length = curve.getLength();
    const n = Math.max(8, Math.round(length / 4));
    const pts = curve.getSpacedPoints(n);
    const min = new Vector3(Infinity, Infinity, Infinity);
    const max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const p of pts) {
      min.min(p);
      max.max(p);
    }
    min.addScalar(-radius - 2);
    max.addScalar(radius + 2);
    const r: River = {
      id, curve, radius, speed, length, pts, active, closed, min, max,
      draft: options.draft ?? false, exitSpeed: options.exitSpeed ?? speed, exitFade: options.exitFade ?? 0,
      secondaryMouth: options.secondaryMouth ?? false,
      turnLead: options.turnLead,
      alignedEntry: options.alignedEntry ?? false,
      localIsland: options.localIsland,
    };
    this.rivers.push(r);
    return r;
  }

  removeRiver(river: River): void {
    const i = this.rivers.indexOf(river);
    if (i !== -1) this.rivers.splice(i, 1);
  }

  addUpdraft(id: string, x: number, z: number, y0: number, y1: number, radius = 7, speed = 26, active = true): Updraft {
    const u: Updraft = { id, x, z, y0, y1, radius, speed, active };
    this.updrafts.push(u);
    return u;
  }

  river(id: string): River | undefined {
    return this.rivers.find((r) => r.id === id);
  }
  updraft(id: string): Updraft | undefined {
    return this.updrafts.find((u) => u.id === id);
  }

  sample(p: Vector3, out: FlowSample, preferred?: string, rider?: FlowRider): FlowSample {
    out.lookAhead?.set(0, 0, 0);
    out.strength = 0;
    out.kind = null;
    out.id = '';
    out.radius = out.top = undefined;
    out.vel.set(0, 0, 0);
    for (const u of this.updrafts) {
      if (!u.active) continue;
      if (p.y < u.y0 - 2 || p.y > u.y1 + 6) continue;
      const d = Math.hypot(p.x - u.x, p.z - u.z);
      if (d > u.radius) continue;
      const k = 1 - Math.pow(d / u.radius, 3);
      // the column fades out over its last metres so it tosses you rather than pins you
      const top = 1 - Math.max(0, (p.y - (u.y1 - 6)) / 12);
      const s = k * Math.max(0, top);
      if (s > out.strength) {
        out.strength = s;
        out.kind = 'updraft';
        out.id = u.id;
        out.radius = u.radius;
        out.top = u.y1;
        out.vel.set((u.x - p.x) * 0.6, u.speed, (u.z - p.z) * 0.6);
        out.center.set(u.x, p.y, u.z);
      }
    }
    let priority = out.strength;
    for (const r of this.rivers) {
      if (!r.active) continue;
      if (p.x < r.min.x || p.x > r.max.x || p.y < r.min.y || p.y > r.max.y || p.z < r.min.z || p.z > r.max.z) continue;
      const pts = r.pts;
      let best = Infinity;
      let bi = 0;
      for (let i = 0; i < pts.length; i++) {
        const d = pts[i].distanceToSquared(p);
        if (d < best) {
          best = d;
          bi = i;
        }
      }
      // refine on the two neighbouring segments
      let bestD = Infinity;
      const last = pts.length - 2;
      for (let j = bi - 1; j <= bi; j++) {
        // a loop's seam wraps: the segment before point 0 is the last one
        const i = r.closed ? (j < 0 ? last : j > last ? 0 : j) : j;
        if (i < 0 || i > last) continue;
        _a.copy(pts[i + 1]).sub(pts[i]);
        if (r.alignedEntry && rider && rider.current !== r.id &&
            _a.dot(rider.heading) < Math.hypot(_a.x, _a.z) * 0.12) continue;
        const len2 = _a.lengthSq();
        const t = Math.max(0, Math.min(1, _b.copy(p).sub(pts[i]).dot(_a) / len2));
        _c.copy(pts[i]).addScaledVector(_a, t);
        const d = _c.distanceTo(p);
        if (d < bestD) {
          bestD = d;
          const along = (i + t) / (pts.length - 1);
          if (d < r.radius) {
            const k = 1 - Math.pow(d / r.radius, 2.5);
            // ease in and out at the mouths
            const ends = r.closed ? 1 : Math.min(1, along * (pts.length - 1) * 0.5 + 0.35, (1 - along) * (pts.length - 1) * 0.6 + 0.05);
            const landing = !r.closed && r.exitFade > 0 ? smoothstep(0, r.exitFade, (1 - along) * r.length) : 1;
            const s = k * Math.max(0, ends) * landing;
            const secondary = r.secondaryMouth ? Math.max(0, 1 - along * 5) * 0.5 : 0;
            const candidatePriority = s - secondary + (r.draft && s > 0.15 ? 1 : 0) + (r.id === preferred && (!r.secondaryMouth || along < .36) && s > 0.06 ? 2 : 0);
            if (candidatePriority > priority) {
              priority = candidatePriority;
              out.strength = s;
              out.kind = 'river';
              out.id = r.id;
              out.radius = r.radius;
              out.top = undefined;
              const slow = Math.max(0, (along - 0.78) / 0.22);
              const speed = r.speed + (r.exitSpeed - r.speed) * slow;
              out.vel.copy(_a).normalize();
              if (r.turnLead && i < last) {
                const ease = smoothstep(r.turnLead, 0, Math.sqrt(len2) * (1-t));
                if (ease > 0) out.vel.lerp(_b.subVectors(pts[i+2],pts[i+1]).normalize(), ease).normalize();
              }
              out.vel.multiplyScalar(speed);
              out.center.copy(_c);
              if (out.lookAhead) {
                // Read the existing polyline, including the wrap at a circuit's seam.
                const end = pts.length - 1;
                const target = i + t + Math.min(speed * 0.39, 10) * end / r.length;
                const at = r.closed ? target % end : Math.min(end, target);
                const idx = Math.min(end - 1, Math.floor(at));
                out.lookAhead.copy(pts[idx]).lerp(pts[idx + 1], at - idx).sub(_c);
              }
            }
          }
        }
      }
    }
    return out;
  }

  /** WorldQuery.windAt: ambient breeze plus any flow. */
  windAt = (p: Vector3, out: Vector3): Vector3 => {
    this.sample(p, _s);
    out.copy(this.ambient).multiplyScalar(this.ambientSpeed);
    if (_s.strength > 0) out.addScaledVector(_s.vel, _s.strength * 0.5);
    return out;
  };
}
const _s: FlowSample = { strength: 0, vel: new Vector3(), kind: null, id: '', center: new Vector3() };
