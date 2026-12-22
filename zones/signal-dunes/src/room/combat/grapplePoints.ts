// Whip grapple points (`G.grapplePoints`). Built once at boot from zone data:
//  - a ring along every massif rim (the massifD == 1 contour the cliff mesh is built on), one
//    point every ~6 m, at plateau height (massifTopY) and pulled a little inside the lip;
//  - the crown of every natural arch;
//  - anything the lead registers later with add(x, y, z) (spires, ruins, hook posts).
// Points are where the player is pulled TO (feet target); the motor pops up from there.

import * as THREE from 'three';
import { G } from '../core/g.ts';
import { ARCHES, MASSIFS } from '../world/zone.ts';
import type { ArchDef, MassifDef } from '../world/zone.ts';
import { massifD, massifTopY } from '../world/height.ts';
import type { TerrainData } from '../world/height.ts';
import { raycastWorld } from '../core/physics.ts';

export const GRAPPLE_TUNING = {
  /** Spacing of rim points along the perimeter. */
  rimSpacing: 6,
  /** Pull rim points this far inside the lip so the pop lands on top. */
  rimInset: 0.8,
  /** Height above the plateau surface for the target. */
  rimLift: 0.3,
  /** Arch crown: the target sits on top of the stone, this fraction of thickness above the centreline. */
  archTopFrac: 0.34,
  /** Line-of-sight test: a world hit this close to the point (m, or fraction of the distance,
   *  whichever is larger) still counts: the cord meets the cliff face just under the lip. */
  losSlack: 3,
  losSlackFrac: 0.15,
  /** Hits within this normalised footprint distance of the point's own massif do not block. */
  ownCliffD: 1.6, // wide enough for the clutter at a cliff's foot (talus, scaffolds, stalls)
};

export interface GrapplePoint {
  readonly index: number;
  readonly pos: THREE.Vector3;
  /** 'rim' | 'arch' | anything passed to add(). */
  readonly kind: string;
  /** Source id (massif / arch id / custom). */
  readonly src: string;
  /** Owning massif for rim points (line-of-sight hits on it do not block). */
  readonly massif: MassifDef | null;
  /** Narrow stopping shelves need less upward and onward release. */
  popUp?: number;
  enabled: boolean;
}

export interface GrappleQuery {
  point: GrapplePoint;
  /** Weighted angle off the aim (rad) and straight-line distance (m). */
  angle: number;
  dist: number;
}

const _q: GrappleQuery = { point: null as unknown as GrapplePoint, angle: 0, dist: 0 };

function rimRadius(m: MassifDef, dirX: number, dirZ: number): number {
  let lo = 0;
  let hi = (m.rx + m.rz) * 1.6;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (massifD(m, m.x + dirX * mid, m.z + dirZ * mid) < 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export class GrapplePoints {
  readonly list: GrapplePoint[] = [];

  /** Build from MASSIFS / ARCHES. `terrain` is needed for the arch feet heights. */
  build(terrain?: TerrainData): this {
    for (const m of MASSIFS) this.addMassif(m);
    for (const a of ARCHES) this.addArch(a, terrain ?? G.terrain);
    return this;
  }

  add(x: number, y: number, z: number, kind = 'custom', src = '', massif: MassifDef | null = null): GrapplePoint {
    const p: GrapplePoint = { index: this.list.length, pos: new THREE.Vector3(x, y, z), kind, src, massif, enabled: true };
    this.list.push(p);
    return p;
  }

  private addMassif(m: MassifDef) {
    const T = GRAPPLE_TUNING;
    // Dense polyline around the rim, then resample by arc length.
    const N = 360;
    const xs: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a);
      const r = rimRadius(m, dx, dz);
      xs.push(m.x + dx * Math.max(0, r - T.rimInset));
      zs.push(m.z + dz * Math.max(0, r - T.rimInset));
    }
    const first = this.add(xs[0], massifTopY(m, xs[0], zs[0]) + T.rimLift, zs[0], 'rim', m.id, m);
    let acc = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N;
      const sx = xs[j] - xs[i], sz = zs[j] - zs[i];
      const seg = Math.hypot(sx, sz);
      let at = 0;
      while (acc + (seg - at) >= T.rimSpacing) {
        at += T.rimSpacing - acc;
        acc = 0;
        const t = seg > 0 ? at / seg : 0;
        const x = xs[i] + sx * t, z = zs[i] + sz * t;
        if (Math.hypot(x - first.pos.x, z - first.pos.z) < T.rimSpacing * 0.5) continue;
        this.add(x, massifTopY(m, x, z) + T.rimLift, z, 'rim', m.id, m);
      }
      acc += seg - at;
    }
  }

  private addArch(a: ArchDef, terrain: TerrainData | undefined) {
    // Mirrors world/rocks.ts buildArchGeometry: crown centre at t = 0.5.
    const ha = terrain ? terrain.heightAt(a.ax, a.az) : 0;
    const hb = terrain ? terrain.heightAt(a.bx, a.bz) : 0;
    const top = Math.max(ha - 3, hb - 3) + 3 + a.rise;
    const thick = a.thick * 0.62;
    const x = (a.ax + a.bx) / 2, z = (a.az + a.bz) / 2;
    this.add(x, top + thick * GRAPPLE_TUNING.archTopFrac * 2, z, 'arch', a.id);
  }

  /**
   * Best enabled point inside a cone around `dir` from `origin`, within `maxRange`.
   * `pitchWeight` < 1 makes the vertical part of the angle count less (a rim high above the
   * aim line is still "in the cone"). `minUp`: ignore points lower than origin.y + minUp.
   * `maxRise`: when set, `maxRange` is measured horizontally and points may sit up to `maxRise`
   * above the origin (cliff lips are tall). `los`: require a clear-ish line (Rapier) when
   * physics is up. Returns a shared object.
   */
  nearestInCone(
    origin: THREE.Vector3, dir: THREE.Vector3, maxRange: number, maxAngle: number,
    opts?: { pitchWeight?: number; minUp?: number; maxRise?: number; los?: boolean; previous?: GrapplePoint; lens?: THREE.Vector3 },
  ): GrappleQuery | null {
    const pw = opts?.pitchWeight ?? 1;
    const minUp = opts?.minUp ?? -Infinity;
    const maxRise = opts?.maxRise;
    const aimYaw = Math.atan2(-dir.x, -dir.z);
    const aimPitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
    let best: GrapplePoint | null = null;
    let bestScore = Infinity;
    let bestAng = 0;
    let bestDist = 0;
    const mr2 = maxRange * maxRange;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i];
      if (!p.enabled) continue;
      const dx = p.pos.x - origin.x, dy = p.pos.y - origin.y, dz = p.pos.z - origin.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (dy < minUp || d2 < 1) continue;
      if (maxRise !== undefined) {
        if (dx * dx + dz * dz > mr2 || dy > maxRise) continue;
      } else if (d2 > mr2) continue;
      const h = Math.hypot(dx, dz);
      const eye = opts?.lens ?? origin;
      const lx = p.pos.x - eye.x, ly = p.pos.y - eye.y, lz = p.pos.z - eye.z;
      let dyaw = Math.atan2(-lx, -lz) - aimYaw;
      dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
      // True angle between the aim and the point, after the aim's pitch is eased toward the point
      // (pw = how much pitch error is kept). A lip high overhead is then as easy to pick as one
      // straight ahead: its yaw error shrinks with elevation, as it does on screen.
      const pp = Math.atan2(ly, Math.hypot(lx, lz));
      const ap = aimPitch + (pp - aimPitch) * (1 - pw);
      const ang = Math.acos(Math.max(-1, Math.min(1, Math.sin(ap) * Math.sin(pp) + Math.cos(ap) * Math.cos(pp) * Math.cos(dyaw))));
      if (ang > maxAngle) continue;
      const d = Math.sqrt(d2);
      const score = ang / maxAngle + (h / maxRange) * 0.18 - (opts?.previous === p ? 0.09 : 0);
      if (score >= bestScore) continue;
      if (opts?.los && !this.clear(origin, p, d)) continue;
      bestScore = score;
      best = p;
      bestAng = ang;
      bestDist = d;
    }
    if (!best) return null;
    _q.point = best;
    _q.angle = bestAng;
    _q.dist = bestDist;
    return _q;
  }

  /**
   * Clear line from origin to the point. A hit near the point is fine, and so is a hit on the
   * point's own massif (the cord meets that cliff face on the way up).
   */
  clear(origin: THREE.Vector3, gp: GrapplePoint, dist?: number): boolean {
    if (!G.physics) return true;
    const p = gp.pos;
    const d = dist ?? origin.distanceTo(p);
    if (d < 1e-3) return true;
    try {
      const h = raycastWorld(origin.x, origin.y, origin.z, (p.x - origin.x) / d, (p.y - origin.y) / d, (p.z - origin.z) / d, d);
      if (!h.hit || d - h.t < Math.max(GRAPPLE_TUNING.losSlack, d * GRAPPLE_TUNING.losSlackFrac)) return true;
      // On the owning massif's cliff (its footprint plus the talus apron)?
      return !!gp.massif && massifD(gp.massif, h.x, h.z) < GRAPPLE_TUNING.ownCliffD;
    } catch {
      return true;
    }
  }
}
